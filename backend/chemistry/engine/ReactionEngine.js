/**
 * Decides which reactions happen, advances the kinetic ones, and explains what happened.
 * Equilibrium chemistry (acid-base, precipitation, complexes, CO2) is read from the solver's
 * before/after states; everything else comes from the balanced records in data/reactions.js.
 */
import { COMPONENTS, SPECIES, MOLECULES, REACTION_SOLIDS, GASES } from "../data/species.js";
import { volumes, isAqueous, isDry, heatCapacity, equilibrate, precipitated, visibleLimit } from "./ChemicalMixingEngine.js";
import { limitingReagent } from "./StoichiometryEngine.js";

const R = 8.314462618;
const arrhenius = (rate, tempC) => rate.k * Math.exp((-(rate.Ea || 0) * 1000 / R) * (1 / (tempC + 273.15) - 1 / ((rate.Tref ?? 25) + 273.15)));

/** Moles available in a pool. */
export function poolAmount(v, pool, ds) {
  const [kind, id] = pool.includes(":") ? pool.split(":") : [null, pool];
  if (kind === "m") return v.mol[id] || 0;
  if (kind === "s") return v.rs[id] || 0;
  if (kind === "c") return v.und[id] || 0;
  if (kind === "g") return Infinity;
  if (pool === "H2O") return v.waterMol;
  if (pool === "H") {
    if (!isAqueous(v)) return Math.max(0, v.totals.H || 0);
    const L = volumes(v).aqMl / 1000;
    return ((v.eq.free.H || 0) + (v.eq.species.HSO4 || 0) + 2 * (v.eq.species.H3PO4 || 0) + (v.eq.species.H2Ox || 0) + (v.eq.species.HOx || 0)) * L;
  }
  return Math.max(0, (v.totals[pool] || 0) - precipitated(v, pool, ds));
}

function changePool(v, pool, dn) {
  const [kind, id] = pool.includes(":") ? pool.split(":") : [null, pool];
  const bump = (o, k) => { o[k] = (o[k] || 0) + dn; if (o[k] < 1e-15 && k !== "H") delete o[k]; };
  // Miscible liquids and, in mostly organic mixtures, acid and water carry their own volume.
  const m = kind === "m" ? MOLECULES[id] : null;
  const molarMl = m ? (m.density && m.solubility == null ? m.M / m.density : 0) : !isAqueous(v) && v.solMl > 0 ? { Ac: 57.2, H2O: 18.1 }[pool] || 0 : 0;
  if (molarMl) v.solMl = Math.max(0, v.solMl + dn * molarMl);
  if (kind === "m") bump(v.mol, id);
  else if (kind === "s") {
    const before = v.rs[id] || 0;
    bump(v.rs, id);
    if (dn > 0 && v.rs[id]) v.suspended[id] = REACTION_SOLIDS[id].metal || REACTION_SOLIDS[id].mirror ? 0 : ((v.suspended[id] || 0) * before + dn) / v.rs[id];
  }
  else if (kind === "c") bump(v.und, id);
  else if (kind === "g") { if (GASES[id]) bump(v.gasPending, id); }
  else if (pool === "H2O") v.waterMol = Math.max(0, v.waterMol + dn);
  else bump(v.totals, pool);
}

function concentrationOf(v, key, L, ds) {
  if (key.startsWith("free:")) { const id = key.slice(5); return (id === "OH" ? v.eq.species.OH : v.eq.free[id]) || 0; }
  if (key === "sp:HAc") return isAqueous(v) ? v.eq.species.HAc || 0 : Math.min(v.totals.Ac || 0, v.totals.H || 0) / L;
  return poolAmount(v, key, ds) / L;
}

function conditionsMet(r, v) {
  const c = r.conditions || {};
  if (c.Tmin != null && v.tempC < c.Tmin) return false;
  if (c.Tmax != null && v.tempC > c.Tmax) return false;
  if (c.dry && !isDry(v)) return false;
  if (c.ignited && !v.ignited) return false;
  if (r.rate.dry || r.rate.burn) return true;
  if (c.pHmin != null || c.pHmax != null) {
    if (v.eq.pH == null) return false;
    if (c.pHmin != null && v.eq.pH < c.pHmin) return false;
    if (c.pHmax != null && v.eq.pH > c.pHmax) return false;
  }
  return true;
}

