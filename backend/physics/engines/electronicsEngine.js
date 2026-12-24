/** ElectronicsEngine — Pure JS SI kernels covering all 25 Electronics experiments. */
const clamp = (v, min, max) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));

const LOGIC_FNS = {
  and_gate: (a, b) => (a && b ? 1 : 0),
  or_gate: (a, b) => (a || b ? 1 : 0),
  not_gate: (a) => (a ? 0 : 1),
  nand_gate: (a, b) => (a && b ? 0 : 1),
  nor_gate: (a, b) => (a || b ? 0 : 1),
  xor_gate: (a, b) => (a ^ b ? 1 : 0),
  xnor_gate: (a, b) => (a ^ b ? 0 : 1),
  logic_gates: (a, b) => (a && b ? 1 : 0),
  digital_circuit: (a, b, c) => ((a && b) ^ c ? 1 : 0),
};

export function runElectronicsSolver(solverKey, params, t) {
  if (solverKey in LOGIC_FNS) {
    const a = params.inputA ? 1 : 0;
    const b = params.inputB ? 1 : 0;
    const c = params.inputC ? 1 : 0;
    const y = LOGIC_FNS[solverKey](a, b, c);
    return {
      time: t,
      readings: { inputA: a, inputB: b, outputY: y, vOut: y ? 5.0 : 0.1 },
      visual: { type: "logic_gate", gate: solverKey, inputA: a, inputB: b, outputY: y, phase: t },
    };
  }

  if (["pn_diode", "zener_diode"].includes(solverKey)) {
    const V = clamp(params.voltage ?? 0.65, -10, 5);
    const Is = 1e-12;
    const nVt = 1.7 * 0.02585;
    let iMa = 0;
    if (V >= -5) {
      iMa = Is * (Math.exp(Math.min(V / nVt, 30)) - 1) * 1000;
    } else if (solverKey === "zener_diode") {
      iMa = -((Math.abs(V) - 5.1) * 80);
    }
    iMa = clamp(iMa, -200, 200);
    return {
      time: t,
      readings: { voltageV: V, currentMa: iMa, conducting: Math.abs(iMa) > 0.1 ? 1 : 0 },
      visual: { type: "circuit", voltage: Math.abs(V), current: Math.abs(iMa) / 1000, electronSpeed: clamp(Math.abs(iMa) / 25, 0, 5), phase: t * 2, ledOn: iMa > 0.5 },
    };
  }

  if (["half_wave", "full_wave", "bridge_rectifier", "clipper", "clamper"].includes(solverKey)) {
    const Vpk = clamp(params.vPeak ?? 12, 1, 50);
    const f = clamp(params.frequency ?? 50, 1, 500);
    const w = 2 * Math.PI * f * 0.02;
    const vIn = Vpk * Math.sin(w * t);
    const vDrop = 0.7;
    let vOut = vIn;
    let vDc = 0;
    if (solverKey === "half_wave") { vOut = Math.max(0, vIn - vDrop); vDc = (Vpk - vDrop) / Math.PI; }
    else if (solverKey === "full_wave" || solverKey === "bridge_rectifier") {
      const drop = solverKey === "bridge_rectifier" ? 1.4 : 0.7;
      vOut = Math.max(0, Math.abs(vIn) - drop);
      vDc = (2 * (Vpk - drop)) / Math.PI;
    } else if (solverKey === "clipper") {
      vOut = clamp(vIn, -Vpk, clamp(params.clipLevel ?? 5, 1, Vpk));
      vDc = vOut * 0.4;
    } else {
      vOut = vIn + Vpk * 0.85;
      vDc = Vpk * 0.85;
    }
    return {
      time: t,
      readings: { vIn, vOut, vDc, vPeak: Vpk, frequency: f },
      visual: { type: "oscilloscope", vIn, vOut, vPeak: Vpk, mode: solverKey, phase: w * t },
    };
  }

  if (["transistor_char", "ce_amp", "cb_amp", "cc_amp"].includes(solverKey)) {
    const ibUa = clamp(params.baseCurrentUa ?? 40, 0, 200);
    const beta = clamp(params.beta ?? 120, 20, 300);
    const vcc = clamp(params.vcc ?? 12, 3, 24);
    const rc = clamp(params.rLoad ?? 1000, 100, 10000);
    const icMa = Math.min((beta * ibUa) / 1000, (vcc / rc) * 1000);
    const vce = Math.max(0.2, vcc - (icMa / 1000) * rc);
    const gain = solverKey === "cb_amp" ? rc / 26 : solverKey === "cc_amp" ? 0.98 : (beta * rc) / 2000;
    return {
      time: t,
      readings: { baseCurrentUa: ibUa, collectorCurrentMa: icMa, vceV: vce, gain, beta },
      visual: { type: "circuit", voltage: vcc, current: icMa / 1000, electronSpeed: clamp(icMa / 8, 0, 5), phase: t * 2, ledOn: icMa > 0.5 },
    };
  }

  if (["op_amp", "inverting_amp", "non_inverting_amp"].includes(solverKey)) {
    const vIn = clamp(params.vIn ?? 0.5, -10, 10);
    const rIn = clamp(params.rIn ?? 1000, 100, 100000);
    const rF = clamp(params.rFeedback ?? 10000, 100, 200000);
    const gain = solverKey === "inverting_amp" ? -rF / rIn : 1 + rF / rIn;
    const vOut = clamp(vIn * gain, -13.5, 13.5);
    return {
      time: t,
      readings: { vIn, vOut, gain, rIn, rFeedback: rF, saturated: Math.abs(vIn * gain) >= 13.5 ? 1 : 0 },
      visual: { type: "oscilloscope", vIn, vOut, vPeak: 14, mode: solverKey, phase: t * 3 },
    };
  }

  // Oscillator / multivibrator
  const R = clamp(params.resistance ?? 10000, 100, 100000);
  const Cap = clamp(params.capacitanceUf ?? 10, 0.1, 1000) * 1e-6;
  const f = 1 / (2 * Math.PI * R * Cap);
  const vOut = solverKey === "multivibrator" ? (Math.sin(t * 6) >= 0 ? 5 : 0) : 5 * Math.sin(t * 6);
  return {
    time: t,
    readings: { frequencyHz: f, vOut, periodMs: (1 / Math.max(f, 0.01)) * 1000, resistance: R, capacitanceUf: Cap * 1e6 },
    visual: { type: "oscilloscope", vIn: Math.sin(t * 6) * 2, vOut, vPeak: 5, mode: solverKey, phase: t * 6 },
  };
}
