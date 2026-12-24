/**
 * The laboratory as a deterministic state machine.
 *
 *   world' = applyAction(world, action)        every student operation, including elapsed time
 *
 * The browser applies actions as they happen and sends the same log to the server, which replays
 * it with the same code. Submitted results are taken from that replay, not from the client.
 */
import { STATIONS, VESSELS } from "../data/equipment.js";
import { FLAME, REACTION_SOLIDS } from "../data/species.js";
import { createVessel, equilibrate, makePortion, pourIn, drawPortion, dissolve, volumes, isAqueous, isDry, contentsMass, heatCapacity } from "./ChemicalMixingEngine.js";
import { runFast, runKinetics, checkCompatibility, snapshotState, addPortionSnapshot, describeChange, molecularEquation } from "./ReactionEngine.js";
import { stepStation, stepTemperature } from "./TemperatureEngine.js";
import { createCell, stepCell, cellReady, evaluateCell } from "./ElectrochemistryEngine.js";
import { meltingRange } from "./PhaseTransitionEngine.js";
import { toAmount } from "./StoichiometryEngine.js";
import { measure, scanVessel } from "./ObservationEngine.js";
import { ELEMENT_BY_SYMBOL } from "../data/elements.js";
import { MOLECULE_MODELS } from "../data/molecules.js";

export const LIMITS = { maxVessels: 14, maxActions: 3000, maxSimSeconds: 3 * 3600, maxAdvance: 600, pressure: [60, 110], ambientC: 25 };
export class LabError extends Error {
  constructor(message, level = "invalid") { super(message); this.name = "LabError"; this.level = level; }
}
const fail = (message, level) => { throw new LabError(message, level); };

export function createWorld({ pressureKPa = 101.325, meterCalibrated = true, meterError = { offset: 0, slope: 1 } } = {}) {
  const stations = {};
  for (const [id, s] of Object.entries(STATIONS)) stations[id] = { on: false, setC: 60, tempC: s.fixed ?? 25, rpm: 0, vesselId: null };
  return {
    time: 0, ambientC: LIMITS.ambientC, pressureKPa, vessels: {}, order: [], stations, seq: 0, safety: false,
    meters: { ph: { calibrated: meterCalibrated, ...meterError, points: [] } }, cell: createCell(), flame: null, melting: null,
    readings: [], reactions: [], events: {}, lastReport: null,
  };
}

const vesselOf = (w, id) => w.vessels[id] || fail("That container is no longer on the bench.");
const bump = (w, key, n = 1) => { w.events[key] = (w.events[key] || 0) + n; };

function amountOf(chemical, a, form) {
  if (form === "drops") return { drops: Math.max(1, Math.round(a.unit === "drops" ? a.amount : a.amount / chemical.forms.drops.dropMl)) };
  const r = toAmount(a.amount, a.unit, { M: chemical.M, density: chemical.density });
  if (form === "solid") return r.mol != null ? { mol: r.mol } : fail("Weigh solids in g or mg.");
  if (r.ml != null) return { ml: r.ml };
  if (form === "solution") return { ml: (r.mol / a.concentration) * 1000 };
  if (form === "liquid") return { ml: (r.mol * chemical.M) / chemical.density };
  return { ml: r.mol * 24465 };
}

const refresh = (v, ds) => { equilibrate(v, ds); if (isAqueous(v) && runFast(v, ds)) equilibrate(v, ds, { heat: false }); v.dirty = false; };

/** Records what a mixing step did: reactions found plus the student-facing outcome. */
function report(w, v, before, ds, context) {
  const after = snapshotState(v);
  const reactions = describeChange(before, after, ds);
  const two = context.chemicals?.filter(Boolean) || [];
  for (const r of reactions) {
    if (r.phase && two.length === 2) { const m = molecularEquation(two[0], two[1], ds.PHASES[r.phase]) || molecularEquation(two[1], two[0], ds.PHASES[r.phase]); if (m) r.molecular = m; }
    w.reactions.push({ t: w.time, vesselId: v.id, id: r.id, name: r.name, type: r.type, equation: r.molecular || r.equation, net: r.net, extentMol: r.extentMol, limiting: r.limiting, completionPct: r.completionPct });
    bump(w, `reaction:${r.id}`);
  }
  if (w.reactions.length > 200) w.reactions.splice(0, w.reactions.length - 200);
  return {
    vesselId: v.id, t: w.time, title: context.title, reactions, deltaT: after.tempC - before.tempC, pHBefore: before.pH, pHAfter: after.pH,
    message: reactions.length ? null : context.quiet || "No observable reaction is predicted under the selected conditions.",
  };
}

