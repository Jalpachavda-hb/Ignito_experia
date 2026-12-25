/** Formula parsing, molar mass, element/charge balance and limiting-reagent arithmetic. */
import { ELEMENT_BY_SYMBOL } from "../data/elements.js";

/** ASCII formulas and charges of every reaction pool, used to prove reactions balance. */
const POOL = {
  H: ["H", 1], Li: ["Li", 1], Na: ["Na", 1], K: ["K", 1], Mg: ["Mg", 2], Ca: ["Ca", 2], Sr: ["Sr", 2], Ba: ["Ba", 2], Al: ["Al", 3], Cr3: ["Cr", 3], Mn2: ["Mn", 2],
  Fe2: ["Fe", 2], Fe3: ["Fe", 3], Co: ["Co", 2], Ni: ["Ni", 2], Cu: ["Cu", 2], Zn: ["Zn", 2], Ag: ["Ag", 1], Pb: ["Pb", 2],
  Cl: ["Cl", -1], Br: ["Br", -1], I: ["I", -1], NO3: ["NO3", -1], SO4: ["SO4", -2], CO3: ["CO3", -2], PO4: ["PO4", -3], Ac: ["C2H3O2", -1], Cit: ["C6H5O7", -3],
  Ox: ["C2O4", -2], Bz: ["C7H5O2", -1], Sal: ["C7H5O3", -1], PhO: ["C6H5O", -1], SCN: ["SCN", -1], S2O3: ["S2O3", -2], MnO4: ["MnO4", -1], CrO4: ["CrO4", -2],
  FeCN: ["FeC6N6", -4], NH3: ["NH3", 0], I2: ["I2", 0], DMG: ["C4H8N2O2", 0], H2O: ["H2O", 0],
  "m:EtOH": ["C2H6O", 0], "m:Me2CO": ["C3H6O", 0], "m:EtOAc": ["C4H8O2", 0], "m:PhH": ["C6H6", 0], "m:PhMe": ["C7H8", 0], "m:C6H10": ["C6H10", 0], "m:C6H10Br2": ["C6H10Br2", 0],
  "m:Glc": ["C6H12O6", 0], "m:Gluconate": ["C6H11O7", -1], "m:Suc": ["C12H22O11", 0], "m:Urea": ["CH4N2O", 0], "m:H2O2": ["H2O2", 0], "m:Br2": ["Br2", 0], "m:S4O6": ["S4O6", -2],
  "m:SO2": ["SO2", 0], "m:CuCit": ["CuC6H5O7", -1], "m:AgTol": ["AgN2H6", 1], "m:DNP": ["C6H6N4O4", 0], "m:Formate": ["CHO2", -1], "m:CV": ["C25H30N3", 1], "m:CVOH": ["C25H31N3O", 0],
  "s:S": ["S", 0], "s:Cu2O": ["Cu2O", 0], "s:CuI": ["CuI", 0], "s:CuO": ["CuO", 0], "s:CHI3": ["CHI3", 0], "s:Hydrazone": ["C9H10N4O4", 0], "s:AgMirror": ["Ag", 0], "s:Ag": ["Ag", 0],
  "s:Cu": ["Cu", 0], "s:Pb": ["Pb", 0], "s:Zn": ["Zn", 0], "s:Fe": ["Fe", 0], "s:Mg": ["Mg", 0], "s:MnO2": ["MnO2", 0], "s:MgO": ["MgO", 0], "s:CaO": ["CaO", 0],
  "s:CuSO4anh": ["CuSO4", 0], "s:K2MnO4": ["K2MnO4", 0], "g:CO2": ["CO2", 0], "g:H2": ["H2", 0], "g:O2": ["O2", 0], "g:NH3": ["NH3", 0], "g:H2O": ["H2O", 0],
  "c:cuso4": ["CuSO4(H2O)5", 0], "c:nahco3": ["NaHCO3", 0], "c:na2co3": ["Na2CO3", 0], "c:cuco3": ["CuCO3", 0], "c:caco3": ["CaCO3", 0], "c:kmno4": ["KMnO4", 0],
};
export const knownPool = (pool) => pool in POOL;

