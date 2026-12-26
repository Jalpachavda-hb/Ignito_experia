/** OpticsEngine — Pure JS SI simulation kernels covering all 28 Optics experiments. */
const clamp = (v, min, max) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));
const degToRad = (d) => (d * Math.PI) / 180;
const radToDeg = (r) => (r * 180) / Math.PI;

/** Convert wavelength (nm) in 380–750 nm to approximate sRGB hex for ray visualization. */
export function wavelengthToHex(nm) {
  let r = 0, g = 0, b = 0;
  if (nm >= 380 && nm < 440) { r = -(nm - 440) / 60; b = 1; }
  else if (nm < 490) { g = (nm - 440) / 50; b = 1; }
  else if (nm < 510) { g = 1; b = -(nm - 510) / 20; }
  else if (nm < 580) { r = (nm - 510) / 70; g = 1; }
  else if (nm < 645) { r = 1; g = -(nm - 645) / 65; }
  else { r = 1; }
  const toHex = (c) => Math.round(clamp(c, 0, 1) * 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function runOpticsSolver(solverKey, params, t) {
  const wlNm = clamp(params.wavelengthNm ?? 550, 380, 750);
  const rayColor = wavelengthToHex(wlNm);

  if (["reflection", "laws_reflection", "plane_mirror"].includes(solverKey)) {
    const thetaI = clamp(params.incidenceDeg ?? 35, 1, 85);
    return {
      time: t,
      readings: { incidenceDeg: thetaI, reflectionDeg: thetaI, deviationDeg: 180 - 2 * thetaI },
      visual: { type: "ray_reflect", thetaI: degToRad(thetaI), rayColor },
    };
  }

  if (["refraction", "snell", "tir", "critical_angle", "optical_fiber", "brewster"].includes(solverKey)) {
    const n1 = clamp(params.n1 ?? (solverKey === "tir" || solverKey === "critical_angle" || solverKey === "optical_fiber" ? 1.52 : 1.0), 1.0, 2.5);
    const n2 = clamp(params.n2 ?? (solverKey === "tir" || solverKey === "critical_angle" || solverKey === "optical_fiber" ? 1.0 : 1.52), 1.0, 2.5);
    const thetaI = clamp(params.incidenceDeg ?? 40, 1, 89);
    const sinR = (n1 / n2) * Math.sin(degToRad(thetaI));
    const isTir = sinR >= 1;
    const thetaR = isTir ? thetaI : radToDeg(Math.asin(clamp(sinR, -1, 1)));
    const critDeg = n1 > n2 ? radToDeg(Math.asin(n2 / n1)) : 90;
    const brewsterDeg = radToDeg(Math.atan(n2 / n1));
    return {
      time: t,
      readings: { incidenceDeg: thetaI, refractionDeg: isTir ? 0 : thetaR, criticalAngleDeg: critDeg, brewsterAngleDeg: brewsterDeg, n1, n2, tirOccurred: isTir ? 1 : 0 },
      visual: { type: "ray_refract", thetaI: degToRad(thetaI), thetaR: degToRad(thetaR), tir: isTir, n1, n2, rayColor },
    };
  }

  if (["prism", "dispersion", "spectrum", "spectrometer"].includes(solverKey)) {
    const apexDeg = clamp(params.apexDeg ?? 60, 20, 75);
    const thetaI = clamp(params.incidenceDeg ?? 48, 10, 80);
    // Cauchy dispersion model for flint glass: n(λ) = A + B/λ²
    const n = 1.504 + 0.0085 / Math.pow(wlNm / 1000, 2);
    const sinR1 = Math.sin(degToRad(thetaI)) / n;
    const r1 = Math.asin(clamp(sinR1, -1, 1));
    const r2 = degToRad(apexDeg) - r1;
    const sinE = n * Math.sin(r2);
    const devDeg = Math.abs(sinE) <= 1 ? thetaI + radToDeg(Math.asin(sinE)) - apexDeg : 0;
    const minDevDeg = 2 * radToDeg(Math.asin(clamp(n * Math.sin(degToRad(apexDeg / 2)), -1, 1))) - apexDeg;
    return {
      time: t,
      readings: { refractiveIndex: n, deviationDeg: devDeg, minDeviationDeg: minDevDeg, apexDeg, wavelengthNm: wlNm },
      visual: { type: "prism", apexDeg, thetaI: degToRad(thetaI), deviationDeg: devDeg, rayColor, wavelengthNm: wlNm },
    };
  }

  if (["double_slit", "interference", "single_slit", "diffraction", "grating", "newtons_rings"].includes(solverKey)) {
    const wl = wlNm * 1e-9;
    const slitSep = clamp(params.slitSpacingMm ?? 0.4, 0.05, 2.0) * 1e-3;
    const slitW = clamp(params.slitWidthMm ?? 0.1, 0.01, 1.0) * 1e-3;
    const screenD = clamp(params.screenDistance ?? 1.2, 0.3, 4.0);
    const linesPerMm = clamp(params.linesPerMm ?? 500, 100, 1200);
    const gratingD = 1e-3 / linesPerMm;
    const fringeMm = ((wl * screenD) / slitSep) * 1000;
    const firstMinMm = ((wl * screenD) / slitW) * 1000;
    const order1Angle = radToDeg(Math.asin(clamp(wl / gratingD, -1, 1)));
    const ringRadiusMm = Math.sqrt(3 * wl * clamp(params.radiusCurvature ?? 1.0, 0.2, 3.0)) * 1000;
    return {
      time: t,
      readings: { fringeWidthMm: fringeMm, firstMinimumMm: firstMinMm, gratingAngleDeg: order1Angle, newtonRing3Mm: ringRadiusMm, wavelengthNm: wlNm, screenDistance: screenD },
      visual: { type: "interference", mode: solverKey, fringeWidthMm: fringeMm, wavelengthNm: wlNm, rayColor, slitSepMm: slitSep * 1000, screenD },
    };
  }

  if (["polarization", "malus"].includes(solverKey)) {
    const I0 = clamp(params.intensity ?? 100, 1, 1000);
    const angle = clamp(params.analyzerDeg ?? 45, 0, 180);
    const I = I0 * Math.pow(Math.cos(degToRad(angle)), 2);
    return {
      time: t,
      readings: { intensityOut: I, transmissionPct: (I / I0) * 100, angleDeg: angle, inputIntensity: I0 },
      visual: { type: "polarization", angleDeg: angle, transmission: I / I0, rayColor },
    };
  }

  // Thin lenses, spherical mirrors, magnification, microscope, telescope
  const isDiverging = solverKey === "concave_lens" || solverKey === "convex_mirror";
  const isMirror = solverKey === "concave_mirror" || solverKey === "convex_mirror";
  const fMag = clamp(params.focalLength ?? 0.25, 0.05, 1.5);
  const f = isDiverging ? -fMag : fMag;
  const doVal = clamp(params.objectDistance ?? 0.55, 0.08, 3.0);
  const ho = clamp(params.objectHeight ?? 0.12, 0.02, 0.4);
  const invDi = 1 / f - 1 / doVal;
  const di = Math.abs(invDi) < 1e-4 ? 99 : 1 / invDi;
  const mag = -di / doVal;
  const hi = mag * ho;
  const isReal = di > 0 && Math.abs(di) < 50;
  const scopeMag = solverKey === "microscope" ? (0.16 / fMag) * (0.25 / 0.05) : solverKey === "telescope" ? fMag / 0.05 : Math.abs(mag);
  return {
    time: t,
    readings: { focalLengthCm: f * 100, objectDistanceCm: doVal * 100, imageDistanceCm: di * 100, magnification: mag, imageHeightCm: hi * 100, powerDiopter: 1 / f, isReal: isReal ? 1 : 0, opticalGain: scopeMag },
    visual: { type: "optical_bench", isMirror, isDiverging, f, doVal, di: clamp(di, -2.5, 2.5), ho, hi: clamp(hi, -0.5, 0.5), rayColor, isReal },
  };
}
