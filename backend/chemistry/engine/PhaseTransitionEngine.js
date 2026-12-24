/** Vapour pressure, boiling, distillation and melting. */
import { MOLECULES } from "../data/species.js";

const WATER = { antoine: [7.19621, 1730.63, 233.426], dHvap: 40.65, M: 18.015, density: 0.997 };
const ACETIC = { antoine: [6.68206, 1642.54, 233.386], dHvap: 23.7, M: 60.05, density: 1.049 };

export const saturationPressure = ([a, b, c], tempC) => 10 ** (a - b / (tempC + c));

/** van Laar activity coefficients for ethanol(1)-water(2), Gmehling & Onken. */
function vanLaar(x1) {
  const A = 1.6798, B = 0.9227;
  if (x1 <= 0) return [Math.exp(A), 1];
  if (x1 >= 1) return [1, Math.exp(B)];
  const x2 = 1 - x1;
  return [Math.exp(A / (1 + (A * x1) / (B * x2)) ** 2), Math.exp(B / (1 + (B * x2) / (A * x1)) ** 2)];
}

/**
 * Partial pressures (kPa) above a liquid.
 * @param {{ waterMol: number, mol: object, soluteMol: number, aceticMol?: number, layer?: object }} liquid
 */
export function partialPressures(liquid, tempC) {
  const parts = {};
  const miscible = [["H2O", liquid.waterMol, WATER]];
  if (liquid.aceticMol > 0) miscible.push(["HAc", liquid.aceticMol, ACETIC]);
  for (const [id, n] of Object.entries(liquid.mol)) {
    const m = MOLECULES[id];
    if (!m?.antoine || n <= 0) continue;
    if (liquid.layer?.[id] > 0) { parts[id] = { P: saturationPressure(m.antoine, tempC) / Object.keys(liquid.layer).length, n: liquid.layer[id], data: m }; continue; }
    miscible.push([id, n, m]);
  }
  const total = miscible.reduce((s, [, n]) => s + n, 0) + (liquid.soluteMol || 0);
  if (total <= 0) return parts;
  const nE = liquid.mol.EtOH || 0;
  const [gE, gW] = nE > 0 && liquid.waterMol > 0 ? vanLaar(nE / (nE + liquid.waterMol)) : [1, 1];
  for (const [id, n, data] of miscible) {
    if (n <= 0) continue;
    const gamma = id === "EtOH" ? gE : id === "H2O" ? gW : 1;
    parts[id] = { P: (n / total) * gamma * saturationPressure(data.antoine, tempC), n, data };
  }
  return parts;
}

const totalPressure = (parts) => Object.values(parts).reduce((s, p) => s + p.P, 0);

/** Bubble point (deg C) of a liquid at an external pressure; null when nothing is volatile. */
export function boilingPoint(liquid, pressureKPa = 101.325) {
  const at = (t) => totalPressure(partialPressures(liquid, t));
  if (!(at(150) > 0)) return null;
  let lo = -20, hi = 200;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (at(mid) < pressureKPa) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/**
 * Vapour leaving in dt seconds. Boiling happens only when the total vapour pressure reaches the
 * external pressure; the liquid is then held at the bubble point and excess heat makes vapour.
 * @returns {{ tempC: number, vapour: Record<string, number>, boiling: boolean, bubblePoint: number|null }}
 */
export function vaporise(liquid, tempC, heatCapacity, dt, pressureKPa) {
  const parts = partialPressures(liquid, tempC);
  const P = totalPressure(parts);
  const vapour = {};
  if (P < pressureKPa) {
    // Slow surface evaporation; negligible near room temperature, so titration volumes stay exact.
    if (tempC > 40) {
      let q = 0;
      for (const [id, p] of Object.entries(parts)) { vapour[id] = Math.min(p.n, 2.5e-6 * p.P * dt); q += vapour[id] * p.data.dHvap * 1000; }
      return { tempC: tempC - q / heatCapacity, vapour, boiling: false, bubblePoint: null };
    }
    return { tempC, vapour, boiling: false, bubblePoint: null };
  }
  const tb = boilingPoint(liquid, pressureKPa);
  const q = Math.max(0, tempC - tb) * heatCapacity;
  const y = partialPressures(liquid, tb);
  const Pb = totalPressure(y);
  const dHmix = Object.values(y).reduce((s, p) => s + (p.P / Pb) * p.data.dHvap, 0);
  const n = q / (dHmix * 1000);
  for (const [id, p] of Object.entries(y)) vapour[id] = Math.min(p.n, (n * p.P) / Pb);
  return { tempC: tb, vapour, boiling: true, bubblePoint: tb };
}

export const vapourVolumeMl = (id, mol) => {
  const d = id === "H2O" ? WATER : id === "HAc" ? ACETIC : MOLECULES[id];
  return (mol * d.M) / d.density;
};

/**
 * Melting-point apparatus: onset and clear point of a sample. An impurity lowers and broadens the
 * range by freezing-point depression, dT = R Tm^2 x / dHfus (ideal eutectic behaviour).
 */
export function meltingRange(meltingPointC, impurityMoleFraction = 0, dHfus = 18) {
  const Tm = meltingPointC + 273.15;
  const depression = (0.008314 * Tm * Tm * impurityMoleFraction) / dHfus;
  return { onsetC: meltingPointC - depression - 0.4, clearC: meltingPointC - depression * 0.35 };
}

export function physicalState(chemical, tempC) {
  if (chemical.mp != null && tempC < chemical.mp) return "solid";
  if (chemical.bp != null && tempC >= chemical.bp) return "gas";
  return chemical.mp == null && chemical.forms?.solid ? "solid" : "liquid";
}