const HANDLERS = {
  putOnSafety(w) { w.safety = true; bump(w, "safety"); },

  addVessel(w, a) {
    if (!VESSELS[a.vesselType]) fail("Unknown container.");
    if (w.order.length >= LIMITS.maxVessels) fail(`The bench holds ${LIMITS.maxVessels} containers. Remove one first.`);
    const id = `v${++w.seq}`;
    const name = VESSELS[a.vesselType].name.replace(/ \(.*/, "");
    let n = 1;
    while (w.order.some((k) => w.vessels[k].label === `${name} ${n}`)) n++;
    w.vessels[id] = createVessel(id, a.vesselType, { label: String(a.label || `${name} ${n}`).slice(0, 40), x: a.x || 0, z: a.z || 0 });
    w.order.push(id);
    if (a.station) HANDLERS.moveVessel(w, { vesselId: id, station: a.station });
    return { vesselId: id };
  },
  removeVessel(w, a) {
    const v = vesselOf(w, a.vesselId);
    if (w.stations[v.station]?.vesselId === v.id) w.stations[v.station].vesselId = null;
    delete w.vessels[v.id];
    w.order = w.order.filter((k) => k !== v.id);
  },
  moveVessel(w, a) {
    const v = vesselOf(w, a.vesselId);
    const to = a.station || "bench";
    if (to !== "bench") {
      const s = STATIONS[to] || fail("Unknown station.");
      if (!s.accepts.includes(v.type)) fail(`${v.label} does not fit on the ${s.name.toLowerCase()}.`);
      const other = w.stations[to].vesselId;
      if (other && other !== v.id) fail(`The ${s.name.toLowerCase()} is already in use by ${w.vessels[other].label}.`);
      if (s.max && w.stations[to].tempC > VESSELS[v.type].maxHeatC && w.stations[to].tempC > 100) fail(`${v.label} could crack at ${Math.round(w.stations[to].tempC)} °C. Use a porcelain crucible or lower the temperature.`, "blocked");
    }
    if (w.stations[v.station]) w.stations[v.station].vesselId = null;
    v.station = to;
    if (to !== "bench") { w.stations[to].vesselId = v.id; bump(w, `station:${to}`); }
    if (Number.isFinite(a.x)) v.x = a.x;
    if (Number.isFinite(a.z)) v.z = a.z;
    if (!STATIONS[to]?.stir) v.stir = 0;
  },
  emptyVessel(w, a) {
    const v = vesselOf(w, a.vesselId);
    const fresh = createVessel(v.id, v.type, { label: v.label, x: v.x, z: v.z, station: v.station });
    w.vessels[v.id] = fresh;
    bump(w, "emptied");
  },

  addChemical(w, a, ds) {
    const v = vesselOf(w, a.vesselId);
    const c = ds.chemicalById[a.chemicalId] || fail("That chemical is not in the inventory.");
    const form = a.form && c.forms[a.form] ? a.form : c.forms.solid && ["g", "mg"].includes(a.unit) ? "solid" : Object.keys(c.forms)[0];
    let concentration = null;
    if (form === "solution") {
      const s = c.forms.solution;
      concentration = Number(a.concentration ?? s.c);
      if (!(concentration >= s.min * 0.999 && concentration <= s.max * 1.001)) fail(`${c.name} is available from ${s.min} to ${s.max} mol/L.`);
    }
    const amount = amountOf(c, { ...a, concentration }, form);
    if (form === "gas" && !isAqueous(v)) fail("Bubble the gas into a liquid.");
    if (amount.mol > 0 && amount.mol * c.M > 100) fail("Use 100 g or less of a solid in one step.");
    const incomingMl = form === "gas" ? 0 : amount.ml || 0;
    const vol = volumes(v).totalMl;
    if (vol + incomingMl > v.capacityMl * 1.001) fail(`${v.label} holds ${v.capacityMl} mL and already contains ${vol.toFixed(1)} mL.`);
    if (v.type === "burette" && form !== "solution" && c.id !== "water") fail("Only solutions go in a burette.");
    const portion = makePortion(c, ds, { form, concentration, ...amount }, w.ambientC);
    const clash = checkCompatibility(v, portion, ds);
    if (clash) fail(clash.message, clash.level);
    if (c.id === "water" && (v.totals.SO4 || 0) / Math.max(v.solMl / 1000, 1e-6) > 9 && v.solMl > 1) fail("Never add water to concentrated sulfuric acid. Add the acid slowly to water instead.", "blocked");
    if (v.tempC > 110 && form !== "solid") fail("The container is too hot. Let it cool before adding a liquid.", "blocked");
    const wasEmpty = vol < 0.01 && !Object.keys(v.und).length && !Object.keys(v.rs).length && !Object.keys(v.eq.phases).length;
    const before = addPortionSnapshot(snapshotState(v), portion, ds);
    const previous = v.added.map((x) => ds.chemicalById[x.chemicalId]).filter((x) => x && x.id !== "water" && x.category !== "indicator");
    pourIn(v, portion, ds);
    v.added.push({ chemicalId: c.id, name: c.name, form, concentration, ml: portion.solMl || incomingMl, mol: portion.moles, drops: amount.drops || 0, t: w.time });
    refresh(v, ds);
    bump(w, `add:${c.id}`);
    const distinct = [...new Map(previous.map((x) => [x.id, x])).values()];
    w.lastReport = report(w, v, wasEmpty ? snapshotState(v) : before, ds, {
      title: `${c.name} added to ${v.label}`, chemicals: distinct.length === 1 ? [distinct[0], c] : [],
      quiet: wasEmpty ? `${v.label} now contains: ${c.name}.` : c.id === "starch" ? "Starch added. It turns blue-black only if iodine and iodide are present." : c.category === "indicator" ? "Indicator added. Its colour follows the pH." : c.id === "water" ? "Diluted. No chemical reaction." : form === "solid" ? "Solid added. Watch whether it dissolves or reacts." : null,
    });
    return { vesselId: v.id, incomingMl };
  },

  transfer(w, a, ds) {
    const from = vesselOf(w, a.fromId), to = vesselOf(w, a.toId);
    if (from === to) fail("Choose two different containers.");
    const have = volumes(from).totalMl;
    if (have < 0.005) fail(`${from.label} has no liquid to pour.`);
    const ml = Number(a.ml);
    if (!(ml > 0)) fail("Enter a volume greater than zero.");
    const take = Math.min(ml, have);
    if (volumes(to).totalMl + take > to.capacityMl * 1.001) fail(`${to.label} would overflow.`);
    if (from.type === "burette" && !(from.station === "burette")) fail("Clamp the burette in its stand first.");
    const probe = drawPortion(structuredClone(from), take, ds, { withSolids: a.withSolids, filtered: a.filtered, from: a.layer === "bottom" ? "bottom" : "mixed" });
    const clash = checkCompatibility(to, probe, ds);
    if (clash) fail(clash.message, clash.level);
    const wasEmpty = volumes(to).totalMl < 0.01 && !Object.keys(to.und).length && !Object.keys(to.rs).length;
    const portion = drawPortion(from, take, ds, { withSolids: a.withSolids, filtered: a.filtered, from: a.layer === "bottom" ? "bottom" : "mixed" });
    if (from.type === "burette") portion.tempC = w.ambientC;
    const before = addPortionSnapshot(snapshotState(to), portion, ds);
    pourIn(to, portion, ds);
    Object.assign(to.suspended, portion.suspended);
    for (const x of from.added) if (!to.added.some((y) => y.chemicalId === x.chemicalId && y.fromId === from.id)) to.added.push({ ...x, fromId: from.id, ml: 0, mol: 0, t: w.time });
    const src = to.added.filter((x) => x.fromId === from.id);
    for (const x of src) x.ml += take / src.length;
    refresh(to, ds);
    equilibrate(from, ds, { heat: false });
    if (from.type === "burette") { w.events.titrantMl = (w.events.titrantMl || 0) + take; from.delivered = (from.delivered || 0) + take; bump(w, "dispense"); }
    else bump(w, a.filtered ? "filter" : "transfer");
    if (a.filtered) from.filtered = true;
    const chem = (v) => { const ids = [...new Set(v.added.filter((x) => x.fromId !== from.id || v === from).map((x) => x.chemicalId))].map((id) => ds.chemicalById[id]).filter((c) => c && c.id !== "water" && c.category !== "indicator"); return ids.length === 1 ? ids[0] : null; };
    w.lastReport = report(w, to, wasEmpty ? snapshotState(to) : before, ds, { title: `${take.toFixed(2)} mL ${a.filtered ? "filtered" : "poured"} from ${from.label} to ${to.label}`, chemicals: [chem(to), chem(from)], quiet: wasEmpty ? `${take.toFixed(1)} mL transferred.` : null });
    return { movedMl: take };
  },

  setStation(w, a) {
    const s = STATIONS[a.station] || fail("Unknown station.");
    const st = w.stations[a.station];
    if (a.setC != null) {
      const t = Number(a.setC);
      if (!s.max || !(t >= s.min && t <= s.max)) fail(`${s.name}: choose ${s.min}–${s.max} °C.`);
      const v = w.vessels[st.vesselId];
      if (v && s.flame && t > VESSELS[v.type].maxHeatC) fail(`${v.label} is rated to ${VESSELS[v.type].maxHeatC} °C. Use a porcelain crucible for stronger heating.`, "blocked");
      st.setC = t;
    }
    if (a.on != null) {
      if (!s.max) fail("This station has no heater.");
      const v = w.vessels[st.vesselId];
      if (a.on && s.flame && v && Object.keys(v.mol).some((k) => ["EtOH", "Me2CO", "EtOAc", "PhH", "PhMe", "C6H10"].includes(k))) fail("Never heat a flammable organic liquid over an open flame. Use the hot plate, heating mantle or water bath.", "blocked");
      if (a.on && s.flame && v && st.setC > VESSELS[v.type].maxHeatC) fail(`${v.label} is rated to ${VESSELS[v.type].maxHeatC} °C. Use a porcelain crucible.`, "blocked");
      st.on = Boolean(a.on);
      if (st.on) bump(w, `heat:${a.station}`);
    }
    if (a.rpm != null) {
      if (!s.stir) fail("This station has no stirrer.");
      const rpm = Number(a.rpm);
      if (!(rpm >= 0 && rpm <= 1200)) fail("Stirring speed must be 0–1200 rpm.");
      st.rpm = rpm;
      if (rpm > 0) bump(w, "stirrer");
    }
    if (a.flameMode != null && s.flame) {
      st.flameMode = a.flameMode === "luminous" ? "luminous" : "non-luminous";
      bump(w, `flame:${st.flameMode}`);
    }
  },
  addStirBar(w, a) { const v = vesselOf(w, a.vesselId); if (["burette", "testTube", "watchGlass", "crucible"].includes(v.type)) fail(`A stir bar does not fit in ${v.label}.`); v.stirBar = true; },
  fitCondenser(w, a) { const v = vesselOf(w, a.vesselId); if (v.type !== "roundFlask") fail("The reflux condenser fits the round-bottom flask."); v.reflux = a.on !== false; if (v.reflux) bump(w, "reflux"); },
  handStir(w, a) { const v = vesselOf(w, a.vesselId); v.handStir = 6; bump(w, "handStir"); },
  ignite(w, a) {
    const v = vesselOf(w, a.vesselId);
    const vol = volumes(v).totalMl;
    const fuel = ((v.mol.EtOH || 0) * 46.07) / 0.789;
    if (!(["crucible", "watchGlass"].includes(v.type))) fail("Only ignite small samples in a crucible or on a watch glass.", "blocked");
    if (vol > 5) fail("Use 5 mL or less for a combustion test.", "blocked");
    if (!(v.rs.Mg > 0) && !(fuel > 0.4 * vol && vol > 0)) fail("Nothing here will sustain combustion. Supported fuels: magnesium ribbon and ethanol.", "unsupported");
    if (Object.keys(v.mol).some((k) => k !== "EtOH")) fail("Combustion of this mixture is outside the validated model.", "unsupported");
    v.ignited = true; bump(w, "ignite");
  },
  setPressure(w, a) { const p = Number(a.kPa); if (!(p >= LIMITS.pressure[0] && p <= LIMITS.pressure[1])) fail(`Pressure must be ${LIMITS.pressure[0]}–${LIMITS.pressure[1]} kPa.`); w.pressureKPa = p; },

  calibratePh(w, a, ds) {
    const v = vesselOf(w, a.vesselId);
    const buffer = v.added.find((x) => ds.chemicalById[x.chemicalId]?.category === "buffer") || fail("Dip the electrode in a standard buffer to calibrate.");
    if (new Set(v.added.map((x) => x.chemicalId)).size > 1) fail("The buffer has been contaminated or diluted. Use a fresh portion.");
    const m = w.meters.ph;
    const nominal = Number(ds.chemicalById[buffer.chemicalId].ph);
    m.points = [...m.points.filter((p) => p.nominal !== nominal), { nominal, raw: m.rawOffset != null ? m.rawOffset + m.rawSlope * v.eq.pH : m.offset + m.slope * v.eq.pH }];
    if (m.rawOffset == null) { m.rawOffset = m.offset; m.rawSlope = m.slope; }
    const [p1, p2] = m.points.slice(-2);
    if (m.points.length === 1) { m.offset = m.rawOffset + (nominal - p1.raw); m.slope = m.rawSlope; }
    else {
      // reading = nominal1 + (raw - raw1) * (nominal2 - nominal1)/(raw2 - raw1)
      const k = (p2.nominal - p1.nominal) / (p2.raw - p1.raw);
      m.slope = m.rawSlope * k; m.offset = p1.nominal + (m.rawOffset - p1.raw) * k; m.calibrated = true;
    }
    bump(w, `calibrate:${nominal}`); bump(w, "calibrate");
  },
  measure(w, a, ds) {
    const r = measure(w, a, ds);
    if (r.error) fail(r.error, "unsupported");
    const reading = { t: w.time, ...r, note: a.note ? String(a.note).slice(0, 120) : undefined };
    w.readings.push(reading);
    if (w.readings.length > 600) w.readings.shift();
    bump(w, `measure:${a.instrument}`);
    return { reading };
  },
  /** Full visible spectrum; stores the wavelength of maximum absorbance. */
  scan(w, a, ds) {
    const v = vesselOf(w, a.vesselId);
    const r = scanVessel(w, v.id, ds);
    if (r.error) fail(r.error, "unsupported");
    w.readings.push({ t: w.time, instrument: "scan", vesselId: v.id, label: v.label, value: r.lambdaMax, unit: "nm", text: `λmax ${r.lambdaMax} nm, A = ${r.Amax.toFixed(3)}`, meta: { absorbance: Number(r.Amax.toFixed(3)) } });
    if (w.readings.length > 600) w.readings.shift();
    bump(w, "scan");
    return { spectrum: r.rows };
  },
  /** Records study of an element or molecular model, so theory experiments have real progress. */
  inspect(w, a) {
    const ok = a.kind === "element" ? Object.hasOwn(ELEMENT_BY_SYMBOL, a.id) : a.kind === "molecule" ? Object.hasOwn(MOLECULE_MODELS, a.id) : false;
    if (!ok) fail("Unknown element or molecule.");
    if (!w.events[`${a.kind}:${a.id}`]) bump(w, a.kind);
    bump(w, `${a.kind}:${a.id}`);
  },
  flameTest(w, a, ds) {
    const c = ds.chemicalById[a.chemicalId] || fail("Choose a salt for the loop.");
    const ions = Object.keys(c.comp || {}).filter((k) => FLAME[k]);
    const ion = ions.find((k) => k !== "Na") || ions[0];
    w.flame = ion ? { ...FLAME[ion], chemicalId: c.id, name: c.name, ion, t: w.time } : { chemicalId: c.id, name: c.name, ion: null, color: null, colorName: null, t: w.time };
    if (ion) w.flame.colorName = FLAME[ion].name;
    bump(w, "flameTest"); bump(w, `flame:${c.id}`);
    w.readings.push({ t: w.time, instrument: "flame", label: c.name, value: null, text: ion ? `${FLAME[ion].name} (${ds.COMPONENTS[ion].label}, ${FLAME[ion].lines.join(", ")} nm)` : "No characteristic flame colour", chemicalId: c.id });
  },
  meltingPoint(w, a, ds) {
    const c = ds.chemicalById[a.chemicalId] || fail("Choose a solid sample.");
    if (c.mp == null || c.mp < 40 || !c.forms.solid) fail("This substance is not a suitable melting-point sample.");
    if (c.mp > 360) fail("The apparatus reaches 360 °C; this solid melts higher.");
    const x = Math.min(0.2, Math.max(0, Number(a.impurity) || 0));
    const r = meltingRange(c.mp, x);
    w.melting = { chemicalId: c.id, name: c.name, impurity: x, ...r, t: w.time };
    bump(w, "meltingPoint"); bump(w, `mp:${c.id}:${x > 0 ? "impure" : "pure"}`);
    w.readings.push({ t: w.time, instrument: "melting", label: x ? `${c.name} + ${(x * 100).toFixed(0)} mol% impurity` : c.name, value: Number(r.clearC.toFixed(1)), unit: "°C", text: `${r.onsetC.toFixed(1)}–${r.clearC.toFixed(1)} °C`, chemicalId: c.id });
  },

  setCell(w, a) {
    const cell = w.cell;
    for (const side of ["left", "right"]) {
      const s = a[side];
      if (!s) continue;
      if (s.electrode != null) { if (!Object.hasOwn(ELECTRODE_IDS, s.electrode)) fail("Unknown electrode."); cell[side].electrode = s.electrode; cell[side].massG = 20; cell.chargeC = 0; }
      if (s.conc != null) { const c = Number(s.conc); if (!(c >= 0.0001 && c <= 2)) fail("Choose an ion concentration from 0.0001 to 2 mol/L."); cell[side].conc = c; }
      if (s.inserted != null) cell[side].inserted = Boolean(s.inserted);
    }
    for (const k of ["saltBridge", "wired"]) if (a[k] != null) cell[k] = Boolean(a[k]);
    if (a.tempC != null) { const t = Number(a.tempC); if (!(t >= 5 && t <= 80)) fail("Cell temperature must be 5–80 °C."); cell.tempC = t; }
    if (a.loadOhm !== undefined) { if (a.loadOhm !== null && !(a.loadOhm >= 1 && a.loadOhm <= 10000)) fail("Load must be 1–10000 Ω."); cell.loadOhm = a.loadOhm; }
    if (cell.left.inserted && cell.right.inserted) w.events.cellAssembled = 1;
    if (cellReady(cell)) { bump(w, "cellReady"); const e = evaluateCell(cell); w.events[`cell:${e.anode}-${e.cathode}`] = 1; }
  },

  /** Lets simulated time pass in whole seconds. */
  advance(w, a, ds) {
    const s = Math.round(Number(a.seconds));
    if (!(s >= 1 && s <= LIMITS.maxAdvance)) fail(`Advance 1–${LIMITS.maxAdvance} s at a time.`);
    if (w.time + s > LIMITS.maxSimSeconds) fail("The session has reached its simulated time limit. Submit or restart the experiment.");
    for (let i = 0; i < s; i++) tick(w, ds);
  },
};
const ELECTRODE_IDS = { Mg: 1, Al: 1, Zn: 1, Fe: 1, Ni: 1, Pb: 1, Cu: 1, Ag: 1 };

/** One simulated second. */
export function tick(w, ds) {
  w.time += 1;
  for (const id in w.stations) stepStation(w.stations[id], id, 1, w.ambientC);
  stepCell(w.cell, 1);
  for (const id of w.order) {
    const v = w.vessels[id];
    const st = w.stations[v.station];
    v.stir = v.stirBar && st && STATIONS[v.station].stir ? Math.min(1, st.rpm / 700) : 0;
    if (v.handStir > 0) { v.handStir -= 1; v.stir = Math.max(v.stir, 0.6); }
    v.mixed = Math.min(1, v.mixed + 0.04 + 0.5 * v.stir);
    const active = v.station !== "bench" || Math.abs(v.tempC - w.ambientC) > 0.02 || Object.keys(v.und).length || Object.keys(v.rs).length || Object.keys(v.mol).length || v.ignited || v.dirty || v.totals.S2O3 || v.totals.MnO4;
    if (active) stepVessel(w, v, ds);
    stepVisualPhysics(v, ds);
  }
}

function stepVessel(w, v, ds) {
  const vapour = stepTemperature(v, w, ds, 1);
  if (v.station === "distillation" || (v.station === "mantle" && w.stations.receiver.vesselId)) {
    const r = w.vessels[w.stations.receiver.vesselId];
    if (r) condense(vapour, r, ds, w);
  }
  let changed = dissolve(v, ds, 1);
  if (v.dirty) { changed = true; v.dirty = false; }
  if (changed || Math.abs(v.tempC - v.eqTemp) > 0.5) refresh(v, ds);
  if (runKinetics(v, ds, 1)) for (const id in v.rates) if (Math.abs(v.rates[id]) > 1e-9) w.events[`reaction:${id}`] = (w.events[`reaction:${id}`] || 0) + 1;
  // Ammonia leaves hot alkaline solutions.
  const free = v.eq.free.NH3 || 0;
  if (free > 1e-4 && v.tempC > 45) {
    const L = volumes(v).aqMl / 1000;
    const n = Math.min(free * L * 0.5, free * L * 0.0009 * Math.exp((v.tempC - 45) / 18));
    v.totals.NH3 -= n; v.gasPending.NH3 = (v.gasPending.NH3 || 0) + n; v.dirty = true;
  }
  if (v.ignited && !(v.rs.Mg > 1e-7) && !((v.mol.EtOH || 0) > 1e-5 && v.rates && Object.keys(v.rates).length)) v.ignited = false;
}

function condense(vapour, r, ds, w) {
  const p = { solMl: 0, waterMol: 0, totals: {}, mol: {}, und: {}, ind: {}, rs: {}, E: 0, tempC: w.ambientC + 5 };
  for (const id in vapour) {
    if (!(vapour[id] > 0)) continue;
    if (id === "H2O") { p.waterMol += vapour[id]; p.solMl += (vapour[id] * 18.015) / 0.997; }
    else if (id === "HAc") { p.totals.Ac = vapour[id]; p.totals.H = vapour[id]; p.solMl += (vapour[id] * 60.05) / 1.049; }
    else { p.mol[id] = vapour[id]; if (ds.MOLECULES[id].solubility == null) p.solMl += (vapour[id] * ds.MOLECULES[id].M) / ds.MOLECULES[id].density; }
  }
  if (!p.solMl && !Object.keys(p.mol).length) return;
  if (volumes(r).totalMl + p.solMl > r.capacityMl) return;
  pourIn(r, p, ds);
  equilibrate(r, ds, { heat: false });
  bump(w, "distillate");
}

/** Gas release and settling: rates that only affect what is seen, never the chemistry. */
function stepVisualPhysics(v, ds) {
  v.gasRate = {};
  for (const g in v.gasPending) {
    const n = v.gasPending[g] < 1e-7 ? v.gasPending[g] : v.gasPending[g] * 0.3;
    v.gasPending[g] -= n;
    v.gasEvolved[g] = (v.gasEvolved[g] || 0) + n;
    v.gasRate[g] = n;
    if (v.gasPending[g] < 1e-12) delete v.gasPending[g];
  }
  for (const id in v.suspended) {
    const rate = ds.PHASES[id]?.settle ?? REACTION_SOLIDS[id]?.settle ?? 0.02;
    if (v.stir > 0.15) v.suspended[id] = Math.min(1, v.suspended[id] + 0.25 * v.stir);
    else v.suspended[id] = Math.max(0, v.suspended[id] - rate * (0.25 + v.suspended[id]));
  }
}

/** Applies one action. Throws LabError (state unchanged) when the action is not permitted. */
export function applyAction(world, action, ds) {
  const h = Object.hasOwn(HANDLERS, action?.type) ? HANDLERS[action.type] : fail("Unknown action.");
  // Handlers validate before mutating, except that some mutate then derive; clone keeps failures atomic.
  const next = action.type === "advance" ? world : structuredClone(world);
  const result = h(next, action, ds) || {};
  return { world: next, ...result };
}

/** Replays a log. Used by the server to validate a submission. */
export function replay(actions, ds, options) {
  let world = createWorld(options);
  const errors = [];
  if (actions.length > LIMITS.maxActions) throw new LabError(`An attempt can contain ${LIMITS.maxActions} actions.`);
  actions.forEach((a, i) => {
    try { world = applyAction(world, a, ds).world; } catch (e) { if (!(e instanceof LabError)) throw e; errors.push({ index: i, type: a?.type, message: e.message }); }
  });
  return { world, errors };
}

export { contentsMass, heatCapacity, isDry };
