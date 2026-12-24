/** ElectricityEngine — Pure JS SI simulation kernels covering all 30 Electricity experiments. */
import { CONSTANTS_BY_SYMBOL as C } from "../data/constants.js";

const clamp = (v, min, max) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));

export function solveOhmsAndCircuit(params, t) {
  const V = clamp(params.voltage ?? 12, 0.1, 60);
  const R1 = clamp(params.r1 ?? 100, 1, 10000);
  const R2 = clamp(params.r2 ?? 200, 1, 10000);
  const rInt = clamp(params.internalR ?? 0, 0, 50);
  const topo = params.topology || "single";

  let Req = R1;
  if (topo === "series") Req = R1 + R2;
  else if (topo === "parallel") Req = (R1 * R2) / (R1 + R2);
  else if (topo === "combo") {
    const R3 = clamp(params.r3 ?? 150, 1, 10000);
    Req = R1 + (R2 * R3) / (R2 + R3);
  }
  const Rtotal = Req + rInt;
  const I = V / Rtotal;
  const Vterm = V - I * rInt;
  const P = Vterm * I;
  const energyJ = P * t;
  const heatJ = I * I * Req * t;
  const V1 = topo === "series" ? I * R1 : Vterm;
  const V2 = topo === "series" ? I * R2 : Vterm;
  const I1 = topo === "parallel" ? Vterm / R1 : I;
  const I2 = topo === "parallel" ? Vterm / R2 : I;
  return {
    time: t,
    readings: { voltage: Vterm, emf: V, current: I, currentMa: I * 1000, resistance: Req, power: P, energyJ, heatJ, v1: V1, v2: V2, i1: I1, i2: I2, time: t },
    visual: { type: "circuit", voltage: Vterm, current: I, resistance: Req, topology: topo, electronSpeed: clamp(I * 4, 0, 6), phase: t * clamp(I * 3, 0.2, 5), power: P },
  };
}

export function solveBridge(params, t) {
  const V = clamp(params.voltage ?? 6, 1, 24);
  const R1 = clamp(params.r1 ?? 100, 1, 1000);
  const R2 = clamp(params.r2 ?? 200, 1, 1000);
  const R3 = clamp(params.r3 ?? 150, 1, 1000);
  const R4 = clamp(params.r4 ?? 300, 1, 1000);
  const vA = (V * R2) / (R1 + R2);
  const vB = (V * R4) / (R3 + R4);
  const vBridge = vA - vB;
  const iGalvMa = (vBridge / 50) * 1000;
  const balanceRatio = R1 / R2 - R3 / R4;
  const wireBalanceCm = (100 * R1) / (R1 + R2);
  return {
    time: t,
    readings: { vBridge, galvCurrentMa: iGalvMa, rUnknownEst: (R2 * R3) / R1, wireBalanceCm, isBalanced: Math.abs(balanceRatio) < 0.02 ? 1 : 0, voltage: V },
    visual: { type: "bridge", vBridge, galvDeflect: clamp(iGalvMa / 50, -1, 1), balanced: Math.abs(balanceRatio) < 0.02, wirePos: wireBalanceCm / 100, current: Math.abs(V / (R1 + R2)) },
  };
}

export function solveElectrostatics(params, t) {
  const q1 = clamp(params.q1uC ?? 5, -20, 20) * 1e-6;
  const q2 = clamp(params.q2uC ?? -3, -20, 20) * 1e-6;
  const d = clamp(params.distance ?? 0.5, 0.08, 3.0);
  const force = (C.k_e * q1 * q2) / (d * d);
  const eFieldAtMid = (C.k_e * Math.abs(q1)) / ((d / 2) ** 2) + (C.k_e * Math.abs(q2)) / ((d / 2) ** 2);
  const potential = (C.k_e * q1) / (d / 2) + (C.k_e * q2) / (d / 2);
  const potentialDiff = (C.k_e * q1) / 0.1 - (C.k_e * q1) / d;
  return {
    time: t,
    readings: { forceN: Math.abs(force), signedForceN: force, eFieldVm: eFieldAtMid, potentialV: potential, potentialDiffV: potentialDiff, distanceM: d, q1uC: q1 * 1e6, q2uC: q2 * 1e6 },
    visual: { type: "efield", q1: q1 * 1e6, q2: q2 * 1e6, distance: d, force, phase: t },
  };
}

