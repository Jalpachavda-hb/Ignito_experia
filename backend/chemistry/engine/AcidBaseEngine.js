/** Titration curves, end-point location and buffer capacity. */
import { solutionPh } from "./PHCalculationEngine.js";

/** Theoretical titration curve. analyte: { id, conc, ml, waterMl }, titrant: { id, conc } -> [{ ml, pH }]. */
export function titrationCurve({ analyte, titrant, maxMl = 50, step = 0.5 }, ds) {
  const rows = [];
  const V0 = analyte.ml + (analyte.waterMl || 0);
  for (let i = 0; i * step <= maxMl + 1e-9; i++) {
    const ml = i * step, V = V0 + ml;
    rows.push({ ml, pH: solutionPh({ [analyte.id]: (analyte.conc * analyte.ml) / V, ...(ml ? { [titrant.id]: (titrant.conc * ml) / V } : {}) }, ds) });
  }
  return rows;
}

/** Equivalence volume from measured { ml, pH } points: steepest change, refined where the second derivative is zero. */
export function equivalencePoint(points) {
  const p = [...points].sort((a, b) => a.ml - b.ml).filter((x, i, a) => !i || x.ml > a[i - 1].ml);
  if (p.length < 5) return null;
  const d = p.slice(1).map((x, i) => ({ ml: (x.ml + p[i].ml) / 2, s: Math.abs((x.pH - p[i].pH) / (x.ml - p[i].ml)) }));
  let k = 0;
  for (let i = 1; i < d.length; i++) if (d[i].s > d[k].s) k = i;
  if (k === 0 || k === d.length - 1) return { ml: d[k].ml, refined: false };
  const a = (d[k].s - d[k - 1].s) / (d[k].ml - d[k - 1].ml), b = (d[k + 1].s - d[k].s) / (d[k + 1].ml - d[k].ml);
  const m1 = (d[k].ml + d[k - 1].ml) / 2, m2 = (d[k + 1].ml + d[k].ml) / 2;
  return { ml: a === b ? d[k].ml : m1 - (a * (m2 - m1)) / (b - a), refined: true };
}

/** Buffer capacity, mol of strong acid or base per litre per pH unit. */
export const bufferCapacity = (molAdded, litres, deltaPh) => Math.abs(molAdded / litres / deltaPh);
