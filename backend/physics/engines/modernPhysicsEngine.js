/** ModernPhysicsEngine, PhotoelectricEngine, RadioactiveDecayEngine & SemiconductorEngine — 20 Modern Physics experiments. */
import { CONSTANTS_BY_SYMBOL as C } from "../data/constants.js";

const clamp = (v, min, max) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));

export function runModernPhysicsSolver(solverKey, params, t) {
  const wlNm = clamp(params.wavelengthNm ?? 420, 120, 800);
  const freqHz = C.c / (wlNm * 1e-9);
  const photonEv = (C.h * freqHz) / C.e;
  const workFnEv = clamp(params.workFunctionEv ?? 2.3, 1.0, 6.0);

  if (["photoelectric", "planck"].includes(solverKey)) {
    const intensity = clamp(params.intensity ?? 60, 0, 100);
    const biasV = clamp(params.biasVoltage ?? 0, -5, 5);
    const kMaxEv = Math.max(0, photonEv - workFnEv);
    const vStop = kMaxEv;
    const emits = photonEv >= workFnEv;
    const satCurrentUa = emits ? intensity * 0.45 : 0;
    const currentUa = !emits ? 0 : biasV <= -vStop ? 0 : biasV >= 0 ? satCurrentUa : satCurrentUa * ((biasV + vStop) / Math.max(vStop, 0.05));
    const thresholdNm = (C.h * C.c) / (workFnEv * C.e) * 1e9;
    return {
      time: t,
      readings: { photonEnergyEv: photonEv, workFunctionEv: workFnEv, maxKeEv: kMaxEv, stoppingPotentialV: vStop, photocurrentUa: currentUa, thresholdNm, frequencyTHz: freqHz / 1e12 },
      visual: { type: "photoelectric", emits, wavelengthNm: wlNm, electronSpeed: clamp(Math.sqrt(kMaxEv) * 1.2, 0, 4), rate: clamp(currentUa / 45, 0, 1), phase: t },
    };
  }

  if (["bohr", "atomic_levels", "hydrogen_spectrum"].includes(solverKey)) {
    const nUpper = Math.round(clamp(params.nUpper ?? 3, 2, 7));
    const nLower = Math.round(clamp(params.nLower ?? 2, 1, nUpper - 1));
    const eUpper = -13.6 / (nUpper * nUpper);
    const eLower = -13.6 / (nLower * nLower);
    const dE = eUpper - eLower;
    const wlOutNm = (C.h * C.c) / (dE * C.e) * 1e9;
    const rUpper = nUpper * nUpper * C.a_0 * 1e10; // Angstroms
    return {
      time: t,
      readings: { nUpper, nLower, energyUpperEv: eUpper, energyLowerEv: eLower, photonEv: dE, wavelengthNm: wlOutNm, orbitRadiusAngstrom: rUpper },
      visual: { type: "bohr", nUpper, nLower, wavelengthNm: wlOutNm, phase: t * 2 },
    };
  }

  if (["de_broglie", "wave_particle", "electron_diffraction"].includes(solverKey)) {
    const accV = clamp(params.acceleratingV ?? 3500, 10, 50000);
    const p = Math.sqrt(2 * C.m_e * C.e * accV);
    const lambdaPm = (C.h / p) * 1e12;
    const v = p / C.m_e;
    const ringRadiusMm = (2 * 0.135 * (lambdaPm * 1e-12)) / (0.213e-9) * 1000;
    return {
      time: t,
      readings: { acceleratingV: accV, deBrogliePm: lambdaPm, electronSpeedMmS: v / 1e6, momentumKgMs: p, ringRadiusMm },
      visual: { type: "diffraction_ring", ringRadius: clamp(ringRadiusMm / 3, 0.25, 1.4), accV, phase: t * 2 },
    };
  }

  if (solverKey === "compton") {
    const angleDeg = clamp(params.scatterAngleDeg ?? 90, 0, 180);
    const lambdaC = (C.h / (C.m_e * C.c)) * 1e12; // 2.426 pm
    const dLambdaPm = lambdaC * (1 - Math.cos((angleDeg * Math.PI) / 180));
    const wlInPm = clamp(params.xrayPm ?? 71, 10, 200);
    return {
      time: t,
      readings: { angleDeg, lambdaShiftPm: dLambdaPm, initialPm: wlInPm, scatteredPm: wlInPm + dLambdaPm },
      visual: { type: "ray_refract", thetaI: 0.4, thetaR: (angleDeg * Math.PI) / 180, tir: false, rayColor: "#6366F1" },
    };
  }

  if (solverKey === "blackbody") {
    const T = clamp(params.temperatureK ?? 5500, 1500, 10000);
    const peakNm = (C.b_wien / T) * 1e9;
    const totalPowerMwM2 = (C.sigma * Math.pow(T, 4)) / 1e6;
    const wlM = wlNm * 1e-9;
    const denom = Math.exp((C.h * C.c) / (wlM * C.k_B * T)) - 1;
    const spectral = denom > 0 ? (2 * C.h * C.c * C.c) / (Math.pow(wlM, 5) * denom) / 1e12 : 0;
    return {
      time: t,
      readings: { temperatureK: T, peakWavelengthNm: peakNm, totalRadianceMwM2: totalPowerMwM2, spectralRadiance: spectral },
      visual: { type: "heat_bar", tHot: T, tCold: 1500, tNow: T, phase: t },
    };
  }

  if (["radioactive_decay", "half_life"].includes(solverKey)) {
    const N0 = clamp(params.initialNuclei ?? 1000, 50, 10000);
    const halfLife = clamp(params.halfLife ?? 10, 1, 100);
    const lambda = Math.LN2 / halfLife;
    const N = N0 * Math.exp(-lambda * t);
    const activity = lambda * N;
    return {
      time: t,
      readings: { remainingNuclei: Math.round(N), decayedNuclei: Math.round(N0 - N), activityBq: activity, halfLifeS: halfLife, decayConstant: lambda },
      visual: { type: "decay", fraction: N / N0, initialNuclei: N0, remaining: Math.round(N), phase: t },
    };
  }

  if (["fission", "fusion", "mass_energy"].includes(solverKey)) {
    const massDefectU = clamp(params.massDefectU ?? (solverKey === "fission" ? 0.215 : 0.029), 0.001, 2.0);
    const energyMev = massDefectU * 931.494;
    const energyJ = massDefectU * C.u * C.c * C.c;
    return {
      time: t,
      readings: { massDefectU, energyMev, energyPj: energyJ * 1e12 },
      visual: { type: "bohr", nUpper: 4, nLower: 1, wavelengthNm: 450, phase: t * 3 },
    };
  }

  if (solverKey === "xray_diffraction") {
    const dPm = clamp(params.latticeSpacingPm ?? 282, 50, 600);
    const lambdaPm = clamp(params.xrayPm ?? 154, 20, 400);
    const n = Math.round(clamp(params.order ?? 1, 1, 4));
    const sinT = (n * lambdaPm) / (2 * dPm);
    const braggDeg = sinT <= 1 ? (Math.asin(sinT) * 180) / Math.PI : 90;
    return {
      time: t,
      readings: { braggAngleDeg: braggDeg, order: n, latticePm: dPm, xrayPm: lambdaPm, validOrder: sinT <= 1 ? 1 : 0 },
      visual: { type: "ray_reflect", thetaI: (braggDeg * Math.PI) / 180, rayColor: "#4F46E5" },
    };
  }

  if (solverKey === "quantum_tunneling") {
    const E = clamp(params.particleEv ?? 4.0, 0.5, 12);
    const V0 = clamp(params.barrierEv ?? 6.0, 1, 15);
    const Lnm = clamp(params.barrierWidthNm ?? 0.3, 0.05, 1.5);
    let Tprob = 1;
    if (E < V0) {
      const kappa = Math.sqrt(2 * C.m_e * (V0 - E) * C.e) / C.hbar;
      const arg = kappa * (Lnm * 1e-9);
      const sinhVal = Math.sinh(Math.min(arg, 20));
      Tprob = 1 / (1 + ((V0 * V0) / (4 * E * (V0 - E))) * sinhVal * sinhVal);
    }
    return {
      time: t,
      readings: { transmissionPct: Tprob * 100, reflectionPct: (1 - Tprob) * 100, particleEv: E, barrierEv: V0, widthNm: Lnm },
      visual: { type: "wave", longitudinal: false, amplitude: 0.4 + 0.3 * Tprob, wavelengthM: 1.0, phase: t * 4 },
    };
  }

  if (solverKey === "semiconductor_bands") {
    const Eg = clamp(params.bandGapEv ?? 1.12, 0.2, 4.0);
    const T = clamp(params.temperatureK ?? 300, 100, 600);
    const boltz = Math.exp(-Eg / (2 * (C.k_B / C.e) * T));
    return {
      time: t,
      readings: { bandGapEv: Eg, temperatureK: T, thermalFactor: boltz, carrierRel: boltz * 1e10 },
      visual: { type: "photoelectric", emits: Eg < 3.0, wavelengthNm: 520, electronSpeed: clamp(T / 200, 0.4, 3), rate: clamp(boltz * 1e8, 0.05, 1), phase: t },
    };
  }

  // CRT / Electron beam deflection / Michelson interferometer
  const vPlate = clamp(params.deflectV ?? 120, -400, 400);
  const vAcc = clamp(params.acceleratingV ?? 2000, 200, 10000);
  const yDeflectMm = ((vPlate * 0.05 * 0.12) / (2 * 0.02 * vAcc)) * 1000;
  const shiftNm = clamp(params.mirrorShiftUm ?? 2.5, 0, 20) * 1000;
  const fringes = (2 * shiftNm) / wlNm;
  return {
    time: t,
    readings: { deflectMm: yDeflectMm, deflectV: vPlate, acceleratingV: vAcc, fringeShift: fringes, wavelengthNm: wlNm },
    visual: { type: "crt", deflect: clamp(yDeflectMm / 30, -1, 1), accV: vAcc, phase: t * 4 },
  };
}