export function solveTransient(params, t) {
  const mode = params.mode || "rc_charge";
  const V = clamp(params.voltage ?? 10, 1, 50);
  const R = clamp(params.resistance ?? 1000, 10, 20000);
  const Cap = clamp(params.capacitanceUf ?? 470, 10, 10000) * 1e-6;
  const L = clamp(params.inductanceMh ?? 100, 1, 2000) * 1e-3;
  const freq = clamp(params.frequency ?? 60, 1, 1000);

  if (mode === "rl") {
    const tau = L / R;
    const Imax = V / R;
    const I = Imax * (1 - Math.exp(-t / tau));
    const vL = V * Math.exp(-t / tau);
    const vR = I * R;
    return {
      time: t,
      readings: { time: t, current: I, currentMa: I * 1000, vResistor: vR, vInductor: vL, tau, energyJ: 0.5 * L * I * I },
      visual: { type: "capacitor", chargeFraction: I / Math.max(Imax, 1e-9), voltage: vL, current: I, phase: t * 2 },
    };
  }
  if (mode === "rlc" || mode === "ac") {
    const w = 2 * Math.PI * freq;
    const xL = w * L;
    const xC = 1 / Math.max(w * Cap, 1e-9);
    const Z = Math.sqrt(R * R + (xL - xC) ** 2);
    const phi = Math.atan2(xL - xC, R);
    const Irms = V / Z;
    const fRes = 1 / (2 * Math.PI * Math.sqrt(L * Cap));
    const vInst = V * Math.SQRT2 * Math.sin(w * Math.min(t, 10) * 0.05);
    const iInst = Irms * Math.SQRT2 * Math.sin(w * Math.min(t, 10) * 0.05 - phi);
    return {
      time: t,
      readings: { impedance: Z, xL, xC, currentRms: Irms, phaseDeg: (phi * 180) / Math.PI, resonantFreqHz: fRes, powerFactor: Math.cos(phi), realPower: V * Irms * Math.cos(phi), vInst, iInst },
      visual: { type: "ac_circuit", voltage: vInst, current: iInst, phase: t * 4, impedance: Z, resonanceRatio: clamp(R / Z, 0.05, 1) },
    };
  }
  const tau = R * Cap;
  const discharging = mode === "rc_discharge";
  const vC = discharging ? V * Math.exp(-t / tau) : V * (1 - Math.exp(-t / tau));
  const I = (discharging ? -vC : V - vC) / R;
  const q = Cap * vC;
  return {
    time: t,
    readings: { time: t, vCapacitor: vC, currentMa: I * 1000, chargeMc: q * 1000, tau, energyMj: 0.5 * Cap * vC * vC * 1000, capacitanceUf: Cap * 1e6 },
    visual: { type: "capacitor", chargeFraction: clamp(vC / V, 0, 1), voltage: vC, current: Math.abs(I), phase: t * clamp(Math.abs(I) * 200, 0, 5) },
  };
}

export function solveResistivity(params, t) {
  const rho = clamp(params.resistivity ?? 1.68e-8, 1e-9, 1e-4);
  const L = clamp(params.length ?? 1.5, 0.1, 10);
  const A = clamp(params.areaMm2 ?? 0.5, 0.05, 10) * 1e-6;
  const V = clamp(params.voltage ?? 5, 0.5, 30);
  const R = (rho * L) / A;
  const I = V / R;
  return {
    time: t,
    readings: { resistance: R, current: I, length: L, areaMm2: A * 1e6, resistivity: rho, power: V * I },
    visual: { type: "circuit", voltage: V, current: I, resistance: R, topology: "single", electronSpeed: clamp(I * 0.2, 0.2, 5), phase: t * 2, power: V * I },
  };
}

export function runElectricitySolver(solverKey, params, t) {
  switch (solverKey) {
    case "charge":
    case "coulomb":
    case "efield":
    case "epotential":
    case "epotential_diff":
    case "efield_lines":
      return solveElectrostatics(params, t);
    case "cap_charge":
    case "capacitance":
    case "rc":
      return solveTransient({ ...params, mode: "rc_charge" }, t);
    case "cap_discharge":
      return solveTransient({ ...params, mode: "rc_discharge" }, t);
    case "rl":
      return solveTransient({ ...params, mode: "rl" }, t);
    case "rlc":
    case "ac":
      return solveTransient({ ...params, mode: "rlc" }, t);
    case "wheatstone":
    case "meter_bridge":
    case "potentiometer":
      return solveBridge(params, t);
    case "resistivity":
      return solveResistivity(params, t);
    case "series":
      return solveOhmsAndCircuit({ ...params, topology: "series" }, t);
    case "parallel":
      return solveOhmsAndCircuit({ ...params, topology: "parallel" }, t);
    case "combo":
    case "kcl":
    case "kvl":
      return solveOhmsAndCircuit({ ...params, topology: "combo" }, t);
    default:
      return solveOhmsAndCircuit(params, t);
  }
}
