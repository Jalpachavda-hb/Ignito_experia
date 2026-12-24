/** Instruments and the live observation panel. Everything is read from the simulation state. */
import { COMPONENTS, SPECIES, MOLECULES, GASES, ELECTRODES, INDICATORS } from "../data/species.js";
import { REACTIONS } from "../data/reactions.js";
import { VESSELS } from "../data/equipment.js";
import { volumes, solutionState, solids, isAqueous, contentsMass, organicLayer } from "./ChemicalMixingEngine.js";
import { absorbers, absorptionCoefficient, solutionColor, colorName, spectrum } from "./ColorChangeEngine.js";
import { cellReady, cellVoltage, evaluateCell } from "./ElectrochemistryEngine.js";

/** Conductivity in mS/cm: limiting molar conductivities with a square-root ionic-strength correction. */
export function conductivity(v) {
  if (!isAqueous(v)) return 0;
  let k = 0, I = 0;
  const add = (c, lambda, z) => { k += c * lambda; I += 0.5 * c * z * z; };
  for (const id in v.eq.free) add(v.eq.free[id], COMPONENTS[id].lambda, COMPONENTS[id].charge);
  for (const id in v.eq.species) {
    const s = SPECIES[id];
    const z = Object.entries(s.a).reduce((q, [c, n]) => q + COMPONENTS[c].charge * n, 0);
    if (z) add(v.eq.species[id], s.lambda || 50 * Math.abs(z), z);
  }
  const L = volumes(v).aqMl / 1000;
  for (const id in v.mol) if (MOLECULES[id].charge) add(v.mol[id] / L, MOLECULES[id].lambda, MOLECULES[id].charge);
  const root = Math.sqrt(I);
  return k / (1 + (0.53 * root) / (1 + 0.25 * root));
}

export const meterPh = (world, trueP) => world.meters.ph.offset + world.meters.ph.slope * trueP;
/** Gas volume at 25 deg C and 1 atm, mL. */
export const gasVolumeMl = (mol) => mol * 24465;

/** Takes one instrument reading. Values are rounded to the instrument's resolution. */
export function measure(world, { instrument, vesselId, wavelength = 525 }, ds) {
  if (instrument === "voltmeter") {
    if (!cellReady(world.cell)) return { error: "Complete the circuit first: both electrodes, the salt bridge and the wires." };
    const e = evaluateCell(world.cell);
    return { instrument, label: e.notation, value: round(cellVoltage(world.cell), 3), unit: "V", meta: { left: world.cell.left.electrode, right: world.cell.right.electrode, cLeft: world.cell.left.conc, cRight: world.cell.right.conc, tempC: world.cell.tempC, E0: e.E0, Q: e.Q, n: e.n } };
  }
  const v = world.vessels[vesselId];
  if (!v) return { error: "Choose a container to measure." };
  const vol = volumes(v);
  const base = { instrument, vesselId, label: v.label, volumeMl: round(vol.totalMl, 2) };
  switch (instrument) {
    case "ph":
      if (!isAqueous(v)) return { error: "A pH reading needs an aqueous solution." };
      return { ...base, value: round(meterPh(world, v.eq.pH), 2), unit: "pH", meta: { calibrated: world.meters.ph.calibrated, titrantMl: round(world.events.titrantMl || 0, 2) } };
    case "thermometer": return { ...base, value: round(v.tempC, 1), unit: "°C" };
    case "conductivity":
      if (!isAqueous(v)) return { error: "The conductivity cell needs an aqueous solution." };
      return { ...base, value: Number(conductivity(v).toPrecision(4)), unit: "mS/cm", meta: { titrantMl: round(world.events.titrantMl || 0, 2) } };
    case "spectro": {
      if (vol.totalMl < 1) return { error: "The cuvette needs at least 1 mL of sample." };
      if (solids(v, ds).some((s) => s.suspended > 0.05)) return { error: "The sample is cloudy. Let the solid settle or filter it before measuring absorbance." };
      const l = Number(wavelength);
      if (!(l >= 350 && l <= 800)) return { error: "Choose a wavelength from 350 to 800 nm." };
      const A = absorptionCoefficient(absorbers(solutionState(v)), l);
      return { ...base, value: round(Math.min(A, 3), 3), unit: "A", saturated: A > 3, meta: { wavelength: l } };
    }
    case "balance": return { ...base, value: round(contentsMass(v, ds), 3), unit: "g" };
    case "volume": {
      const g = VESSELS[v.type];
      const res = v.type === "burette" ? 2 : g.group === "measuring" ? 1 : 0;
      return { ...base, value: round(vol.totalMl, res), unit: "mL" };
    }
    case "gas": {
      const n = Object.values(v.gasEvolved).reduce((s, x) => s + x, 0);
      return { ...base, value: round(gasVolumeMl(n), 1), unit: "mL", text: Object.entries(v.gasEvolved).map(([g, x]) => `${GASES[g].label} ${gasVolumeMl(x).toFixed(1)} mL`).join(", ") || "none" };
    }
    case "observe": {
      const o = observe(world, vesselId, ds);
      return { ...base, value: null, unit: "", text: o.summary };
    }
    default: return { error: "Unknown instrument." };
  }
}
const round = (x, d) => Number(x.toFixed(d));

/** Path length used for the colour seen by eye: the liquid's own width. */
const viewPath = (type) => Math.min(5, 2 * Math.max(...VESSELS[type].profile.map(([, r]) => r)) * 0.75);