/** "CuSO4·5H2O" or "Ca(OH)2" -> { Cu: 1, S: 1, O: 9, H: 10 }. Throws on anything unreadable. */
export function parseFormula(formula) {
  const total = {};
  const add = (from, k) => { for (const el in from) total[el] = (total[el] || 0) + from[el] * k; };
  for (const part of String(formula).replace(/\s/g, "").split(/[·.*]/)) {
    const m = part.match(/^(\d*)(.*)$/);
    const text = m[2].replace(/\[/g, "(").replace(/\]/g, ")");
    let i = 0;
    const group = (depth) => {
      const acc = {};
      while (i < text.length) {
        if (text[i] === "(") {
          i++;
          const inner = group(depth + 1);
          const n = readNumber();
          for (const el in inner) acc[el] = (acc[el] || 0) + inner[el] * n;
        } else if (text[i] === ")") {
          if (!depth) throw new Error(`Unbalanced bracket in "${formula}"`);
          i++;
          return acc;
        } else {
          const el = text.slice(i).match(/^[A-Z][a-z]?/)?.[0];
          if (!el || !ELEMENT_BY_SYMBOL[el]) throw new Error(`Cannot read "${text.slice(i)}" in formula "${formula}"`);
          i += el.length;
          acc[el] = (acc[el] || 0) + readNumber();
        }
      }
      if (depth) throw new Error(`Unbalanced bracket in "${formula}"`);
      return acc;
    };
    const readNumber = () => { const n = text.slice(i).match(/^\d+/)?.[0]; if (n) i += n.length; return n ? Number(n) : 1; };
    if (!text) throw new Error(`Empty formula part in "${formula}"`);
    add(group(0), m[1] ? Number(m[1]) : 1);
  }
  return total;
}

export const molarMass = (formula) =>
  Object.entries(parseFormula(formula)).reduce((s, [el, n]) => s + ELEMENT_BY_SYMBOL[el].atomicMass * n, 0);

/** Checks that a component-form reaction conserves every element and charge. Gas-phase O2 in air is allowed when `air`. */
export function checkBalance({ reactants, products, air = false }) {
  const diff = {};
  let charge = 0;
  const unknown = [];
  const tally = (side, sign) => {
    for (const [pool, n] of Object.entries(side || {})) {
      if (!POOL[pool]) { unknown.push(pool); continue; }
      const [formula, z] = POOL[pool];
      charge += sign * n * z;
      for (const [el, k] of Object.entries(parseFormula(formula))) diff[el] = (diff[el] || 0) + sign * n * k;
    }
  };
  tally(reactants, -1);
  tally(products, 1);
  const elements = Object.fromEntries(Object.entries(diff).filter(([el, v]) => Math.abs(v) > 1e-9 && !(air && el === "O")));
  return { balanced: !unknown.length && !Object.keys(elements).length && Math.abs(charge) < 1e-9, elements, charge, unknown };
}

/** Atom balance of a printed equation such as "2Mg + O2 -> 2MgO". Charges use ^2+ / ^- notation. */
export function checkEquationText(equation) {
  const sides = String(equation).split(/<=>|⇌|->|→/);
  if (sides.length !== 2) throw new Error("Equation must have one arrow");
  const sum = (side) => {
    const acc = {};
    for (const term of side.split(/\s\+\s/)) {
      const t = term.trim().replace(/\((s|l|g|aq)\)/g, "").replace(/\^\d*[+-]|[+-]$/g, "");
      const m = t.match(/^(\d*)\s*(.+)$/);
      if (!m) throw new Error(`Cannot read "${term}"`);
      for (const [el, n] of Object.entries(parseFormula(m[2]))) acc[el] = (acc[el] || 0) + n * (m[1] ? Number(m[1]) : 1);
    }
    return acc;
  };
  const [l, r] = sides.map(sum);
  const off = [...new Set([...Object.keys(l), ...Object.keys(r)])].filter((el) => l[el] !== r[el]);
  return { balanced: !off.length, off };
}

/**
 * Limiting reagent for given stoichiometric coefficients and available moles.
 * @returns {{ limiting: string|null, maxExtent: number, excess: Record<string, number> }}
 */
