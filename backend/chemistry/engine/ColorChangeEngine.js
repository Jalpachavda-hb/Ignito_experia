/**
 * Colour from absorption spectra. Every coloured species has absorption bands; the vessel's
 * absorbance follows Beer-Lambert, and the transmitted daylight is integrated against the CIE
 * colour-matching functions (Wyman et al. 2013). The spectrophotometer reads the same spectrum,
 * so a solution's colour, its UV-Vis scan and its concentration can never disagree.
 */
import { SPECIES, COMPONENT_BANDS, MOLECULES, INDICATORS } from "../data/species.js";

const g = (x, mu, s1, s2) => Math.exp(-0.5 * ((x - mu) / (x < mu ? s1 : s2)) ** 2);
const cie = (l) => [
  1.056 * g(l, 599.8, 37.9, 31.0) + 0.362 * g(l, 442.0, 16.0, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2),
  0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1),
  1.217 * g(l, 437.0, 11.8, 36.0) + 0.681 * g(l, 459.0, 26.0, 13.8),
];
const GRID = [];
for (let l = 390; l <= 700; l += 10) GRID.push([l, cie(l)]);
const WHITE = GRID.reduce((s, [, c]) => [s[0] + c[0], s[1] + c[1], s[2] + c[2]], [0, 0, 0]);
const D65 = [0.95047, 1, 1.08883];

export const bandAbsorptivity = (bands, wavelength) =>
  bands.reduce((s, [max, eps, sigma]) => s + eps * Math.exp(-0.5 * ((wavelength - max) / sigma) ** 2), 0);

/** Fractions of each indicator form at a pH (sequential dissociation). */
export function indicatorForms(indicator, pH) {
  const terms = [1];
  for (const pKa of indicator.pKa) terms.push(terms[terms.length - 1] * 10 ** (pH - pKa));
  const sum = terms.reduce((a, b) => a + b, 0);
  return terms.map((t) => t / sum);
}

/** List of [bands, concentration mol/L] for a solution state { free, species, mol, ind, pH }. */
export function absorbers(state) {
  const out = [];
  for (const id in state.free) if (COMPONENT_BANDS[id]) out.push([COMPONENT_BANDS[id], state.free[id], id]);
  for (const id in state.species) if (SPECIES[id].bands) out.push([SPECIES[id].bands, state.species[id], id]);
  for (const id in state.mol) if (MOLECULES[id]?.bands) out.push([MOLECULES[id].bands, state.mol[id], id]);
  if (state.pH != null) {
    for (const id in state.ind) {
      const f = indicatorForms(INDICATORS[id], state.pH);
      INDICATORS[id].forms.forEach((bands, i) => { if (bands.length) out.push([bands, state.ind[id] * f[i], id]); });
    }
  }
  // Starch traps triiodide as a blue-black inclusion complex.
  if (state.mol?.Starch > 0 && state.species?.I3 > 0) out.push([[[600, 32000, 78]], Math.min(state.species.I3, state.mol.Starch / 7), "starch-iodine"]);
  return out;
}

/** Decadic absorbance per cm at a wavelength. */
export const absorptionCoefficient = (list, wavelength) => list.reduce((s, [bands, c]) => s + bandAbsorptivity(bands, wavelength) * c, 0);

export const spectrum = (state, { from = 350, to = 800, step = 5, path = 1 } = {}) => {
  const list = absorbers(state);
  const rows = [];
  for (let l = from; l <= to; l += step) rows.push({ wavelength: l, absorbance: absorptionCoefficient(list, l) * path });
  return rows;
};

const gamma = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const hex = (rgb) => `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("")}`;

/** Colour of daylight transmitted through `pathCm` of a solution. */
export function solutionColor(state, pathCm = 3) {
  const list = absorbers(state);
  if (!list.length) return { hex: "#f4fafd", strength: 0, luminance: 1, colorless: true };
  const xyz = [0, 0, 0];
  for (const [l, c] of GRID) {
    const t = 10 ** (-absorptionCoefficient(list, l) * pathCm);
    for (let i = 0; i < 3; i++) xyz[i] += c[i] * t;
  }
  const [X, Y, Z] = xyz.map((v, i) => (v / WHITE[i]) * D65[i]);
  const rgb = [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z];
  // Colours purer than a screen can show are moved towards grey, which keeps their hue and brightness.
  const floor = 0.06 * Y, lowest = Math.min(...rgb);
  if (lowest < floor) { const k = (Y - floor) / (Y - lowest); for (let i = 0; i < 3; i++) rgb[i] = Y + k * (rgb[i] - Y); }
  const min = Math.min(...rgb), max = Math.max(...rgb, 1e-6);
  const saturation = Math.min(1, (max - Math.max(0, min)) / max);
  const strength = Math.min(1, Math.max(1 - Y, saturation * 0.9));
  return { hex: hex(rgb.map((v) => gamma(Math.max(0, v)))), strength, luminance: Y, colorless: strength < 0.02 };
}

const HUES = [[12, "red"], [50, "orange"], [66, "yellow"], [95, "yellow-green"], [160, "green"], [180, "blue-green"], [262, "blue"], [290, "violet"], [325, "purple"], [350, "pink"], [361, "red"]];
/** Plain-language colour name for the observation panel. */
export function colorName({ hex: h, strength }) {
  if (strength < 0.02) return "colourless";
  const [r, gr, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, gr, b), min = Math.min(r, gr, b), d = max - min;
  if (max < 0.14) return "almost black";
  if (d < 0.03) return "colourless";
  let hue = max === r ? ((gr - b) / d) % 6 : max === gr ? (b - r) / d + 2 : (r - gr) / d + 4;
  hue = (hue * 60 + 360) % 360;
  let name = HUES.find(([limit]) => hue < limit)[1];
  if (name === "orange" && max < 0.65) name = "brown";
  if (name === "purple" && max > 0.6) name = "purple-pink";
  const tone = strength < 0.12 ? "very pale " : strength < 0.35 ? "pale " : max < 0.45 ? "deep " : "";
  return tone + name;
}
