/** Search, filtering, placement and atomic-structure helpers for the periodic table. */
import { ELEMENTS, ELEMENT_BY_SYMBOL, ELEMENT_CATEGORIES } from "../data/elements.js";

export { ELEMENTS, ELEMENT_BY_SYMBOL, ELEMENT_CATEGORIES };
export const findElement = (id) => {
  const q = String(id).trim().toLowerCase();
  return ELEMENTS.find((e) => e.symbol.toLowerCase() === q || e.name.toLowerCase() === q || String(e.atomicNumber) === q) || null;
};

export function filterElements({ query = "", category = "", group = "", period = "", minZ = "", maxZ = "" } = {}) {
  const q = String(query).trim().toLowerCase();
  return ELEMENTS.filter((e) =>
    (!q || e.name.toLowerCase().includes(q) || e.symbol.toLowerCase() === q || String(e.atomicNumber) === q) &&
    (!category || e.category === category) && (!group || e.group === Number(group)) && (!period || e.period === Number(period)) &&
    (!minZ || e.atomicNumber >= Number(minZ)) && (!maxZ || e.atomicNumber <= Number(maxZ)));
}

/** Grid cell (1-based) in the 18-column table; the f-block sits in rows 9 and 10. */
export function gridPosition(e) {
  const z = e.atomicNumber;
  if (z >= 57 && z <= 71) return { row: 9, column: z - 57 + 3 };
  if (z >= 89 && z <= 103) return { row: 10, column: z - 89 + 3 };
  return { row: e.period, column: e.group };
}

/** Full configuration as [{ n, l, count }], expanding noble-gas cores. */
export function subshells(symbol) {
  const out = [];
  let text = ELEMENT_BY_SYMBOL[symbol].electronConfiguration;
  const core = text.match(/^\[(\w+)\]\s*/);
  if (core) { out.push(...subshells(core[1])); text = text.slice(core[0].length); }
  for (const [, n, l, count] of text.matchAll(/(\d)([spdf])(\d+)/g)) out.push({ n: Number(n), l, count: Number(count) });
  return out;
}

/** Electrons per shell, K outwards. */
export function shells(symbol) {
  const out = [];
  for (const s of subshells(symbol)) out[s.n - 1] = (out[s.n - 1] || 0) + s.count;
  return Array.from(out, (n) => n || 0);
}

export function atomicStructure(symbol, massNumber) {
  const e = ELEMENT_BY_SYMBOL[symbol];
  const A = massNumber || Math.round(e.atomicMass);
  const valence = e.group == null || (e.group >= 3 && e.group <= 12) ? null : symbol === "He" ? 2 : e.group > 12 ? e.group - 10 : e.group;
  return { protons: e.atomicNumber, neutrons: A - e.atomicNumber, electrons: e.atomicNumber, massNumber: A, shells: shells(symbol), subshells: subshells(symbol), valence };
}

/** A property along a period or down a group, for trend graphs. */
export function trend(property, { group, period } = {}) {
  return ELEMENTS.filter((e) => (group ? e.group === Number(group) : e.period === Number(period)) && e[property] != null)
    .map((e) => ({ symbol: e.symbol, atomicNumber: e.atomicNumber, value: e[property] }));
}
