/** WaveEngine & SoundEngine — Pure JS SI simulation kernels covering all 20 Waves & Sound experiments. */
import { CONSTANTS_BY_SYMBOL as C } from "../data/constants.js";

const clamp = (v, min, max) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));

export function runWavesSolver(solverKey, params, t) {
  const f = clamp(params.frequency ?? 256, 0.5, 4000);
  const f2 = clamp(params.frequency2 ?? 262, 0.5, 4000);
  const A = clamp(params.amplitude ?? 0.5, 0.05, 2.0);
  const L = clamp(params.length ?? 1.2, 0.2, 4.0);
  const tension = clamp(params.tension ?? 80, 5, 500);
  const mu = clamp(params.linearDensity ?? 0.002, 0.0002, 0.05);
  const tempC = clamp(params.temperatureC ?? 20, -20, 60);
  const vSound = 331.3 + 0.606 * tempC;

  if (["vibrating_string", "standing_wave", "harmonics", "resonance"].includes(solverKey)) {
    const n = Math.round(clamp(params.harmonic ?? 2, 1, 8));
    const vString = Math.sqrt(tension / mu);
    const f1 = vString / (2 * L);
    const fn = n * f1;
    const wl = (2 * L) / n;
    return {
      time: t,
      readings: { frequency: fn, fundamentalHz: f1, harmonic: n, wavelengthM: wl, waveSpeed: vString, nodes: n + 1, antinodes: n, tension },
      visual: { type: "standing_wave", n, amplitude: A, length: L, phase: t * 6, frequency: fn },
    };
  }

  if (["doppler"].includes(solverKey)) {
    const vSource = clamp(params.sourceSpeed ?? 35, -150, 150);
    const vObs = clamp(params.observerSpeed ?? 0, -100, 100);
    const fAppApproach = f * ((vSound + vObs) / Math.max(vSound - vSource, 10));
    const fAppRecede = f * ((vSound - vObs) / Math.max(vSound + vSource, 10));
    return {
      time: t,
      readings: { sourceFreq: f, approachingFreq: fAppApproach, recedingFreq: fAppRecede, shiftHz: fAppApproach - f, soundSpeed: vSound, sourceSpeed: vSource },
      visual: { type: "doppler", vSource, soundSpeed: vSound, phase: t * 2, frequency: f },
    };
  }

  if (["beats", "superposition", "interference"].includes(solverKey)) {
    const fBeat = Math.abs(f2 - f);
    const yNow = A * Math.sin(2 * Math.PI * f * t * 0.01) + A * Math.sin(2 * Math.PI * f2 * t * 0.01);
    return {
      time: t,
      readings: { frequency1: f, frequency2: f2, beatFreqHz: fBeat, avgFreqHz: (f + f2) / 2, resultantAmp: yNow },
      visual: { type: "beats", f1: f, f2, fBeat, amplitude: A, phase: t * 4 },
    };
  }

  if (["resonance_tube", "tuning_fork", "speed_sound", "acoustic_resonance"].includes(solverKey)) {
    const wl = vSound / f;
    const L1 = wl / 4;
    const L2 = (3 * wl) / 4;
    const endCorr = 0.3 * clamp(params.tubeDiameter ?? 0.04, 0.01, 0.1);
    return {
      time: t,
      readings: { frequency: f, soundSpeed: vSound, wavelengthM: wl, firstResonanceCm: Math.max(0, (L1 - endCorr) * 100), secondResonanceCm: Math.max(0, (L2 - endCorr) * 100), temperatureC: tempC },
      visual: { type: "resonance_tube", wavelengthM: wl, l1: L1, phase: t * 6, frequency: f },
    };
  }

  if (["sound_intensity"].includes(solverKey)) {
    const power = clamp(params.acousticPower ?? 0.05, 1e-6, 10);
    const dist = clamp(params.distance ?? 2.0, 0.2, 50);
    const intensity = power / (4 * Math.PI * dist * dist);
    const dB = 10 * Math.log10(Math.max(intensity, 1e-12) / 1e-12);
    return {
      time: t,
      readings: { intensityWm2: intensity, soundLevelDb: dB, distanceM: dist, powerW: power, soundSpeed: vSound },
      visual: { type: "wave", longitudinal: true, amplitude: clamp(dB / 120, 0.1, 1), wavelengthM: vSound / f, phase: t * 4 },
    };
  }

  if (solverKey === "ripple_tank") {
    const sep = clamp(params.sourceSeparation ?? 0.18, 0.05, 0.8);
    const wl = clamp(params.wavelengthCm ?? 4.0, 1, 12) / 100;
    return {
      time: t,
      readings: { frequency: f, wavelengthCm: wl * 100, separationCm: sep * 100, nodalCount: Math.floor((2 * sep) / wl) },
      visual: { type: "ripple_tank", sep, wl, phase: t * 5, amplitude: A },
    };
  }

  const isLongitudinal = solverKey === "longitudinal" || solverKey === "sound_wave";
  const v = isLongitudinal ? vSound : clamp(params.waveSpeed ?? 12, 1, 500);
  const wl = v / Math.min(f, isLongitudinal ? 4000 : 40);
  const disp = A * Math.sin(2 * Math.PI * (0 / wl - (isLongitudinal ? 2 : f / 60) * t));
  return {
    time: t,
    readings: { frequency: f, wavelengthM: wl, waveSpeed: v, amplitude: A, periodMs: (1 / f) * 1000, displacement: disp },
    visual: { type: "wave", longitudinal: isLongitudinal, amplitude: A, wavelengthM: clamp(wl, 0.4, 3.0), phase: t * 4 },
  };
}