export function applyExtent(v, r, xi, ds) {
  for (const p in r.reactants) changePool(v, p, -r.reactants[p] * xi);
  for (const p in r.products) changePool(v, p, r.products[p] * xi);
  v.extents[r.id] = (v.extents[r.id] || 0) + xi;
  if (r.dH) v.tempC -= (r.dH * xi * 1000) / heatCapacity(v, ds);
}

/** Largest extent the reactants allow. */
const maxExtent = (v, r, ds) => Math.min(...Object.entries(r.reactants).map(([p, nu]) => (nu > 0 ? poolAmount(v, p, ds) / nu : Infinity)));

/** Runs the instantaneous reactions to their limiting reagent. */
export function runFast(v, ds) {
  let any = false;
  for (let loop = 0; loop < 60; loop++) {
    let progressed = false;
    for (const r of ds.reactions) {
      if (!r.rate.fast || r.enabled === false) continue;
      const e = maxExtent(v, r, ds);
      if (!(e > 1e-9) || !conditionsMet(r, v)) continue;
      // When acid is limiting the pH rises as it is used, so approach the end in steps.
      const acidLimited = r.reactants.H > 0 && poolAmount(v, "H", ds) / r.reactants.H <= e * 1.5;
      applyExtent(v, r, acidLimited ? e * 0.6 : e, ds);
      equilibrate(v, ds, { heat: false });
      progressed = any = true;
    }
    if (!progressed) break;
  }
  return any;
}

/** Net molar rate (mol/s) of one kinetic reaction. */
export function reactionRate(v, r, ds) {
  if (!conditionsMet(r, v)) return 0;
  const rate = r.rate;
  const L = Math.max(volumes(v).aqMl, 0.05) / 1000;
  if (rate.burn) {
    const frac = ((v.mol.EtOH || 0) * 46.07 / 0.789) / Math.max(volumes(v).totalMl, 0.01);
    return frac < (r.conditions.minFraction || 0) ? 0 : rate.molPerSecond;
  }
  let k = arrhenius(rate, v.tempC);
  if (rate.dry) {
    const first = Object.keys(r.reactants)[0];
    return (k * poolAmount(v, first, ds)) / r.reactants[first] + 1e-7;
  }
  if (rate.catalyst) k *= poolAmount(v, rate.catalyst.pool, ds) / rate.catalyst.per;
  if (rate.catalystConc) k *= concentrationOf(v, rate.catalystConc, L, ds);
  if (rate.autocatalyst) k += arrhenius({ ...rate, k: rate.autocatalyst.k }, v.tempC) * concentrationOf(v, rate.autocatalyst.pool, L, ds);
  let forward = k;
  for (const [key, order] of Object.entries(rate.orders || {})) forward *= concentrationOf(v, key, L, ds) ** order;
  if (rate.area) return forward * poolAmount(v, rate.area, ds) ** (2 / 3) * (1 + 0.6 * v.stir) * 10;
  let back = 0;
  if (rate.reverse) { back = k / rate.reverse.K; for (const [key, order] of Object.entries(rate.reverse.orders)) back *= concentrationOf(v, key, L, ds) ** order; }
  return (forward - back) * L;
}

/** Advances all slow reactions by dt seconds with an adaptive explicit step. */
export function runKinetics(v, ds, dt) {
  const active = ds.reactions.filter((r) => !r.rate.fast && r.enabled !== false && Object.keys(r.reactants).every((p) => p === "H" || p === "H2O" || poolAmount(v, p, ds) > 1e-10 || (r.rate.reverse && Object.keys(r.products).some((q) => q.startsWith("m:") && poolAmount(v, q, ds) > 1e-10))));
  v.rates = {};
  if (!active.length) return false;
  let changed = false;
  for (const r of active) {
    let left = dt, total = 0;
    for (let i = 0; i < 12 && left > 1e-9; i++) {
      const rate = reactionRate(v, r, ds);
      if (Math.abs(rate) < 1e-13) break;
      const side = rate > 0 ? r.reactants : r.products;
      const limit = Math.min(...Object.entries(side).map(([p, nu]) => (nu > 0 && p !== "H2O" && !p.startsWith("g:") ? poolAmount(v, p, ds) / nu : Infinity)));
      if (!(limit > 1e-11)) break;
      let h = left, xi = rate * h;
      // Never use more than a fifth of the scarcest reagent per sub-step, unless it is nearly gone.
      const cap = limit < 1e-8 ? limit : i === 11 ? limit * 0.9 : limit * 0.2;
      if (Math.abs(xi) > cap) { xi = Math.sign(xi) * cap; h = Math.abs(xi / rate); }
      applyExtent(v, r, xi, ds);
      total += xi;
      left -= h;
      changed = true;
      if (r.reactants.H || r.products.H) equilibrate(v, ds, { heat: false });
    }
    if (total) v.rates[r.id] = total / dt;
  }
  if (changed) equilibrate(v, ds, { heat: false });
  return changed;
}