export function appearance(v, ds) {
  const c = volumes(v).totalMl > 0.01 ? solutionColor(solutionState(v), viewPath(v.type)) : { hex: "#ffffff", strength: 0, colorless: true };
  return { ...c, name: colorName(c) };
}

/** Everything the observation panel shows for one vessel. */
export function observe(world, vesselId, ds) {
  const v = world.vessels[vesselId];
  if (!v) return null;
  const vol = volumes(v);
  const L = Math.max(vol.aqMl, 0.05) / 1000;
  const color = appearance(v, ds);
  const solidList = solids(v, ds);
  const precipitate = solidList.filter((s) => s.kind === "precipitate" || (s.kind === "solid" && s.suspended > 0));
  const gases = Object.entries(v.gasEvolved).filter(([, n]) => n > 1e-7).map(([g, n]) => ({ id: g, label: GASES[g].label, name: GASES[g].name, test: GASES[g].test, mol: n, volumeMl: gasVolumeMl(n), rate: v.gasRate[g] || 0 }));
  const bubbling = Object.values(v.gasRate).reduce((s, x) => s + x, 0);

  const composition = [];
  const push = (label, conc, charge) => { if (conc > 1e-7) composition.push({ label, conc, mol: conc * L, charge }); };
  if (isAqueous(v)) {
    for (const id in v.eq.free) push(COMPONENTS[id].label, v.eq.free[id], COMPONENTS[id].charge);
    for (const id in v.eq.species) push(SPECIES[id].label, v.eq.species[id]);
  } else for (const id in v.totals) if (id !== "H") push(COMPONENTS[id].label, v.totals[id] / L);
  const layer = organicLayer(v);
  for (const id in v.mol) push(MOLECULES[id].label, (v.mol[id] - (layer[id] || 0)) / L);
  composition.sort((a, b) => b.conc - a.conc);

  const ongoing = Object.entries(v.rates || {}).filter(([, r]) => Math.abs(r) > 1e-9).map(([id, rate]) => ({ id, name: ds.reactionById[id].name, equation: ds.reactionById[id].equation, rate }));
  const bits = [];
  if (vol.totalMl > 0.01) bits.push(color.colorless ? "colourless liquid" : `${color.name} liquid`);
  for (const s of precipitate) bits.push(`${s.name}${s.suspended > 0.3 ? " suspended" : " settled"} (${s.label})`);
  for (const s of solidList.filter((x) => !precipitate.includes(x))) bits.push(s.name);
  if (Object.keys(layer).length) bits.push(`separate layer: ${Object.keys(layer).map((k) => MOLECULES[k].name).join(", ")}`);
  if (bubbling > 1e-7) bits.push(`bubbles of ${Object.keys(v.gasRate).filter((g) => v.gasRate[g] > 1e-8).map((g) => GASES[g].label).join(", ")}`);
  if (v.boiling) bits.push(`boiling at ${v.tempC.toFixed(1)} °C`);
  if (v.ignited) bits.push("burning");

  return {
    vesselId, label: v.label, type: v.type, tempC: v.tempC, pH: isAqueous(v) ? v.eq.pH : null, meterPh: isAqueous(v) ? meterPh(world, v.eq.pH) : null, volumeMl: vol.totalMl, aqMl: vol.aqMl, layerMl: vol.layerMl,
    color, solids: solidList, precipitate, gases, bubbling, composition: composition.slice(0, 14), ongoing, boiling: v.boiling, boilingPoint: v.boilingPoint, stir: v.stir,
    layers: Object.entries(layer).map(([k, n]) => ({ name: MOLECULES[k].name, mol: n })), conductivity: conductivity(v),
    reactions: world.reactions.filter((r) => r.vesselId === vesselId), indicators: Object.keys(v.ind).map((k) => INDICATORS[k].label), summary: bits.join("; ") || "empty",
    status: ongoing.length ? "Reaction in progress" : bubbling > 1e-7 ? "Gas evolving" : world.reactions.some((r) => r.vesselId === vesselId) ? "At equilibrium" : vol.totalMl > 0 ? "No reaction observed" : "Empty",
  };
}

/** Scans 350-800 nm and reports the strongest maximum. */
export function scanVessel(world, vesselId, ds) {
  const v = world.vessels[vesselId];
  if (volumes(v).totalMl < 1) return { error: "The cuvette needs at least 1 mL of sample." };
  if (solids(v, ds).some((s) => s.suspended > 0.05)) return { error: "The sample is cloudy. Let the solid settle or filter it first." };
  const rows = spectrum(solutionState(v), { step: 2 });
  // The strongest true maximum; an edge value counts only when the curve has no peak inside the range.
  const peaks = rows.filter((r, i) => i > 0 && i < rows.length - 1 && r.absorbance >= rows[i - 1].absorbance && r.absorbance > rows[i + 1].absorbance);
  const best = (peaks.length ? peaks : rows).reduce((a, b) => (b.absorbance > a.absorbance ? b : a), { absorbance: -1 });
  if (best.absorbance < 0.002) return { error: "This sample does not absorb between 350 and 800 nm." };
  return { rows, lambdaMax: best.wavelength, Amax: best.absorbance };
}

export const vesselSpectrum = (world, vesselId, opts) => spectrum(solutionState(world.vessels[vesselId]), opts);
export const reactionInfo = (id) => REACTIONS.find((r) => r.id === id) || null;
export { ELECTRODES };
