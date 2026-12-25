/** Inventory search, dispensing options and validation of owner-supplied chemical records. */
import { CHEMICAL_CATEGORIES, GHS } from "../data/chemicals.js";
import { COMPONENTS, MOLECULES, PHASES } from "../data/species.js";
import { molarMass } from "./StoichiometryEngine.js";

const plain = (s) => String(s || "").toLowerCase().replace(/[₀-₉]/g, (d) => "₀₁₂₃₄₅₆₇₈₉".indexOf(d));
export function searchChemicals(chemicals, { query = "", category = "", form = "", hazard = "" } = {}) {
  const q = plain(query).trim();
  return chemicals.filter((c) => (!q || plain(c.name).includes(q) || plain(c.formula).includes(q) || (c.cas || "").includes(q)) &&
    (!category || c.category === category) && (!form || c.forms[form]) && (!hazard || c.ghs?.includes(hazard)));
}

/** Inventory chemicals whose formula contains an element. */
export const chemicalsWithElement = (chemicals, symbol) => chemicals.filter((c) => c.M && !/buffer|mixture|citrate/.test(c.formula) && new RegExp(`${symbol}(?![a-z])`).test(c.formula));

const UNITS = { solution: ["mL", "L", "mol", "mmol"], liquid: ["mL", "L", "g", "mol"], solid: ["g", "mg", "mol", "mmol"], gas: ["mL", "L", "mol", "mmol"], drops: ["drops"] };
const DEFAULT_AMOUNT = { solution: 10, liquid: 10, solid: 1, gas: 50, drops: 3 };
const FORM_LABEL = { solution: "Solution", liquid: "Pure liquid", solid: "Solid", gas: "Gas", drops: "Drops" };
/** What the "add chemical" dialog offers for a substance. */
export function dispensingOptions(chemical) {
  return Object.entries(chemical.forms).map(([form, spec]) => ({
    form, label: FORM_LABEL[form], units: UNITS[form], defaultAmount: DEFAULT_AMOUNT[form],
    concentration: form === "solution" ? { default: spec.c, min: spec.min, max: spec.max, fixed: spec.min === spec.max } : null,
  }));
}

/**
 * Checks a chemical record before it can be approved: charge neutrality, formula mass against the
 * stated molar mass, sensible ranges, and components the engine can actually compute with.
 */
export function validateChemical(c) {
  const errors = [], warnings = [];
  const need = (ok, msg) => { if (!ok) errors.push(msg); };
  const entries = (o) => (o && typeof o === "object" && !Array.isArray(o) ? Object.entries(o) : []);
  need(/^[a-z0-9-]{2,40}$/.test(c.id || ""), "Id must be 2–40 lowercase letters, digits or hyphens.");
  need(String(c.name || "").trim().length >= 2, "Name is required.");
  need(typeof c.formula === "string" && c.formula, "Formula is required.");
  need(Object.hasOwn(CHEMICAL_CATEGORIES, c.category || ""), "Unknown category.");
  need(entries(c.forms).length, "At least one form (solution, solid, liquid, gas) is required.");
  for (const [f, spec] of entries(c.forms)) need(FORM_LABEL[f] && spec && typeof spec === "object", `Unknown form "${f}".`);
  for (const g of Array.isArray(c.ghs) ? c.ghs : []) need(Object.hasOwn(GHS, g), `Unknown hazard symbol "${g}".`);
  for (const [k, lo, hi] of [["M", 1, 1000], ["density", 0.0001, 25], ["mp", -273, 4000], ["bp", -273, 6000]]) if (c[k] != null) need(Number.isFinite(c[k]) && c[k] >= lo && c[k] <= hi, `${k} is outside ${lo}–${hi}.`);
  if (c.formula && c.M) {
    let m = null;
    try { m = molarMass(c.formula); } catch { warnings.push("The formula could not be parsed, so the molar mass was not checked."); }
    if (m) need(Math.abs(m - c.M) <= Math.max(0.05, 0.003 * m), `Molar mass ${c.M} does not match the formula (${m.toFixed(2)} g/mol).`);
  }
  let charge = 0;
  for (const [db, src, what] of [[COMPONENTS, c.comp, "component"], [MOLECULES, c.mol, "molecule"]]) for (const [k, n] of entries(src)) {
    need(Object.hasOwn(db, k), `Unknown engine ${what} "${k}".`);
    need(Number.isFinite(n), `Amount of ${k} must be a number.`);
    if (k !== "H") need(n > 0, `Amount of ${k} must be positive.`);
    charge += (db[k]?.charge || 0) * n;
  }
  need(Math.abs(charge) < 1e-6, `The engine composition is not electrically neutral (net charge ${charge}).`);
  need(c.indicator || entries(c.comp).length || entries(c.mol).length || c.forms?.solid?.solid || c.id === "water", "Map the substance to engine components; otherwise its reactions cannot be computed.");
  const s = c.forms?.solution;
  if (s) need(s.c > 0 && s.min > 0 && s.min <= s.c && s.c <= s.max && s.max <= 18, "Solution concentrations must satisfy 0 < min ≤ default ≤ max ≤ 18 mol/L.");
  const solid = c.forms?.solid;
  if (solid?.phase) need(Object.hasOwn(PHASES, solid.phase), `Unknown solid phase "${solid.phase}".`);
  if (solid && !solid.phase && !solid.solid) need(Array.isArray(solid.solubility) && solid.solubility.length > 0 && solid.solubility.every((r, i, a) => Array.isArray(r) && r.length === 2 && r[1] > 0 && (!i || r[0] > a[i - 1][0])), "A soluble solid needs a solubility table [[°C, g per 100 g water], …] in rising temperature order.");
  if (solid) need(c.M > 0, "A solid needs its molar mass.");
  if (c.forms?.liquid && c.id !== "water") need(c.density > 0 && c.M > 0, "A liquid needs its density and molar mass.");
  return { ok: !errors.length, errors, warnings };
}
