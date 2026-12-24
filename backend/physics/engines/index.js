/** Central Physics Engine Dispatcher & Instrument Measurement Engine. */
import { runMechanicsSolver } from "./mechanicsEngine.js";
import { runElectricitySolver } from "./electricityEngine.js";
import { runMagnetismSolver } from "./magnetismEngine.js";
import { runOpticsSolver } from "./opticsEngine.js";
import { runWavesSolver } from "./wavesEngine.js";
import { runThermodynamicsSolver } from "./thermodynamicsEngine.js";
import { runModernPhysicsSolver } from "./modernPhysicsEngine.js";
import { runElectronicsSolver } from "./electronicsEngine.js";

const ENGINE_MAP = {
  mechanics: runMechanicsSolver,
  electricity: runElectricitySolver,
  magnetism: runMagnetismSolver,
  optics: runOpticsSolver,
  waves: runWavesSolver,
  thermodynamics: runThermodynamicsSolver,
  modern: runModernPhysicsSolver,
  electronics: runElectronicsSolver,
};

export function runPhysicsSimulation(engineKey, solverKey, params = {}, t = 0) {
  // Laboratory experiments run entirely in the browser (backend/science); the server has no solver state for them.
  if (solverKey === "science-sim") return { readings: {}, visual: { type: "science-sim" } };
  const fn = ENGINE_MAP[engineKey];
  if (!fn) throw new Error(`Unknown physics engine: ${engineKey}`);
  const safeT = Math.max(0, Number.isFinite(Number(t)) ? Number(t) : 0);
  return fn(solverKey, params || {}, safeT);
}

/** Generate time-series / sweep data points for live graphs and backend validation. */
export function sampleSimulationSeries(engineKey, solverKey, params = {}, { duration = 5, steps = 40 } = {}) {
  const points = [];
  const dt = duration / Math.max(1, steps - 1);
  for (let i = 0; i < steps; i++) {
    const t = i * dt;
    const state = runPhysicsSimulation(engineKey, solverKey, params, t);
    points.push({ t: Number(t.toFixed(4)), ...state.readings });
  }
  return points;
}

/** Apply instrument precision, calibration offset, and uncertainty clamping. */
export function formatInstrumentReading(value, instrument) {
  if (!Number.isFinite(value)) return { value: 0, formatted: "0", inRange: false, unit: instrument?.unit || "" };
  const offset = Number(instrument?.calibrationOffset || 0);
  const adjusted = value + offset;
  const min = instrument?.minRange ?? -Infinity;
  const max = instrument?.maxRange ?? Infinity;
  const inRange = adjusted >= min && adjusted <= max;
  const clamped = Math.max(min, Math.min(max, adjusted));
  const res = Number(instrument?.resolution || 0);
  const quantized = res > 0 ? Math.round(clamped / res) * res : clamped;
  const digits = Number.isInteger(instrument?.precisionDigits) ? instrument.precisionDigits : 2;
  return {
    value: quantized,
    formatted: quantized.toFixed(digits),
    inRange,
    unit: instrument?.unit || "",
    uncertainty: Number(instrument?.uncertainty || 0),
  };
}