/** First incompatibility triggered by combining two sets of contents. */
export function checkCompatibility(v, portion, ds) {
  const pools = (c) => { const s = new Set(); for (const k in c.totals) if (k !== "H" && c.totals[k] > 1e-9) s.add(k); for (const k in c.mol) if (c.mol[k] > 1e-9) s.add(`m:${k}`); for (const k in c.rs || {}) if (c.rs[k] > 1e-9) s.add(`s:${k}`); for (const k in c.und) for (const q in ds.chemicalById[k]?.comp || {}) if (q !== "H") s.add(q); return s; };
  const a = pools(v), b = pools(portion);
  if (!a.size && !v.solMl) return null;
  const acid = (c) => (c.solMl > 0 ? (c.totals.H || 0) / (c.solMl / 1000) : 0);
  const strongest = Math.max(acid(v), acid(portion));
  for (const rule of ds.incompatibilities) {
    const has = (set, list) => list.some((x) => set.has(x));
    // Only pairs that are being brought together now, not two ions of the same reagent.
    const crossed = (has(a, rule.a) && has(b, rule.b)) || (has(b, rule.a) && has(a, rule.b)) || (rule.needAcid && has(a, rule.a) && has(a, rule.b) && acid(portion) >= rule.needAcid);
    if (!crossed) continue;
    if (rule.needAcid && strongest < rule.needAcid) continue;
    if (rule.needBase && strongest > 1e-3) continue;
    return { level: rule.level, id: rule.id, message: rule.message };
  }
  return null;
}

// ---------------------------------------------------------------- explanation of a change

const coef = (n) => (n === 1 ? "" : String(Number(n.toFixed(2))));
const poolLabel = (p) => {
  const [kind, id] = p.includes(":") ? p.split(":") : [null, p];
  return kind === "m" ? MOLECULES[id].label : kind === "s" ? REACTION_SOLIDS[id].label : kind === "g" ? GASES[id]?.label || "H₂O" : p === "H2O" ? "H₂O" : COMPONENTS[p]?.label || id;
};

/** Net ionic equation of a phase forming. */
export function phaseEquation(id, ds) {
  const p = ds.PHASES[id];
  const terms = Object.entries(p.nu).map(([k, n]) => (k === "H" && n < 0 ? `${coef(-n)}OH⁻` : `${coef(n)}${COMPONENTS[k].label}`));
  return `${terms.join(" + ")} → ${p.label}(${p.gas ? "g" : "s"})`;
}

