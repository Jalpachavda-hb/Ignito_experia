/** MechanicsEngine — Pure JS SI simulation kernels covering all 38 Mechanics experiments. */
import { CONSTANTS_BY_SYMBOL as C } from "../data/constants.js";

const clamp = (v, min, max) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));
const degToRad = (d) => (d * Math.PI) / 180;
const radToDeg = (r) => (r * 180) / Math.PI;

/** RK4 integrator for damped/undamped pendulum: d²θ/dt² = -(g/L)sin(θ) - b·ω */
export function solvePendulumState(params, t) {
  const L = clamp(params.length ?? 1.2, 0.2, 4.0);
  const m = clamp(params.mass ?? 1.0, 0.1, 10);
  const theta0 = degToRad(clamp(params.angleDeg ?? 25, -85, 85));
  const g = clamp(params.gravity ?? C.g, 1.0, 25.0);
  const b = clamp(params.damping ?? 0.04, 0, 1.5);
  const compoundFactor = params.compound ? 2 / 3 : 1; // uniform rod about end: I = mL²/3 => Leff = 2L/3
  const Leff = L * compoundFactor;

  const dt = 0.005;
  let th = theta0;
  let w = 0;
  const steps = Math.min(Math.max(0, Math.floor(t / dt)), 20000);
  const acc = (a, v) => -(g / Leff) * Math.sin(a) - b * v;

  for (let i = 0; i < steps; i++) {
    const k1v = acc(th, w), k1x = w;
    const k2v = acc(th + 0.5 * dt * k1x, w + 0.5 * dt * k1v), k2x = w + 0.5 * dt * k1v;
    const k3v = acc(th + 0.5 * dt * k2x, w + 0.5 * dt * k2v), k3x = w + 0.5 * dt * k2v;
    const k4v = acc(th + dt * k3x, w + dt * k3v), k4x = w + dt * k3v;
    th += (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
    w += (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
  }
  const T0 = 2 * Math.PI * Math.sqrt(Leff / g);
  // Elliptic-integral correction for large amplitude: T ≈ T0 (1 + (1/16)θ0² + (11/3072)θ0⁴)
  const T = T0 * (1 + (theta0 * theta0) / 16 + (11 * Math.pow(theta0, 4)) / 3072);
  const h = Leff * (1 - Math.cos(th));
  const v = Leff * w;
  const pe = m * g * h;
  const ke = 0.5 * m * v * v;
  const x = L * Math.sin(th);
  const y = -L * Math.cos(th);
  return {
    time: t,
    readings: {
      angle: radToDeg(th),
      omega: w,
      period: T,
      velocity: v,
      tension: m * g * Math.cos(th) + m * Leff * w * w,
      ke, pe, totalEnergy: ke + pe,
      x, y,
    },
    visual: { type: "pendulum", length: L, angleRad: th, bobMass: m, x, y, velocity: v, energyRatio: pe / Math.max(ke + pe, 1e-9) },
  };
}

/** Projectile motion with optional quadratic air drag (RK4). */
export function solveProjectileState(params, t) {
  const v0 = clamp(params.velocity ?? 22, 1, 80);
  const angleRad = degToRad(clamp(params.angleDeg ?? 45, 5, 89));
  const h0 = clamp(params.height ?? 1.0, 0, 40);
  const g = clamp(params.gravity ?? C.g, 1.0, 25.0);
  const drag = params.airResistance ? clamp(params.dragCoeff ?? 0.03, 0, 0.5) : 0;

  const vx0 = v0 * Math.cos(angleRad);
  const vy0 = v0 * Math.sin(angleRad);
  const flightNoDrag = (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * h0)) / g;
  const maxHeightNoDrag = h0 + (vy0 * vy0) / (2 * g);
  const rangeNoDrag = vx0 * flightNoDrag;

  if (drag <= 1e-6) {
    const tc = Math.min(t, flightNoDrag);
    const x = vx0 * tc;
    const y = Math.max(0, h0 + vy0 * tc - 0.5 * g * tc * tc);
    const vx = vx0;
    const vy = vy0 - g * tc;
    const speed = Math.hypot(vx, vy);
    return {
      time: tc,
      readings: { x, y, vx, vy, speed, ax: 0, ay: -g, range: rangeNoDrag, maxHeight: maxHeightNoDrag, flightTime: flightNoDrag },
      visual: { type: "projectile", x, y, vx, vy, ax: 0, ay: -g, h0, range: rangeNoDrag, maxHeight: maxHeightNoDrag, landed: t >= flightNoDrag },
    };
  }
  const dt = 0.01;
  let x = 0, y = h0, vx = vx0, vy = vy0, time = 0, maxH = h0;
  const deriv = (ux, uy) => {
    const sp = Math.hypot(ux, uy);
    return { dvx: -drag * sp * ux, dvy: -g - drag * sp * uy };
  };
  while (time < t && y >= 0) {
    const step = Math.min(dt, t - time);
    const k1 = deriv(vx, vy);
    const k2 = deriv(vx + 0.5 * step * k1.dvx, vy + 0.5 * step * k1.dvy);
    const k3 = deriv(vx + 0.5 * step * k2.dvx, vy + 0.5 * step * k2.dvy);
    const k4 = deriv(vx + step * k3.dvx, vy + step * k3.dvy);
    x += step * vx;
    y += step * vy;
    vx += (step / 6) * (k1.dvx + 2 * k2.dvx + 2 * k3.dvx + k4.dvx);
    vy += (step / 6) * (k1.dvy + 2 * k2.dvy + 2 * k3.dvy + k4.dvy);
    time += step;
    if (y > maxH) maxH = y;
    if (y < 0) { y = 0; break; }
  }
  const dNow = deriv(vx, vy);
  return {
    time,
    readings: { x, y, vx, vy, speed: Math.hypot(vx, vy), ax: dNow.dvx, ay: dNow.dvy, range: rangeNoDrag, maxHeight: maxH, flightTime: flightNoDrag },
    visual: { type: "projectile", x, y, vx, vy, ax: dNow.dvx, ay: dNow.dvy, h0, range: Math.max(rangeNoDrag, x), maxHeight: Math.max(maxH, maxHeightNoDrag), landed: y <= 0 && time > 0.05 },
  };
}

/** Spring / SHM / Hooke's law solver. */
export function solveSpringState(params, t) {
  const k = clamp(params.springK ?? 40, 2, 400);
  const m = clamp(params.mass ?? 1.0, 0.1, 20);
  const A = clamp(params.amplitude ?? 0.35, 0.02, 1.0);
  const b = clamp(params.damping ?? 0.08, 0, 5);
  const g = clamp(params.gravity ?? C.g, 1, 25);

  const omega0 = Math.sqrt(k / m);
  const gamma = b / (2 * m);
  const staticExt = (m * g) / k;
  let disp = 0, vel = 0;
  if (gamma < omega0) {
    const wd = Math.sqrt(omega0 * omega0 - gamma * gamma);
    const env = Math.exp(-gamma * t);
    disp = A * env * Math.cos(wd * t);
    vel = A * env * (-gamma * Math.cos(wd * t) - wd * Math.sin(wd * t));
  } else {
    const r = Math.sqrt(Math.max(gamma * gamma - omega0 * omega0, 1e-6));
    disp = A * Math.exp(-gamma * t) * Math.cosh(r * t);
    vel = -A * omega0 * omega0 * Math.exp(-gamma * t) * Math.sinh(r * t) / r;
  }
  const force = -k * disp;
  const accel = force / m;
  const pe = 0.5 * k * disp * disp;
  const ke = 0.5 * m * vel * vel;
  const period = (2 * Math.PI) / omega0;
  return {
    time: t,
    readings: { displacement: disp, staticExtension: staticExt, velocity: vel, acceleration: accel, force, period, frequency: 1 / period, ke, pe, totalEnergy: ke + pe },
    visual: { type: "spring", displacement: disp, staticExtension: staticExt, mass: m, force, springK: k, velocity: vel },
  };
}

/** 1D Kinematics / Newton's Laws / Inclined Plane / Friction / Free Fall / Terminal Velocity. */
export function solveMotionState(params, t) {
  const mode = params.mode || "accelerated";
  const m = clamp(params.mass ?? 2.0, 0.1, 100);
  const u = clamp(params.initialVelocity ?? 0, -20, 40);
  const F = clamp(params.force ?? 12, -100, 100);
  const mu = clamp(params.friction ?? 0.15, 0, 1.2);
  const angle = degToRad(clamp(params.angleDeg ?? (mode === "incline" ? 28 : 0), 0, 80));
  const g = clamp(params.gravity ?? C.g, 1, 25);
  const h0 = clamp(params.height ?? 12, 1, 100);

  let a = 0, x = 0, v = u, normal = m * g, fFrict = 0, y = 0, netF = 0;

  if (mode === "freefall") {
    a = -g;
    v = -g * t;
    y = Math.max(0, h0 - 0.5 * g * t * t);
    x = 0;
    netF = -m * g;
    if (y === 0) v = -Math.sqrt(2 * g * h0);
  } else if (mode === "terminal") {
    const bDrag = clamp(params.dragCoeff ?? 0.4, 0.05, 5);
    const vTerm = (m * g) / bDrag;
    const tau = m / bDrag;
    v = vTerm * (1 - Math.exp(-t / tau));
    y = Math.max(0, h0 - vTerm * (t - tau * (1 - Math.exp(-t / tau))));
    a = g * Math.exp(-t / tau);
    netF = m * a;
    return {
      time: t,
      readings: { position: h0 - y, height: y, velocity: v, terminalVelocity: vTerm, acceleration: a, netForce: netF, ke: 0.5 * m * v * v, pe: m * g * y },
      visual: { type: "freefall", height: y, h0, velocity: -v, acceleration: -a, mass: m },
    };
  } else if (mode === "incline" || mode === "friction") {
    normal = m * g * Math.cos(angle);
    const fGrav = m * g * Math.sin(angle);
    const fMax = mu * normal;
    const driving = mode === "incline" ? fGrav - F : F;
    if (Math.abs(driving) <= fMax && Math.abs(u) < 1e-4) {
      netF = 0; fFrict = driving; a = 0;
    } else {
      const sign = Math.abs(u) > 1e-4 ? Math.sign(u) : Math.sign(driving);
      fFrict = sign * fMax;
      netF = driving - fFrict;
      a = netF / m;
    }
    x = u * t + 0.5 * a * t * t;
    v = u + a * t;
    x = Math.min(Math.max(x, 0), 10);
    y = mode === "incline" ? (10 - x) * Math.sin(angle) : 0;
  } else if (mode === "newton1") {
    a = 0; netF = 0; v = u || 4; x = (v * t) % 10;
  } else if (mode === "newton3") {
    const m2 = clamp(params.mass2 ?? 3.0, 0.2, 50);
    const fPush = clamp(params.force ?? 15, 1, 100);
    const a1 = -fPush / m;
    const a2 = fPush / m2;
    const tc = Math.min(t, 2.5);
    return {
      time: tc,
      readings: { actionForce: fPush, reactionForce: -fPush, x1: 0.5 * a1 * tc * tc, x2: 0.5 * a2 * tc * tc, v1: a1 * tc, v2: a2 * tc, totalMomentum: m * a1 * tc + m2 * a2 * tc },
      visual: { type: "collision", x1: Math.max(-4, -0.4 + 0.5 * a1 * tc * tc), x2: Math.min(4, 0.4 + 0.5 * a2 * tc * tc), m1: m, m2, v1: a1 * tc, v2: a2 * tc },
    };
  } else if (mode === "uniform") {
    v = u || 3; a = 0; x = v * t; netF = 0;
  } else {
    netF = F - mu * normal * Math.sign(u || F || 1);
    a = netF / m;
    v = u + a * t;
    x = u * t + 0.5 * a * t * t;
  }
  const ke = 0.5 * m * v * v;
  const pe = m * g * Math.max(0, y);
  const work = netF * x;
  const power = netF * v;
  return {
    time: t,
    readings: { position: x, height: y, velocity: v, acceleration: a, netForce: netF, frictionForce: fFrict, normalForce: normal, momentum: m * v, work, power, ke, pe, totalEnergy: ke + pe },
    visual: { type: mode === "freefall" ? "freefall" : mode === "incline" ? "incline" : "track", x: ((x % 10) + 10) % 10 - 5, y, angleRad: angle, velocity: v, acceleration: a, netForce: netF, mass: m, h0 },
  };
}

/** Elastic & Inelastic Collision / Momentum conservation. */
export function solveCollisionState(params, t) {
  const m1 = clamp(params.mass1 ?? 2.0, 0.2, 20);
  const m2 = clamp(params.mass2 ?? 3.0, 0.2, 20);
  const u1 = clamp(params.u1 ?? 4.0, -10, 12);
  const u2 = clamp(params.u2 ?? -2.0, -12, 10);
  const e = clamp(params.restitution ?? (params.inelastic ? 0 : 1), 0, 1);

  const x1_0 = -2.4, x2_0 = 2.4;
  const relSpeed = u1 - u2;
  const tCollide = relSpeed > 0.05 ? (x2_0 - x1_0 - 0.6) / relSpeed : Infinity;
  const v1f = (m1 * u1 + m2 * u2 - m2 * e * (u1 - u2)) / (m1 + m2);
  const v2f = (m1 * u1 + m2 * u2 + m1 * e * (u1 - u2)) / (m1 + m2);
  const pInit = m1 * u1 + m2 * u2;
  const keInit = 0.5 * m1 * u1 * u1 + 0.5 * m2 * u2 * u2;

  let x1, x2, v1, v2;
  if (t < tCollide) {
    x1 = x1_0 + u1 * t;
    x2 = x2_0 + u2 * t;
    v1 = u1; v2 = u2;
  } else {
    const dt = t - tCollide;
    x1 = x1_0 + u1 * tCollide + v1f * dt;
    x2 = x2_0 + u2 * tCollide + v2f * dt;
    v1 = v1f; v2 = v2f;
  }
  const pNow = m1 * v1 + m2 * v2;
  const keNow = 0.5 * m1 * v1 * v1 + 0.5 * m2 * v2 * v2;
  return {
    time: t,
    readings: { x1, x2, v1, v2, v1Final: v1f, v2Final: v2f, momentum: pNow, initialMomentum: pInit, ke: keNow, keLost: Math.max(0, keInit - keNow), restitution: e },
    visual: { type: "collision", x1: clamp(x1, -4.5, 4.5), x2: clamp(x2, -4.5, 4.5), m1, m2, v1, v2, collided: t >= tCollide },
  };
}

/** Circular, Centripetal, Rotational, Torque, Angular Momentum, Rolling, Pulley, Gravitation. */
export function solveRotationState(params, t) {
  const mode = params.mode || "circular";
  const m = clamp(params.mass ?? 1.5, 0.1, 20);
  const r = clamp(params.radius ?? 1.2, 0.2, 4.0);
  const omega0 = clamp(params.omega ?? 2.5, 0.1, 20);
  const torque = clamp(params.torque ?? 0, -20, 20);

  if (mode === "pulley") {
    const m2 = clamp(params.mass2 ?? 2.5, 0.2, 20);
    const g = clamp(params.gravity ?? C.g, 1, 25);
    const a = ((m2 - m) * g) / (m + m2);
    const T = (2 * m * m2 * g) / (m + m2);
    const disp = clamp(0.5 * a * t * t, -1.6, 1.6);
    const v = a * t;
    return {
      time: t,
      readings: { acceleration: a, tension: T, displacement: disp, velocity: v, m1: m, m2 },
      visual: { type: "pulley", disp, m1: m, m2, tension: T, angleRad: disp / r },
    };
  }

  if (mode === "gravitation") {
    const M = clamp(params.centralMass ?? 5.972e24, 1e20, 1e31);
    const R = clamp(params.orbitRadius ?? 7.0e6, 6.4e6, 1e8);
    const vOrb = Math.sqrt((C.G * M) / R);
    const period = (2 * Math.PI * R) / vOrb;
    const gLocal = (C.G * M) / (R * R);
    const angle = (2 * Math.PI * (t * 600)) / period;
    return {
      time: t,
      readings: { orbitalVelocity: vOrb, period, localG: gLocal, radius: R, force: (C.G * M * m) / (R * R), angleDeg: radToDeg(angle % (2 * Math.PI)) },
      visual: { type: "orbit", radius: 1.6, angleRad: angle, speed: vOrb },
    };
  }

  const shapeFactor = params.shape === "ring" ? 1 : params.shape === "sphere" ? 0.4 : 0.5;
  const I = shapeFactor * m * r * r;
  const alpha = I > 1e-6 ? torque / I : 0;
  const omega = Math.max(0, omega0 + alpha * t);
  const theta = omega0 * t + 0.5 * alpha * t * t;
  const v = omega * r;
  const ac = omega * omega * r;
  const fc = m * ac;
  const L = I * omega;
  const keRot = 0.5 * I * omega * omega;
  return {
    time: t,
    readings: { angleDeg: radToDeg(theta % (2 * Math.PI)), omega, alpha, inertia: I, torque, linearVelocity: v, centripetalAccel: ac, centripetalForce: fc, angularMomentum: L, rotationalKE: keRot },
    visual: { type: "rotation", radius: r, angleRad: theta, omega, force: fc, shape: params.shape || "disc" },
  };
}

/** Fluid Mechanics (Hydrostatic pressure, Archimedes, Buoyancy, Bernoulli, Viscosity, Surface Tension, Young's modulus). */
export function solveFluidState(params, t) {
  const mode = params.mode || "buoyancy";
  const rhoFluid = clamp(params.fluidDensity ?? C.rho_water, 500, 13600);
  const rhoObj = clamp(params.objectDensity ?? 750, 100, 12000);
  const vol = clamp(params.volume ?? 0.002, 0.0001, 0.1);
  const depth = clamp(params.depth ?? 1.2, 0, 20);
  const g = clamp(params.gravity ?? C.g, 1, 25);

  if (mode === "youngs") {
    const F = clamp(params.force ?? 250, 0, 5000);
    const L0 = clamp(params.length ?? 2.0, 0.2, 10);
    const A = clamp(params.area ?? 1e-6, 1e-7, 1e-3);
    const E = clamp(params.modulusGPa ?? 200, 1, 400) * 1e9;
    const stress = F / A;
    const strain = stress / E;
    const dL = strain * L0;
    return {
      time: t,
      readings: { stress: stress / 1e6, strain: strain * 100, elongationMm: dL * 1000, youngsGPa: E / 1e9, force: F },
      visual: { type: "spring", displacement: Math.min(0.45, strain * 25), staticExtension: 0, mass: F / g, force: F, springK: 100 },
    };
  }

  if (mode === "bernoulli") {
    const d1 = clamp(params.diameter1 ?? 0.12, 0.02, 0.5);
    const d2 = clamp(params.diameter2 ?? 0.06, 0.01, 0.4);
    const v1 = clamp(params.flowSpeed ?? 2.0, 0.1, 15);
    const p1 = clamp(params.pressureKPa ?? 180, 50, 500) * 1000;
    const A1 = Math.PI * (d1 / 2) ** 2;
    const A2 = Math.PI * (d2 / 2) ** 2;
    const v2 = (A1 / A2) * v1;
    const p2 = p1 + 0.5 * rhoFluid * (v1 * v1 - v2 * v2);
    const Q = A1 * v1;
    return {
      time: t,
      readings: { v1, v2, p1KPa: p1 / 1000, p2KPa: p2 / 1000, flowRateLps: Q * 1000, deltaPKPa: (p1 - p2) / 1000 },
      visual: { type: "fluid_flow", v1, v2, p1, p2, phase: t * v1 },
    };
  }

  if (mode === "surface_tension") {
    const gamma = clamp(params.surfaceTension ?? 0.0728, 0.01, 0.5);
    const radiusMm = clamp(params.tubeRadiusMm ?? 0.5, 0.1, 5);
    const rM = radiusMm / 1000;
    const h = (2 * gamma) / (rhoFluid * g * rM);
    return {
      time: t,
      readings: { capillaryHeightCm: h * 100, surfaceTension: gamma, radiusMm, density: rhoFluid },
      visual: { type: "fluid", submergedFraction: clamp(h * 4, 0.1, 0.9), depth: h, densityRatio: rhoObj / rhoFluid, pressureKPa: (101325 + rhoFluid * g * h) / 1000 },
    };
  }

  const pGauge = rhoFluid * g * depth;
  const pAbs = 101325 + pGauge;
  const weight = rhoObj * vol * g;
  const submerged = clamp(rhoObj / rhoFluid, 0, 1);
  const buoyant = rhoFluid * (vol * submerged) * g;
  const apparentWeight = Math.max(0, weight - rhoFluid * vol * g);
  const viscosity = clamp(params.viscosity ?? 0.001, 0.0005, 1.5);
  const rSphere = Math.cbrt((3 * vol) / (4 * Math.PI));
  const vTerminal = Math.abs((2 * rSphere * rSphere * (rhoObj - rhoFluid) * g) / (9 * viscosity));
  return {
    time: t,
    readings: { gaugePressureKPa: pGauge / 1000, absPressureKPa: pAbs / 1000, weight, buoyantForce: buoyant, apparentWeight, submergedPct: submerged * 100, stokesVelocity: vTerminal },
    visual: { type: "fluid", submergedFraction: submerged, depth, densityRatio: rhoObj / rhoFluid, pressureKPa: pAbs / 1000, bobPhase: Math.sin(t * 2.2) * 0.04 * (1 - submerged * 0.5) },
  };
}

export function runMechanicsSolver(solverKey, params, t) {
  switch (solverKey) {
    case "pendulum":
    case "compound_pendulum":
      return solvePendulumState({ ...params, compound: solverKey === "compound_pendulum" }, t);
    case "projectile":
      return solveProjectileState(params, t);
    case "spring":
    case "hookes_law":
    case "shm":
      return solveSpringState(params, t);
    case "collision_elastic":
      return solveCollisionState({ ...params, inelastic: false, restitution: params.restitution ?? 1 }, t);
    case "collision_inelastic":
      return solveCollisionState({ ...params, inelastic: true, restitution: params.restitution ?? 0 }, t);
    case "circular":
    case "centripetal":
    case "rotation":
    case "torque":
    case "angular_momentum":
    case "rolling":
    case "inertia":
      return solveRotationState({ ...params, mode: "rotation" }, t);
    case "pulley":
      return solveRotationState({ ...params, mode: "pulley" }, t);
    case "gravitation":
      return solveRotationState({ ...params, mode: "gravitation" }, t);
    case "fluid_pressure":
    case "archimedes":
    case "buoyancy":
    case "viscosity":
      return solveFluidState({ ...params, mode: "buoyancy" }, t);
    case "bernoulli":
    case "fluid_flow":
      return solveFluidState({ ...params, mode: "bernoulli" }, t);
    case "surface_tension":
      return solveFluidState({ ...params, mode: "surface_tension" }, t);
    case "youngs_modulus":
    case "elasticity":
      return solveFluidState({ ...params, mode: "youngs" }, t);
    case "newton1":
      return solveMotionState({ ...params, mode: "newton1" }, t);
    case "newton3":
      return solveMotionState({ ...params, mode: "newton3" }, t);
    case "uniform_motion":
      return solveMotionState({ ...params, mode: "uniform" }, t);
    case "free_fall":
      return solveMotionState({ ...params, mode: "freefall" }, t);
    case "terminal_velocity":
      return solveMotionState({ ...params, mode: "terminal" }, t);
    case "incline":
      return solveMotionState({ ...params, mode: "incline" }, t);
    case "friction":
      return solveMotionState({ ...params, mode: "friction" }, t);
    default:
      return solveMotionState({ ...params, mode: "accelerated" }, t);
  }
}