export function limitingReagent(coefficients, available) {
  let limiting = null, maxExtent = Infinity;
  for (const [k, nu] of Object.entries(coefficients)) {
    if (nu <= 0) continue;
    const e = Math.max(0, available[k] || 0) / nu;
    if (e < maxExtent) { maxExtent = e; limiting = k; }
  }
  if (!Number.isFinite(maxExtent)) maxExtent = 0;
  const excess = {};
  for (const [k, nu] of Object.entries(coefficients)) if (nu > 0) excess[k] = Math.max(0, (available[k] || 0) - nu * maxExtent);
  return { limiting, maxExtent, excess };
}

/** Amount conversions. unit: mL | L | g | mg | mol | mmol | drops. Returns { ml } or { mol }. */
export function toAmount(value, unit, { M, density, dropMl = 0.05 } = {}) {
  const v = Number(value);
  if (!Number.isFinite(v) || v <= 0) throw new Error("Enter an amount greater than zero.");
  switch (unit) {
    case "mL": return { ml: v };
    case "L": return { ml: v * 1000 };
    case "drops": return { ml: v * dropMl, drops: v };
    case "g": case "mg": {
      if (!M) throw new Error("This substance is measured by volume.");
      return { mol: (unit === "g" ? v : v / 1000) / M };
    }
    case "mol": return { mol: v };
    case "mmol": return { mol: v / 1000 };
    default: throw new Error(`Unknown unit "${unit}".`);
  }
}

/** Checks a reaction rule before it can be approved: balance, known pools, a usable rate law and sources. */
export function validateReaction(r, { types, references }) {
  const errors = [];
  const need = (ok, m) => { if (!ok) errors.push(m); };
  need(/^[a-z0-9-]{3,60}$/.test(r?.id || ""), "Id must be 3–60 lowercase letters, digits or hyphens.");
  need(String(r.name || "").trim().length >= 3, "Name is required.");
  need(Object.hasOwn(types, r.type || ""), "Unknown reaction type.");
  need(String(r.equation || "").trim() && String(r.net || "").trim(), "The equation and the net equation are required.");
  need(["calculated", "approximate", "qualitative"].includes(r.accuracy), "Accuracy must be calculated, approximate or qualitative.");
  need(String(r.observation || "").trim().length >= 5, "Describe the expected observation.");
  need(Array.isArray(r.refs) && r.refs.length && r.refs.every((k) => Object.hasOwn(references, k)), `Give at least one source: ${Object.keys(references).join(", ")}.`);
  const side = (o) => o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).length && Object.values(o).every(Number.isFinite);
  need(side(r.reactants) && side(r.products), "Reactants and products must map engine pools to coefficients.");
  if (side(r.reactants) && side(r.products)) {
    const b = checkBalance({ ...r, air: Boolean(r.conditions?.ignited) });
    for (const u of b.unknown) errors.push(`Unknown engine pool "${u}".`);
    if (!b.unknown.length) {
      for (const [el, d] of Object.entries(b.elements)) errors.push(`${el} is not balanced (${d > 0 ? "+" : ""}${d} on the product side).`);
      need(Math.abs(b.charge) < 1e-9, `Charge is not balanced (${b.charge}).`);
    }
  }
  const q = r.rate || {};
  need(q.fast === true || q.burn === true || (q.k > 0 && q.k <= 1e6 && (q.Ea == null || (q.Ea >= 0 && q.Ea <= 400))), "The rate must be { fast: true } or give k > 0 (at 25 °C) and Ea from 0 to 400 kJ/mol.");
  for (const [pool, n] of Object.entries(q.orders || {})) {
    need(knownPool(pool.replace(/^free:/, "")) || /^(sp:|free:OH$)/.test(pool), `Unknown pool "${pool}" in the rate law.`);
    need(n >= 0 && n <= 3, `Order of ${pool} must be 0–3.`);
  }
  if (r.dH != null) need(Number.isFinite(r.dH) && Math.abs(r.dH) <= 5000, "Reaction enthalpy must be within ±5000 kJ/mol.");
  return { ok: !errors.length, errors };
}