const COMPLEX_GROUPS = [
  { id: "cu-nh3", ids: ["CuNH34", "CuNH33", "CuNH32", "CuNH31"], eq: "Cu²⁺ + 4NH₃ ⇌ [Cu(NH₃)₄]²⁺", name: "Tetraamminecopper(II) complex", nu: { Cu: 1, NH3: 4 }, main: "CuNH34" },
  { id: "ag-nh3", ids: ["AgNH32", "AgNH31"], eq: "Ag⁺ + 2NH₃ ⇌ [Ag(NH₃)₂]⁺", name: "Diamminesilver(I) complex", nu: { Ag: 1, NH3: 2 }, main: "AgNH32" },
  { id: "ni-nh3", ids: ["NiNH36", "NiNH34", "NiNH32"], eq: "Ni²⁺ + 6NH₃ ⇌ [Ni(NH₃)₆]²⁺", name: "Hexaamminenickel(II) complex", nu: { Ni: 1, NH3: 6 }, main: "NiNH36" },
  { id: "zn-nh3", ids: ["ZnNH34", "ZnNH32"], eq: "Zn²⁺ + 4NH₃ ⇌ [Zn(NH₃)₄]²⁺", name: "Tetraamminezinc(II) complex", nu: { Zn: 1, NH3: 4 }, main: "ZnNH34" },
  { id: "fe-scn", ids: ["FeSCN", "FeSCN2"], eq: "Fe³⁺ + SCN⁻ ⇌ [Fe(SCN)]²⁺", name: "Thiocyanatoiron(III) complex", nu: { Fe3: 1, SCN: 1 }, main: "FeSCN" },
  { id: "fe-sal", ids: ["FeSal"], eq: "Fe³⁺ + HOC₆H₄COO⁻ ⇌ [Fe(OC₆H₄COO)]⁺ + H⁺", name: "Iron(III) salicylate complex", nu: { Fe3: 1, Sal: 1 }, main: "FeSal" },
  { id: "fe-pho", ids: ["FePhO"], eq: "Fe³⁺ + C₆H₅OH ⇌ [Fe(OC₆H₅)]²⁺ + H⁺", name: "Iron(III) phenolate complex", nu: { Fe3: 1, PhO: 1 }, main: "FePhO" },
  { id: "co-cl", ids: ["CoCl4"], eq: "[Co(H₂O)₆]²⁺ + 4Cl⁻ ⇌ [CoCl₄]²⁻ + 6H₂O", name: "Tetrachloridocobaltate(II)", nu: { Co: 1, Cl: 4 }, main: "CoCl4" },
  { id: "zn-oh", ids: ["ZnOH4"], eq: "Zn²⁺ + 4OH⁻ ⇌ [Zn(OH)₄]²⁻", name: "Tetrahydroxidozincate", nu: { Zn: 1 }, main: "ZnOH4" },
  { id: "al-oh", ids: ["AlOH4"], eq: "Al³⁺ + 4OH⁻ ⇌ [Al(OH)₄]⁻", name: "Tetrahydroxidoaluminate", nu: { Al: 1 }, main: "AlOH4" },
  { id: "pb-oh", ids: ["PbOH3"], eq: "Pb²⁺ + 3OH⁻ ⇌ [Pb(OH)₃]⁻", name: "Trihydroxidoplumbate(II)", nu: { Pb: 1 }, main: "PbOH3" },
  { id: "cr-dimer", ids: ["Cr2O7"], eq: "2CrO₄²⁻ + 2H⁺ ⇌ Cr₂O₇²⁻ + H₂O", name: "Chromate–dichromate equilibrium", nu: { CrO4: 2 }, main: "Cr2O7", type: "equilibrium" },
  { id: "i3", ids: ["I3"], eq: "I₂ + I⁻ ⇌ I₃⁻", name: "Triiodide equilibrium", nu: { I2: 1, I: 1 }, main: "I3", type: "equilibrium" },
];
export const COMPLEXES = COMPLEX_GROUPS;

/** Moles view used to compare "before" and "after" of a mixing step. */
export function snapshotState(v) {
  const L = volumes(v).aqMl / 1000;
  const sp = {};
  for (const id in v.eq.species) sp[id] = v.eq.species[id] * L;
  return { L, species: sp, freeH: (v.eq.free.H || 0) * L, phases: { ...v.eq.phases }, extents: { ...v.extents }, totals: { ...v.totals }, gas: gasTotals(v), pools: poolsOf(v), pH: v.eq.pH, tempC: v.tempC };
}
const gasTotals = (v) => { const g = { ...v.gasEvolved }; for (const k in v.gasPending) g[k] = (g[k] || 0) + v.gasPending[k]; return g; };
const poolsOf = (v) => { const p = { ...v.totals }; for (const k in v.mol) p[`m:${k}`] = v.mol[k]; for (const k in v.rs) p[`s:${k}`] = v.rs[k]; for (const k in v.und) p[`c:${k}`] = v.und[k]; return p; };

