/** Small constructors that keep the experiment definitions readable. They return plain JSON. */
export const vessel = (vesselType, label, station) => ({ type: "addVessel", vesselType, label, ...(station ? { station } : {}) });
/** add("Beaker", "hcl", 25, "mL", 0.1) or add("Beaker", "zn", 1, "g") */
export const add = (label, chemicalId, amount, unit = "mL", concentration, form) => ({ type: "addChemical", vesselId: `@${label}`, chemicalId, amount, unit, ...(concentration != null ? { concentration } : {}), ...(form ? { form } : {}) });
export const pour = (from, to, ml, extra = {}) => ({ type: "transfer", fromId: `@${from}`, toId: `@${to}`, ml, ...extra });
export const read = (instrument, label, extra = {}) => ({ type: "measure", instrument, ...(label ? { vesselId: `@${label}` } : {}), ...extra });
export const scan = (label) => ({ type: "scan", vesselId: `@${label}` });
export const put = (label, station) => ({ type: "moveVessel", vesselId: `@${label}`, station });
export const set = (station, values) => ({ type: "setStation", station, ...values });
export const bar = (label) => ({ type: "addStirBar", vesselId: `@${label}` });
export const rod = (label) => ({ type: "handStir", vesselId: `@${label}` });
export const wait = (...seconds) => seconds.map((s) => ({ type: "advance", seconds: s }));
export const see = (kind, id) => ({ type: "inspect", kind, id });
export const flame = (chemicalId) => ({ type: "flameTest", chemicalId });
export const melt = (chemicalId, impurity = 0) => ({ type: "meltingPoint", chemicalId, impurity });
export const calibrate = (label) => ({ type: "calibratePh", vesselId: `@${label}` });
export const cell = (values) => ({ type: "setCell", ...values });
export const step = (text, actions = [], check) => ({ text, do: actions.flat(), ...(check ? { check } : {}) });
/** Runs titrant in portions and takes a reading after each. */
export const titrate = (from, to, portions, instrument = "ph") => portions.flatMap((ml) => [pour(from, to, ml), read(instrument, to)]);
export const times = (n, value) => Array(n).fill(value);
export const q = (text, options, answer, why) => ({ q: text, options, answer, why });
export const calc = (id, prompt, unit, expected, tolerancePct = 3, hint) => ({ id, prompt, unit, expected, tolerancePct, ...(hint ? { hint } : {}) });
export const goggles = step("Put on goggles, gloves and a lab coat.", [{ type: "putOnSafety" }]);
/** Fills in the defaults of an experiment. */
export const experiment = (number, id, category, title, data) => ({
  id, number, category, title, level: "Undergraduate", minutes: 30, workspace: "bench", accuracy: "calculated", unknowns: [], setup: [], refs: ["CRC"], ...data,
  steps: [goggles, ...data.steps],
});
