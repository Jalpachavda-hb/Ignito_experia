/** Galvanic cells: Nernst potentials, spontaneity and discharge. */
import { ELECTRODES } from "../data/species.js";

const R = 8.314462618, F = 96485.33212;

export const halfCellPotential = (electrode, conc, tempC = 25) => {
  const e = ELECTRODES[electrode];
  return e.E0 + ((R * (tempC + 273.15)) / (e.n * F)) * Math.log(Math.max(conc, 1e-9));
};

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const sup = (n) => (n === 1 ? "" : String(n));

/** Works out anode, cathode, E, dG, K and the overall equation of two half-cells. */
export function evaluateCell({ left, right, tempC = 25 }) {
  const El = halfCellPotential(left.electrode, left.conc, tempC);
  const Er = halfCellPotential(right.electrode, right.conc, tempC);
  const cathodeSide = Er >= El ? "right" : "left";
  const cat = cathodeSide === "right" ? right : left;
  const an = cathodeSide === "right" ? left : right;
  const c = ELECTRODES[cat.electrode], a = ELECTRODES[an.electrode];
  const n = (c.n * a.n) / gcd(c.n, a.n);
  const E = Math.abs(Er - El);
  const E0 = c.E0 - a.E0;
  const T = tempC + 273.15;
  const Q = Math.max(an.conc, 1e-9) ** (n / a.n) / Math.max(cat.conc, 1e-9) ** (n / c.n);
  return {
    anode: an.electrode, cathode: cat.electrode, anodeSide: cathodeSide === "right" ? "left" : "right", cathodeSide, n,
    E, E0, Eleft: El, Eright: Er, Q, dG: (-n * F * E) / 1000, dG0: (-n * F * E0) / 1000, logK: (n * F * E0) / (R * T * Math.LN10),
    electronFlow: `${a.metal} → ${c.metal}`,
    halfReactions: { anode: `${a.metal} → ${a.ion} + ${sup(a.n)}e⁻`, cathode: `${c.ion} + ${sup(c.n)}e⁻ → ${c.metal}` },
    equation: `${sup(n / a.n)}${a.metal} + ${sup(n / c.n)}${c.ion} → ${sup(n / a.n)}${a.ion} + ${sup(n / c.n)}${c.metal}`,
    notation: `${a.metal} | ${a.ion} (${an.conc.toPrecision(3)} M) || ${c.ion} (${cat.conc.toPrecision(3)} M) | ${c.metal}`,
  };
}

export const createCell = () => ({
  left: { electrode: "Zn", conc: 1, volumeMl: 100, massG: 20, inserted: false },
  right: { electrode: "Cu", conc: 1, volumeMl: 100, massG: 20, inserted: false },
  saltBridge: false, wired: false, loadOhm: null, tempC: 25, chargeC: 0,
});

export const cellReady = (cell) => cell.left.inserted && cell.right.inserted && cell.saltBridge && cell.wired;
/** Voltmeter reading (V), signed right minus left; 0 while the circuit is open. */
export const cellVoltage = (cell) => (cellReady(cell) ? halfCellPotential(cell.right.electrode, cell.right.conc, cell.tempC) - halfCellPotential(cell.left.electrode, cell.left.conc, cell.tempC) : 0);

/** Discharges through the load for dt seconds (Faraday's laws). */
export function stepCell(cell, dt) {
  if (!cellReady(cell) || !cell.loadOhm) return;
  const r = evaluateCell(cell);
  const q = (r.E / cell.loadOhm) * dt;
  for (const [side, sign] of [[r.anodeSide, 1], [r.cathodeSide, -1]]) {
    const h = cell[side], e = ELECTRODES[h.electrode];
    const mol = Math.min(q / (e.n * F), sign > 0 ? h.massG / e.M : (h.conc * h.volumeMl) / 1000 * 0.5);
    h.conc = Math.max(1e-6, h.conc + (sign * mol) / (h.volumeMl / 1000));
    h.massG = Math.max(0, h.massG - sign * mol * e.M);
  }
  cell.chargeC += q;
}