/** Adds the snapshot of an incoming portion (speciated at its own strength) to a vessel snapshot. */
export function addPortionSnapshot(snap, portion, ds) {
  const out = { ...snap, species: { ...snap.species }, phases: { ...snap.phases }, pools: { ...snap.pools }, totals: { ...snap.totals } };
  const merge = (o, src) => { for (const k in src) o[k] = (o[k] || 0) + src[k]; };
  merge(out.pools, portion.totals); merge(out.totals, portion.totals);
  for (const k in portion.mol) out.pools[`m:${k}`] = (out.pools[`m:${k}`] || 0) + portion.mol[k];
  for (const k in portion.rs || {}) out.pools[`s:${k}`] = (out.pools[`s:${k}`] || 0) + portion.rs[k];
  merge(out.phases, portion.solids || {});
  if (portion.solMl > 0) {
    const L = portion.solMl / 1000, conc = {};
    for (const k in portion.totals) conc[k] = portion.totals[k] / L;
    const eq = ds.speciate(conc, 25);
    for (const id in eq.species) out.species[id] = (out.species[id] || 0) + eq.species[id] * L;
    out.freeH = (out.freeH || 0) + eq.free.H * L;
  }
  return out;
}

/**
 * Compares two states and lists every reaction that took place with full stoichiometry.
 * Extents come from the engine, never from a lookup by reagent name.
 */
