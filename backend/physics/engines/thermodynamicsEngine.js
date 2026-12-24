/** ThermodynamicsEngine, HeatTransferEngine & GasLawEngine — Pure JS SI kernels covering all 28 Thermodynamics experiments. */
import { CONSTANTS_BY_SYMBOL as C } from "../data/constants.js";

const clamp = (v, min, max) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));

export function runThermodynamicsSolver(solverKey, params, t) {
  const n = clamp(params.moles ?? 1.0, 0.1, 10);
  const T = clamp(params.temperatureK ?? 320, 100, 1500);
  const V = clamp(params.volumeL ?? 22.4, 2, 100) * 1e-3;
  const gamma = clamp(params.gamma ?? 1.4, 1.1, 1.67);
  const heatAdded = clamp(params.heatPower ?? 120, 0, 2000);
  const m = clamp(params.mass ?? 0.5, 0.05, 10);
  const cSpec = clamp(params.specificHeat ?? 4186, 100, 5000);

  if (["thermal_expansion", "linear_expansion", "area_expansion", "volume_expansion"].includes(solverKey)) {
    const L0 = clamp(params.length ?? 1.0, 0.2, 5.0);
    const alpha = clamp(params.alphaPpm ?? 23, 1, 100) * 1e-6; // Al ~23e-6 /K
    const dT = clamp(params.deltaT ?? 80, 0, 400) * Math.min(1, 0.2 + t * 0.15);
    const dL = alpha * L0 * dT;
    const dA = 2 * alpha * (L0 * L0) * dT;
    const dV = 3 * alpha * (L0 * L0 * L0) * dT;
    return {
      time: t,
      readings: { tempRiseK: dT, deltaLMm: dL * 1000, deltaACm2: dA * 1e4, deltaVCm3: dV * 1e6, alphaPpm: alpha * 1e6 },
      visual: { type: "expansion", fraction: clamp(dL * 80, 0, 0.6), tempK: 293 + dT },
    };
  }

  if (["specific_heat", "calorimetry", "latent_heat"].includes(solverKey)) {
    const Tinit = clamp(params.initialTempK ?? 295, 250, 373);
    const Q = heatAdded * t;
    const dT = Q / (m * cSpec);
    const Lf = 334000; // ice fusion J/kg
    const Tnow = Tinit + dT;
    const meltedKg = solverKey === "latent_heat" ? clamp(Q / Lf, 0, m) : 0;
    return {
      time: t,
      readings: { temperatureK: Tnow, temperatureC: Tnow - 273.15, heatJ: Q, deltaT: dT, specificHeat: cSpec, meltedFractionPct: (meltedKg / m) * 100 },
      visual: { type: "calorimeter", tempK: Tnow, power: heatAdded, boiling: Tnow >= 373.15 },
    };
  }

  if (["heat_transfer", "conduction", "convection", "radiation", "cooling", "thermal_conductivity"].includes(solverKey)) {
    const Thot = clamp(params.hotTempK ?? 370, 300, 1200);
    const Tenv = clamp(params.ambientTempK ?? 295, 200, 350);
    const kCond = clamp(params.kCond ?? 205, 0.05, 430);
    const area = clamp(params.areaCm2 ?? 10, 1, 500) * 1e-4;
    const L = clamp(params.length ?? 0.3, 0.02, 2.0);
    const kCool = clamp(params.coolRate ?? 0.08, 0.01, 0.5);
    const Tcool = Tenv + (Thot - Tenv) * Math.exp(-kCool * t);
    const qDotCond = (kCond * area * (Thot - Tenv)) / L;
    const qDotRad = C.sigma * area * (Math.pow(Thot, 4) - Math.pow(Tenv, 4));
    return {
      time: t,
      readings: { temperatureK: Tcool, temperatureC: Tcool - 273.15, conductionW: qDotCond, radiationW: qDotRad, kCond, deltaT: Tcool - Tenv },
      visual: { type: "heat_bar", tHot: Thot, tCold: Tenv, tNow: Tcool, phase: t },
    };
  }

  if (["carnot", "heat_engine", "refrigerator", "second_law", "entropy"].includes(solverKey)) {
    const Th = clamp(params.hotTempK ?? 600, 320, 1500);
    const Tc = clamp(params.coldTempK ?? 300, 150, Math.min(Th - 10, 600));
    const eta = 1 - Tc / Th;
    const cop = Tc / (Th - Tc);
    const Qh = heatAdded * 5;
    const W = solverKey === "refrigerator" ? Qh / Math.max(cop, 0.1) : eta * Qh;
    const Qc = Qh - W;
    const dS = Qh / Th - Qc / Tc;
    return {
      time: t,
      readings: { efficiencyPct: eta * 100, cop, tHotK: Th, tColdK: Tc, workW: W, qHotW: Qh, qColdW: Qc, entropyChangeJK: dS },
      visual: { type: "carnot", efficiency: eta, tHot: Th, tCold: Tc, phase: t * 2.5 },
    };
  }

  // Gas laws, kinetic theory, PV processes (isothermal, adiabatic, isobaric, isochoric), first law
  const vFactor = solverKey === "isochoric" ? 1 : 0.65 + 0.35 * Math.cos(t * 0.7);
  const Vnow = V * vFactor;
  let Pnow = (n * C.R * T) / Vnow;
  let Tnow = T;
  let workJ = 0;

  if (solverKey === "adiabatic") {
    Pnow = ((n * C.R * T) / V) * Math.pow(V / Vnow, gamma);
    Tnow = T * Math.pow(V / Vnow, gamma - 1);
    workJ = ((n * C.R * T) / (gamma - 1)) * (1 - Math.pow(V / Vnow, gamma - 1));
  } else if (solverKey === "isobaric") {
    Pnow = (n * C.R * T) / V;
    Tnow = T * (Vnow / V);
    workJ = Pnow * (Vnow - V);
  } else if (solverKey === "isochoric") {
    Tnow = T + heatAdded * t * 0.04;
    Pnow = (n * C.R * Tnow) / V;
    workJ = 0;
  } else {
    workJ = n * C.R * T * Math.log(Vnow / V);
  }
  const Mmol = 0.028; // N2 kg/mol
  const vRms = Math.sqrt((3 * C.R * Tnow) / Mmol);
  const uInternal = 1.5 * n * C.R * Tnow;
  return {
    time: t,
    readings: { pressureKPa: Pnow / 1000, volumeL: Vnow * 1000, temperatureK: Tnow, workJ, internalEnergyKJ: uInternal / 1000, vRms, moles: n },
    visual: { type: "gas_piston", volumeFraction: clamp(vFactor, 0.25, 1), tempK: Tnow, pressureKPa: Pnow / 1000, speedScale: clamp(vRms / 500, 0.4, 3), phase: t },
  };
}
