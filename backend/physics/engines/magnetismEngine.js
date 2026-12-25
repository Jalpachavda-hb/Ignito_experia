/** MagnetismEngine — Pure JS SI simulation kernels covering all 20 Magnetism experiments. */
import { CONSTANTS_BY_SYMBOL as C } from "../data/constants.js";

const clamp = (v, min, max) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));

export function runMagnetismSolver(solverKey, params, t) {
  const I = clamp(params.current ?? 3.0, 0, 20);
  const N = clamp(params.turns ?? 200, 10, 2000);
  const L = clamp(params.length ?? 0.25, 0.05, 1.5);
  const R = clamp(params.radius ?? 0.08, 0.01, 0.5);
  const dist = clamp(params.distance ?? 0.05, 0.005, 0.5);
  const Bext = clamp(params.bFieldMt ?? 40, 1, 500) * 1e-3;
  const v = clamp(params.speed ?? 1e6, 1e3, 2e7);
  const freq = clamp(params.frequency ?? 5, 0.2, 60);
  const muR = clamp(params.muRelative ?? 1, 1, 1000);

  if (["bar_magnet", "field_lines", "dipole"].includes(solverKey)) {
    const m = clamp(params.dipoleMoment ?? 2.5, 0.2, 20);
    const bAxis = ((C.mu_0 / (4 * Math.PI)) * 2 * m) / Math.pow(dist + 0.05, 3);
    const bEq = ((C.mu_0 / (4 * Math.PI)) * m) / Math.pow(dist + 0.05, 3);
    return {
      time: t,
      readings: { bAxisMt: bAxis * 1000, bEquatorialMt: bEq * 1000, distanceCm: dist * 100, dipoleMoment: m, torqueMax: m * Bext },
      visual: { type: "bar_magnet", dipoleMoment: m, dist, fieldStrength: clamp(bAxis * 1000, 0, 50), phase: t },
    };
  }

  if (solverKey === "wire_field") {
    const B = (C.mu_0 * I) / (2 * Math.PI * dist);
    return {
      time: t,
      readings: { bFieldMt: B * 1000, current: I, distanceCm: dist * 100 },
      visual: { type: "solenoid", current: I, bFieldMt: B * 1000, turns: 1, phase: t * (0.5 + I * 0.2) },
    };
  }

  if (solverKey === "coil_field") {
    const B = (C.mu_0 * N * I * R * R) / (2 * Math.pow(R * R + dist * dist, 1.5));
    return {
      time: t,
      readings: { bFieldMt: B * 1000, current: I, turns: N, radiusCm: R * 100, distanceCm: dist * 100 },
      visual: { type: "solenoid", current: I, bFieldMt: B * 1000, turns: N, phase: t * 2 },
    };
  }

  if (["solenoid", "electromagnet"].includes(solverKey)) {
    const B = C.mu_0 * (solverKey === "electromagnet" ? Math.max(muR, 80) : muR) * (N / L) * I;
    return {
      time: t,
      readings: { bFieldMt: B * 1000, turnsPerMeter: N / L, current: I, muRelative: solverKey === "electromagnet" ? Math.max(muR, 80) : muR, fluxMwb: B * Math.PI * R * R * 1000 },
      visual: { type: "solenoid", current: I, bFieldMt: clamp(B * 1000, 0, 500), turns: N, phase: t * (0.5 + I * 0.3) },
    };
  }

  if (["conductor_force", "lorentz", "charged_particle", "dc_motor"].includes(solverKey)) {
    const q = solverKey === "charged_particle" ? C.e : 1;
    const theta = (clamp(params.angleDeg ?? 90, 0, 180) * Math.PI) / 180;
    const fLorentz = solverKey === "charged_particle" ? q * v * Bext * Math.sin(theta) : Bext * I * L * Math.sin(theta);
    const cycRadius = (C.m_e * v) / Math.max(C.e * Bext, 1e-18);
    const omegaC = (C.e * Bext) / C.m_e;
    const torque = N * I * Math.PI * R * R * Bext * Math.sin(t * 2 * Math.PI * (solverKey === "dc_motor" ? freq * 0.4 : 0) + theta);
    return {
      time: t,
      readings: { forceN: fLorentz, bFieldMt: Bext * 1000, cyclotronRadiusMm: cycRadius * 1000, cyclotronFreqMhz: omegaC / (2 * Math.PI * 1e6), torqueNm: torque, speed: v },
      visual: { type: solverKey === "dc_motor" ? "motor" : "lorentz", bFieldMt: Bext * 1000, phase: t * 2 * Math.PI * (solverKey === "dc_motor" ? freq * 0.3 : 0.6), radius: clamp(cycRadius * 40, 0.25, 1.5), force: fLorentz },
    };
  }

  if (solverKey === "transformer") {
    const Np = clamp(params.nPrimary ?? 200, 20, 2000);
    const Ns = clamp(params.nSecondary ?? 600, 20, 2000);
    const Vp = clamp(params.voltage ?? 12, 1, 240);
    const Vs = (Vp * Ns) / Np;
    const eff = 0.96;
    const Is = (Vp * I * eff) / Math.max(Vs, 1e-6);
    const vInst = Vp * Math.sin(2 * Math.PI * freq * t * 0.2);
    return {
      time: t,
      readings: { vPrimary: Vp, vSecondary: Vs, ratio: Ns / Np, iSecondary: Is, efficiencyPct: eff * 100, vInstant: vInst },
      visual: { type: "transformer", ratio: Ns / Np, vPrimary: Vp, vSecondary: Vs, phase: t * freq * 0.5 },
    };
  }

  // Faraday, Lenz, flux, induction, eddy currents, self/mutual induction, AC generator
  const area = Math.PI * R * R;
  const omega = 2 * Math.PI * freq * 0.25;
  const flux = N * Bext * area * Math.cos(omega * t);
  const emf = N * Bext * area * omega * Math.sin(omega * t);
  const selfL = (C.mu_0 * N * N * area) / L;
  const mutualM = 0.8 * selfL;
  return {
    time: t,
    readings: { fluxMwb: flux * 1000, inducedEmfV: emf, peakEmfV: N * Bext * area * omega, selfInductanceMh: selfL * 1000, mutualInductanceMh: mutualM * 1000, bFieldMt: Bext * 1000 },
    visual: { type: "induction", angleRad: omega * t, emf, flux, bFieldMt: Bext * 1000, current: emf / 5, phase: omega * t },
  };
}