export function describeChange(before, after, ds) {
  const out = [];
  const total = (k) => Math.max(0, before.pools[k] || 0);
  const entry = (base, nu, products, extent, availability) => {
    const avail = availability || Object.fromEntries(Object.keys(nu).map((k) => [k, total(k)]));
    const lim = limitingReagent(nu, avail);
    if (!(extent > 1e-8)) return;
    const pct = lim.maxExtent > 0 ? Math.min(100, (extent / lim.maxExtent) * 100) : 100;
    out.push({
      ...base, extentMol: extent,
      reactants: Object.entries(nu).filter(([, n]) => n > 0).map(([k, n]) => ({ pool: k, label: base.labels?.[k] || poolLabel(k), ratio: n, initialMol: avail[k], consumedMol: n * extent, remainingMol: Math.max(0, avail[k] - n * extent) })),
      products: Object.entries(products).filter(([, n]) => n > 0).map(([label, n]) => ({ label, ratio: n, producedMol: n * extent })),
      limiting: lim.limiting ? base.labels?.[lim.limiting] || poolLabel(lim.limiting) : null, completionPct: pct,
      status: pct > 99 ? "Complete (limiting reagent used up)" : base.equilibrium ? "At equilibrium" : pct > 0 ? "Partial / in progress" : "Not started",
    });
  };

  // Proton transfer: OH- consumed plus protons gained by weak bases.
  const protonsOn = (s, comp) => Object.entries(s.species).reduce((sum, [id, n]) => { const a = SPECIES[id].a; return a[comp] && a.H > 0 ? sum + a.H * n : sum; }, 0);
  const bases = ["NH3", "CO3", "PO4", "Ac", "Cit", "Ox", "Bz", "Sal", "PhO"];
  const oh = (before.species.OH || 0) - (after.species.OH || 0);
  const ohInPhases = Object.keys(after.phases).reduce((s, id) => { const h = ds.PHASES[id].nu.H || 0; return h < 0 ? s - h * (after.phases[id] - (before.phases[id] || 0)) : s; }, 0);
  const hydroxoTotal = (s) => ["AlOH4", "ZnOH4", "PbOH3"].reduce((sum, id) => sum + (s.species[id] || 0) * -SPECIES[id].a.H, 0);
  const strong = Math.max(0, oh - ohInPhases - (hydroxoTotal(after) - hydroxoTotal(before)));
  const co2 = Math.max(0, (after.gas.CO2 || 0) - (before.gas.CO2 || 0));
  let gained = 0;
  const gainedBy = {};
  for (const b of bases) {
    if (!(before.totals[b] > 0)) continue;
    const d = protonsOn(after, b) - protonsOn(before, b) + (b === "CO3" ? 2 * co2 : 0);
    if (d > 1e-8) { gained += d; gainedBy[b] = d; }
  }
  const acidAvail = Math.max(0, before.freeH || 0) + bases.concat("SO4").reduce((s, b) => s + protonsOn(before, b), 0);
  const ionised = Object.values(before.extents).length === Object.values(after.extents).length && JSON.stringify(before.extents) === JSON.stringify(after.extents);
  if (ionised) {
    if (strong > Math.max(1e-7, 1e-5 * after.L) && acidAvail > 1e-7) {
      const weak = bases.find((b) => protonsOn(before, b) > 1e-7 && (before.freeH || 0) < 0.2 * strong);
      const acidLabel = weak ? { Ac: "CH₃COOH", NH3: "NH₄⁺", CO3: "HCO₃⁻ / H₂CO₃", PO4: "H₂PO₄⁻ / HPO₄²⁻", Cit: "citric acid", Ox: "H₂C₂O₄", Bz: "C₆H₅COOH", Sal: "salicylic acid", PhO: "C₆H₅OH" }[weak] : "H⁺";
      entry({ id: "neutralization", name: weak ? "Neutralisation of a weak acid" : "Neutralisation", type: "neutralization", equation: `${acidLabel} + OH⁻ → ${weak ? "conjugate base + " : ""}H₂O`, net: weak ? "HA + OH⁻ → A⁻ + H₂O" : "H⁺ + OH⁻ → H₂O", labels: { acid: acidLabel, base: "OH⁻" }, accuracy: "calculated" },
        { acid: 1, base: 1 }, { "H₂O": 1 }, strong, { acid: Math.max(acidAvail, strong), base: before.species.OH || strong });
    }
    for (const b of Object.keys(gainedBy)) {
      const n = gainedBy[b] - (b === "CO3" ? 2 * co2 : 0);
      if (n > 1e-7 && (before.freeH || 0) > 0.05 * n) {
        entry({ id: `protonation-${b}`, name: `Protonation of ${COMPONENTS[b].name}`, type: "acid-base", equation: `${COMPONENTS[b].label} + H⁺ ⇌ ${SPECIES[{ NH3: "NH4", CO3: "HCO3", PO4: "HPO4", Ac: "HAc", Cit: "HCit", Ox: "HOx", Bz: "HBz", Sal: "HSal", PhO: "PhOH" }[b]].label}`, net: "B + H⁺ ⇌ HB⁺", labels: { base: COMPONENTS[b].label, acid: "H⁺" }, equilibrium: true, accuracy: "calculated" },
          { base: 1, acid: 1 }, { "conjugate acid": 1 }, n, { base: Math.max(n, before.totals[b] - 0), acid: Math.max(n, before.freeH || 0) });
      }
    }
  }
  if (co2 > 1e-8 && !Object.keys(after.extents).some((id) => (ds.reactionById[id]?.products || {})["g:CO2"] && after.extents[id] !== before.extents[id])) {
    entry({ id: "co2", name: "Carbonate and acid", type: "gas-evolution", equation: "CO₃²⁻ + 2H⁺ → CO₂(g) + H₂O", net: "CO₃²⁻ + 2H⁺ → CO₂(g) + H₂O", labels: { CO3: "CO₃²⁻ / HCO₃⁻", H: "H⁺" }, accuracy: "calculated" },
      { CO3: 1, H: 2 }, { "CO₂": 1, "H₂O": 1 }, co2, { CO3: total("CO3"), H: Math.max(2 * co2, acidAvail) });
  }

  for (const id in after.phases) {
    const d = after.phases[id] - (before.phases[id] || 0);
    const p = ds.PHASES[id];
    if (p.gas || d < visibleLimit(p, after.totals, after.L)) continue;
    const nu = Object.fromEntries(Object.entries(p.nu).filter(([, n]) => n > 0));
    const avail = Object.fromEntries(Object.keys(nu).map((k) => [k, k === "H" ? Infinity : total(k)]));
    if (p.nu.H < 0) { nu.OH = -p.nu.H; avail.OH = Math.max(-p.nu.H * d, (before.species.OH || 0) + (before.totals.NH3 || 0)); }
    delete nu.H;
    entry({ id: `ppt-${id}`, name: p.soluble ? `Crystallisation of ${p.name}` : `Precipitation of ${p.name}`, type: p.soluble ? "solubility" : "precipitation", equation: phaseEquation(id, ds), net: phaseEquation(id, ds), labels: { OH: "OH⁻" }, equilibrium: true, phase: id, accuracy: "calculated" }, nu, { [p.label]: 1 }, d, avail);
  }
  for (const g of COMPLEX_GROUPS) {
    const n = (s) => g.ids.reduce((sum, id) => sum + (s.species[id] || 0), 0);
    const d = n(after) - n(before);
    if (d < 1e-7) continue;
    entry({ id: g.id, name: g.name, type: g.type || "complexation", equation: g.eq, net: g.eq, equilibrium: true, accuracy: SPECIES[g.main].effective ? "approximate" : "calculated" }, g.nu, { [SPECIES[g.main].label]: 1 }, d);
  }
  for (const id in after.extents) {
    const d = after.extents[id] - (before.extents[id] || 0);
    const r = ds.reactionById[id];
    if (!r || Math.abs(d) < 1e-9) continue;
    const labels = Object.fromEntries(Object.keys(r.reactants).map((p) => [p, p.startsWith("c:") ? ds.chemicalById[p.slice(2)].formula : poolLabel(p)]));
    entry({ id, name: r.name, type: r.type, equation: r.equation, net: r.net, labels, accuracy: r.accuracy, observation: r.observation, equilibrium: Boolean(r.rate.reverse), kinetic: !r.rate.fast }, r.reactants,
      Object.fromEntries(Object.entries(r.products).filter(([, n]) => n > 0).map(([p, n]) => [p.startsWith("c:") ? ds.chemicalById[p.slice(2)].formula : poolLabel(p), n])), Math.abs(d),
      r.reactants.H ? { ...Object.fromEntries(Object.keys(r.reactants).map((p) => [p, total(p)])), H: Math.max(acidAvail, r.reactants.H * d) } : undefined);
  }
  // Side equilibria that involve under 1% of the main change are not worth reporting.
  const main = Math.max(0, ...out.map((r) => r.extentMol));
  return out.filter((r) => r.extentMol > 1e-7 && r.extentMol >= 0.01 * main).sort((a, b) => b.extentMol - a.extentMol);
}

/** Molecular equation for a double displacement between two simple salts/acids/bases, or null. */
export function molecularEquation(a, b, phase) {
  const simple = (c) => { const e = Object.entries(c.comp || {}); return e.length === 2 && !Object.keys(c.mol || {}).length ? e : null; };
  if (!phase || !simple(a) || !simple(b)) return null;
  const nu = Object.entries(phase.nu);
  if (nu.length !== 2) return null;
  const find = (c, k) => (c.comp[k] ? c.comp[k] : 0);
  let [k1, k2] = nu.map(([k]) => k);
  let A = a, B = b;
  if (!find(A, k1)) [k1, k2] = [k2, k1];
  if (!find(A, k1) || !find(B, k2) || find(A, k1) * phase.nu[k1] <= 0 || find(B, k2) * phase.nu[k2] <= 0) return null;
  const other = (c, k) => simple(c).find(([q]) => q !== k);
  for (let p = 1; p <= 6; p++) {
    const na = (phase.nu[k1] * p) / find(A, k1), nb = (phase.nu[k2] * p) / find(B, k2);
    if (!Number.isInteger(na) || !Number.isInteger(nb)) continue;
    const [oa, xa] = other(A, k1), [ob, xb] = other(B, k2);
    if (oa === "H" || ob === "H" || k1 === "H" || k2 === "H") return null;
    const ca = xa * na, cb = xb * nb;
    const [cat, nc, an, nan] = COMPONENTS[oa].charge > 0 ? [oa, ca, ob, cb] : [ob, cb, oa, ca];
    const gcd = (x, y) => (y ? gcd(y, x % y) : x);
    const g = gcd(nc, nan);
    const strip = (k) => COMPONENTS[k].label.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+$/, "");
    const sub = (n) => (n === 1 ? "" : String(n).replace(/\d/g, (d) => "₀₁₂₃₄₅₆₇₈₉"[d]));
    const wrap = (k, n) => (n > 1 && /[₀-₉]|[A-Z].*[A-Z]/.test(strip(k)) ? `(${strip(k)})${sub(n)}` : `${strip(k)}${sub(n)}`);
    const pretty = (f) => f.replace(/·.*$/, "").replace(/\d/g, (d) => "₀₁₂₃₄₅₆₇₈₉"[d]);
    return `${coef(na)}${pretty(A.formula)} + ${coef(nb)}${pretty(B.formula)} → ${coef(p)}${phase.label}↓ + ${coef(g)}${wrap(cat, nc / g)}${wrap(an, nan / g)}`;
  }
  return null;
}
