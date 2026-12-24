/** Shared experiment builder + Mechanics (38), Electricity (30), Magnetism (20), Optics (28). */
const p = (key, label, unit, def, min, max, step, inputType = "slider") => ({
  key, label, unit, inputType, defaultValue: def, minValue: min, maxValue: max, stepValue: step,
});

const g = (key, title, xKey, xLabel, xUnit, yKey, yLabel, yUnit, color = "#0B63CE", type = "line") => ({
  key, title, xKey, xLabel, xUnit, yKey, yLabel, yUnit, color, type,
});

export function makeExp(cfg) {
  return {
    id: cfg.id,
    categoryId: cfg.categoryId,
    number: cfg.number,
    slug: cfg.id,
    title: cfg.title,
    summary: cfg.summary,
    difficulty: cfg.difficulty || "Intermediate",
    engineKey: cfg.categoryId,
    solverKey: cfg.solverKey,
    sceneKey: cfg.sceneKey || cfg.solverKey,
    modelType: cfg.modelType || "EXACT_ANALYTICAL",
    durationMinutes: cfg.minutes || 30,
    status: "PUBLISHED",
    isFeatured: Boolean(cfg.featured),
    equipment: cfg.equipment,
    instruments: cfg.instruments,
    params: cfg.params,
    equations: cfg.equations,
    graphs: cfg.graphs,
    steps: cfg.steps || [
      { title: "Inspect Apparatus", instruction: `Identify the ${cfg.title} apparatus arranged on the 3D laboratory bench and drag any additional equipment into place.` },
      { title: "Configure Parameters", instruction: "Adjust the physical parameters in the right-hand control panel and observe initial conditions." },
      { title: "Run Simulation", instruction: "Press Start to run the real-time physics simulation and watch the 3D phenomena and vectors respond." },
      { title: "Observe Measurements", instruction: "Record calculated readings from the virtual instruments and inspect the live graphs below." },
      { title: "Compare Conditions", instruction: "Pause, Reset, modify parameters, and repeat to explore how the governing law behaves across regimes." },
    ],
    theory: {
      introduction: cfg.intro || cfg.summary,
      objective: cfg.objective || `Interactively simulate and verify ${cfg.title} using SI calculations and live 3D visualization.`,
      theoryText: cfg.theoryText || cfg.summary,
      physicalLaws: cfg.laws || [cfg.title],
      setupDescription: cfg.setup || `Interactive 3D workstation with ${cfg.equipment.join(", ")}.`,
      measurementInstructions: cfg.measureHint || `Monitor live readings on ${cfg.instruments.join(", ")} and export/save your configuration to revisit.`,
      modelCaveats: cfg.caveats || "Idealized university-level model using exact SI constants; friction, air drag, or losses are explicitly parameterized where supported.",
    },
  };
}

// A. MECHANICS (38)
const MECH_PEND_P = [p("length", "String Length", "m", 1.2, 0.3, 3.0, 0.05), p("mass", "Bob Mass", "kg", 1.0, 0.2, 8.0, 0.1), p("angleDeg", "Initial Angle", "°", 25, 5, 80, 1), p("gravity", "Gravity", "m/s²", 9.81, 1.6, 20, 0.05), p("damping", "Damping", "1/s", 0.04, 0, 1.0, 0.01)];
const MECH_PROJ_P = [p("velocity", "Launch Velocity", "m/s", 22, 5, 60, 0.5), p("angleDeg", "Launch Angle", "°", 45, 10, 85, 1), p("height", "Launch Height", "m", 1.0, 0, 25, 0.5), p("gravity", "Gravity", "m/s²", 9.81, 1.6, 20, 0.05), p("airResistance", "Air Resistance", "", 0, 0, 1, 1, "toggle")];
const MECH_SPRING_P = [p("springK", "Spring Constant k", "N/m", 40, 5, 250, 1), p("mass", "Hanging Mass", "kg", 1.0, 0.2, 10, 0.1), p("amplitude", "Amplitude", "m", 0.35, 0.05, 0.8, 0.01), p("damping", "Damping", "kg/s", 0.08, 0, 3.0, 0.02)];
const MECH_MOTION_P = [p("mass", "Mass", "kg", 2.0, 0.2, 20, 0.2), p("initialVelocity", "Initial Velocity", "m/s", 0, -5, 15, 0.5), p("force", "Applied Force", "N", 12, -30, 50, 1), p("friction", "Friction μ", "", 0.15, 0, 0.9, 0.01)];
const MECH_COLL_P = [p("mass1", "Mass 1", "kg", 2.0, 0.5, 10, 0.5), p("mass2", "Mass 2", "kg", 3.0, 0.5, 10, 0.5), p("u1", "Initial v₁", "m/s", 4.0, -6, 8, 0.5), p("u2", "Initial v₂", "m/s", -2.0, -8, 6, 0.5), p("restitution", "Restitution e", "", 1.0, 0, 1.0, 0.05)];
const MECH_ROT_P = [p("mass", "Mass", "kg", 1.5, 0.2, 10, 0.1), p("radius", "Radius", "m", 1.2, 0.3, 3.0, 0.05), p("omega", "Angular Speed ω₀", "rad/s", 2.5, 0.5, 12, 0.1), p("torque", "Applied Torque", "N·m", 1.5, -10, 10, 0.2)];
const MECH_FLUID_P = [p("fluidDensity", "Fluid Density ρ", "kg/m³", 998, 600, 13600, 10), p("objectDensity", "Object Density", "kg/m³", 750, 200, 9000, 10), p("volume", "Volume", "m³", 0.002, 0.0005, 0.02, 0.0005), p("depth", "Depth", "m", 1.2, 0.1, 15, 0.1)];

const MECHANICS_SPECS = [
  ["newtons-first-law", "Newton's First Law of Motion", "newton1", "Foundation", MECH_MOTION_P, [["Law of Inertia", "ΣF = 0 ⇒ v = constant"]], [g("xt", "Position vs Time", "t", "Time", "s", "position", "Position", "m"), g("vt", "Velocity vs Time", "t", "Time", "s", "velocity", "Velocity", "m/s", "#059669")], ["dynamics-track", "trolley", "motion-sensor", "stopwatch"]],
  ["newtons-second-law", "Newton's Second Law of Motion", "newton2", "Foundation", MECH_MOTION_P, [["Second Law", "F_net = m · a"]], [g("vt", "Velocity vs Time", "t", "Time", "s", "velocity", "Velocity", "m/s"), g("at", "Acceleration vs Time", "t", "Time", "s", "acceleration", "Acceleration", "m/s²", "#DC2626")], ["dynamics-track", "trolley", "force-sensor", "motion-sensor"]],
  ["newtons-third-law", "Newton's Third Law of Motion", "newton3", "Foundation", [p("mass", "Cart 1 Mass", "kg", 2.0, 0.5, 10, 0.5), p("mass2", "Cart 2 Mass", "kg", 3.0, 0.5, 10, 0.5), p("force", "Action Force", "N", 15, 1, 50, 1)], [["Action–Reaction", "F₁₂ = −F₂₁"]], [g("v1t", "Cart 1 Velocity", "t", "Time", "s", "v1", "v₁", "m/s"), g("pt", "Total Momentum", "t", "Time", "s", "totalMomentum", "p_total", "kg·m/s", "#059669")], ["dynamics-track", "collision-apparatus", "force-sensor", "trolley"]],
  ["projectile-motion", "Projectile Motion", "projectile", "Foundation", MECH_PROJ_P, [["Horizontal", "x(t) = v₀ cos(θ)·t"], ["Vertical", "y(t) = h₀ + v₀ sin(θ)·t − ½gt²"], ["Range", "R = v₀² sin(2θ)/g (h₀=0)"]], [g("traj", "Trajectory (y vs x)", "x", "Horizontal Distance", "m", "y", "Height", "m"), g("vyt", "Vertical Velocity vs Time", "t", "Time", "s", "vy", "v_y", "m/s", "#D97706")], ["projectile-launcher", "meter-scale", "stopwatch", "motion-sensor"]],
  ["uniform-linear-motion", "Uniform Linear Motion", "uniform_motion", "Foundation", [p("initialVelocity", "Constant Velocity", "m/s", 3.0, 0.5, 15, 0.5)], [["Position", "x(t) = x₀ + v·t"]], [g("xt", "Position vs Time", "t", "Time", "s", "position", "x", "m"), g("vt", "Velocity vs Time", "t", "Time", "s", "velocity", "v", "m/s", "#059669")], ["dynamics-track", "trolley", "meter-scale", "stopwatch"]],
  ["uniformly-accelerated-motion", "Uniformly Accelerated Motion", "accelerated", "Foundation", MECH_MOTION_P, [["Kinematic", "x = ut + ½at²"], ["Velocity", "v = u + at"]], [g("xt", "Position vs Time", "t", "Time", "s", "position", "x", "m"), g("vt", "Velocity vs Time", "t", "Time", "s", "velocity", "v", "m/s", "#059669")], ["dynamics-track", "trolley", "motion-sensor", "stopwatch"]],
  ["simple-pendulum", "Simple Pendulum", "pendulum", "Foundation", MECH_PEND_P, [["Small-Angle Period", "T = 2π√(L/g)"], ["Equation of Motion", "d²θ/dt² + (g/L)sin(θ) = 0"]], [g("at", "Angle vs Time", "t", "Time", "s", "angle", "θ", "°"), g("ke", "Kinetic Energy vs Time", "t", "Time", "s", "ke", "KE", "J", "#DC2626")], ["pendulum-stand", "simple-pendulum", "stopwatch", "meter-scale"]],
  ["compound-pendulum", "Compound Pendulum", "compound_pendulum", "Advanced", MECH_PEND_P, [["Period", "T = 2π√(I / mgd)"]], [g("at", "Angle vs Time", "t", "Time", "s", "angle", "θ", "°"), g("pe", "Potential Energy vs Time", "t", "Time", "s", "pe", "PE", "J", "#059669")], ["pendulum-stand", "simple-pendulum", "stopwatch", "meter-scale"]],
  ["hookes-law", "Hooke's Law", "hookes_law", "Foundation", MECH_SPRING_P, [["Restoring Force", "F = −k·x"], ["Potential", "U = ½k·x²"]], [g("ft", "Force vs Time", "t", "Time", "s", "force", "F", "N"), g("xt", "Displacement vs Time", "t", "Time", "s", "displacement", "x", "m", "#059669")], ["pendulum-stand", "helical-spring", "spring-balance", "mass-holders"]],
  ["spring-oscillation", "Spring Oscillation", "spring", "Foundation", MECH_SPRING_P, [["Period", "T = 2π√(m/k)"]], [g("xt", "Displacement vs Time", "t", "Time", "s", "displacement", "x", "m"), g("vt", "Velocity vs Time", "t", "Time", "s", "velocity", "v", "m/s", "#D97706")], ["pendulum-stand", "helical-spring", "mass-holders", "stopwatch"]],
  ["simple-harmonic-motion", "Simple Harmonic Motion", "shm", "Intermediate", MECH_SPRING_P, [["SHM", "x(t) = A cos(ωt + φ)"], ["Angular Frequency", "ω = √(k/m)"]], [g("xt", "Displacement vs Time", "t", "Time", "s", "displacement", "x", "m"), g("et", "Total Energy vs Time", "t", "Time", "s", "totalEnergy", "E", "J", "#7C3AED")], ["pendulum-stand", "helical-spring", "motion-sensor", "stopwatch"]],
  ["conservation-of-energy", "Conservation of Energy", "pendulum", "Foundation", MECH_PEND_P, [["Mechanical Energy", "E = K + U = constant (undamped)"]], [g("ke", "Kinetic Energy vs Time", "t", "Time", "s", "ke", "KE", "J", "#DC2626"), g("pe", "Potential Energy vs Time", "t", "Time", "s", "pe", "PE", "J", "#059669")], ["pendulum-stand", "simple-pendulum", "motion-sensor", "stopwatch"]],
  ["conservation-of-momentum", "Conservation of Momentum", "collision_elastic", "Foundation", MECH_COLL_P, [["Momentum", "m₁u₁ + m₂u₂ = m₁v₁ + m₂v₂"]], [g("pt", "Total Momentum vs Time", "t", "Time", "s", "momentum", "p", "kg·m/s"), g("ke", "Kinetic Energy vs Time", "t", "Time", "s", "ke", "KE", "J", "#059669")], ["dynamics-track", "collision-apparatus", "trolley", "motion-sensor"]],
  ["elastic-collision", "Elastic Collision", "collision_elastic", "Intermediate", MECH_COLL_P, [["Restitution", "e = (v₂−v₁)/(u₁−u₂) = 1"]], [g("v1", "v₁ vs Time", "t", "Time", "s", "v1", "v₁", "m/s"), g("v2", "v₂ vs Time", "t", "Time", "s", "v2", "v₂", "m/s", "#DC2626")], ["dynamics-track", "collision-apparatus", "trolley", "stopwatch"]],
  ["inelastic-collision", "Inelastic Collision", "collision_inelastic", "Intermediate", MECH_COLL_P.map((x) => (x.key === "restitution" ? { ...x, defaultValue: 0 } : x)), [["Inelastic", "v_f = (m₁u₁ + m₂u₂)/(m₁+m₂)"]], [g("ke", "Kinetic Energy vs Time", "t", "Time", "s", "ke", "KE", "J", "#DC2626"), g("pt", "Momentum vs Time", "t", "Time", "s", "momentum", "p", "kg·m/s")], ["dynamics-track", "collision-apparatus", "trolley", "weighing-balance"]],
  ["friction-surfaces", "Friction on Different Surfaces", "friction", "Foundation", MECH_MOTION_P, [["Kinetic Friction", "f_k = μ_k·N"]], [g("vt", "Velocity vs Time", "t", "Time", "s", "velocity", "v", "m/s"), g("ft", "Net Force vs Time", "t", "Time", "s", "netForce", "F_net", "N", "#D97706")], ["inclined-plane", "trolley", "force-sensor", "spring-balance"]],
  ["inclined-plane", "Inclined Plane", "incline", "Foundation", [...MECH_MOTION_P.slice(0, 3), p("angleDeg", "Ramp Angle", "°", 28, 5, 70, 1), p("friction", "Friction μ", "", 0.15, 0, 0.8, 0.01)], [["Acceleration", "a = g(sin θ − μ cos θ)"]], [g("xt", "Displacement vs Time", "t", "Time", "s", "position", "x", "m"), g("vt", "Velocity vs Time", "t", "Time", "s", "velocity", "v", "m/s", "#059669")], ["inclined-plane", "ball-and-ramp", "meter-scale", "stopwatch"]],
  ["circular-motion", "Circular Motion", "circular", "Foundation", MECH_ROT_P, [["Centripetal", "a_c = ω²r = v²/r"]], [g("vt", "Angular Speed vs Time", "t", "Time", "s", "omega", "ω", "rad/s"), g("fc", "Centripetal Force vs Time", "t", "Time", "s", "centripetalForce", "F_c", "N", "#DC2626")], ["centripetal-apparatus", "rotating-disc", "stopwatch", "force-sensor"]],
  ["centripetal-force", "Centripetal Force", "centripetal", "Intermediate", MECH_ROT_P, [["Force", "F_c = mω²r"]], [g("fc", "Centripetal Force vs Time", "t", "Time", "s", "centripetalForce", "F_c", "N"), g("wt", "ω vs Time", "t", "Time", "s", "omega", "ω", "rad/s", "#059669")], ["centripetal-apparatus", "force-sensor", "mass-holders", "stopwatch"]],
  ["rotational-motion", "Rotational Motion", "rotation", "Intermediate", MECH_ROT_P, [["Angular Kinematics", "ω = ω₀ + αt"]], [g("wt", "ω vs Time", "t", "Time", "s", "omega", "ω", "rad/s"), g("ke", "Rotational KE vs Time", "t", "Time", "s", "rotationalKE", "KE_rot", "J", "#7C3AED")], ["rotating-disc", "stopwatch", "force-sensor", "meter-scale"]],
  ["moment-of-inertia", "Moment of Inertia", "inertia", "Intermediate", [...MECH_ROT_P, p("shape", "Body Shape", "", 0, 0, 2, 1)], [["Disc", "I = ½MR²"]], [g("wt", "Angular Speed vs Time", "t", "Time", "s", "omega", "ω", "rad/s"), g("lt", "Angular Momentum vs Time", "t", "Time", "s", "angularMomentum", "L", "kg·m²/s", "#059669")], ["rotating-disc", "vernier-calipers", "weighing-balance", "stopwatch"]],
  ["torque", "Torque", "torque", "Intermediate", MECH_ROT_P, [["Newton II (Rot.)", "τ = I·α"]], [g("wt", "Angular Speed vs Time", "t", "Time", "s", "omega", "ω", "rad/s"), g("lt", "Angular Momentum", "t", "Time", "s", "angularMomentum", "L", "kg·m²/s", "#D97706")], ["rotating-disc", "force-sensor", "meter-scale"]],
  ["angular-momentum", "Angular Momentum", "angular_momentum", "Intermediate", MECH_ROT_P, [["Definition", "L = I·ω"]], [g("lt", "L vs Time", "t", "Time", "s", "angularMomentum", "L", "kg·m²/s"), g("ke", "Rotational KE", "t", "Time", "s", "rotationalKE", "KE_rot", "J", "#DC2626")], ["rotating-disc", "centripetal-apparatus", "stopwatch"]],
  ["rolling-motion", "Rolling Motion", "rolling", "Advanced", MECH_ROT_P, [["Rolling Energy", "K = ½mv² + ½Iω²"]], [g("ke", "Rotational KE", "t", "Time", "s", "rotationalKE", "KE_rot", "J"), g("wt", "ω vs Time", "t", "Time", "s", "omega", "ω", "rad/s", "#059669")], ["inclined-plane", "ball-and-ramp", "rotating-disc", "stopwatch"]],
  ["pulley-system", "Pulley System", "pulley", "Foundation", [p("mass", "Mass 1", "kg", 1.5, 0.2, 10, 0.1), p("mass2", "Mass 2", "kg", 2.5, 0.2, 10, 0.1), p("gravity", "Gravity", "m/s²", 9.81, 1.6, 20, 0.05)], [["Atwood Machine", "a = (m₂−m₁)g/(m₁+m₂)"], ["Tension", "T = 2m₁m₂g/(m₁+m₂)"]], [g("vt", "Velocity vs Time", "t", "Time", "s", "velocity", "v", "m/s"), g("xt", "Displacement vs Time", "t", "Time", "s", "displacement", "y", "m", "#059669")], ["pulley-system", "mass-holders", "spring-balance", "stopwatch"]],
  ["work-and-power", "Work and Power", "newton2", "Foundation", MECH_MOTION_P, [["Work", "W = F·x"], ["Power", "P = F·v"]], [g("wt", "Work vs Time", "t", "Time", "s", "work", "Work", "J"), g("pt", "Power vs Time", "t", "Time", "s", "power", "Power", "W", "#D97706")], ["dynamics-track", "trolley", "force-sensor", "motion-sensor"]],
  ["gravitation", "Gravitation", "gravitation", "Intermediate", [p("mass", "Satellite Mass", "kg", 500, 10, 5000, 10), p("orbitRadius", "Orbital Radius", "m", 7000000, 6400000, 42000000, 200000)], [["Universal Law", "F = GMm/r²"], ["Orbital Speed", "v = √(GM/r)"]], [g("ang", "Orbital Angle vs Time", "t", "Time", "s", "angleDeg", "θ", "°")], ["stopwatch", "meter-scale"]],
  ["free-fall", "Free Fall", "free_fall", "Foundation", [p("height", "Drop Height", "m", 20, 2, 80, 1), p("gravity", "Gravity", "m/s²", 9.81, 1.6, 20, 0.05), p("mass", "Mass", "kg", 1.0, 0.1, 10, 0.1)], [["Height", "y = h₀ − ½gt²"]], [g("yt", "Height vs Time", "t", "Time", "s", "height", "y", "m"), g("vt", "Velocity vs Time", "t", "Time", "s", "velocity", "v", "m/s", "#DC2626")], ["pendulum-stand", "stopwatch", "meter-scale", "motion-sensor"]],
  ["terminal-velocity", "Terminal Velocity", "terminal_velocity", "Intermediate", [p("mass", "Mass", "kg", 2.0, 0.2, 20, 0.2), p("dragCoeff", "Drag b", "kg/s", 0.4, 0.05, 4.0, 0.05), p("height", "Drop Height", "m", 40, 10, 100, 5)], [["Terminal", "v_t = mg / b"]], [g("vt", "Speed vs Time", "t", "Time", "s", "velocity", "v", "m/s"), g("at", "Acceleration vs Time", "t", "Time", "s", "acceleration", "a", "m/s²", "#DC2626")], ["beaker-fluid", "stopwatch", "motion-sensor"]],
  ["fluid-pressure", "Fluid Pressure", "fluid_pressure", "Foundation", MECH_FLUID_P, [["Hydrostatic", "P = P₀ + ρgh"]], [g("pt", "Gauge Pressure", "t", "Time", "s", "gaugePressureKPa", "P_gauge", "kPa")], ["beaker-fluid", "meter-scale", "pressure-gauge"]],
  ["archimedes-principle", "Archimedes' Principle", "archimedes", "Foundation", MECH_FLUID_P, [["Buoyant Force", "F_b = ρ_f · V_sub · g"]], [g("bf", "Buoyant Force", "t", "Time", "s", "buoyantForce", "F_b", "N")], ["beaker-fluid", "spring-balance", "mass-holders", "weighing-balance"]],
  ["buoyancy", "Buoyancy", "buoyancy", "Foundation", MECH_FLUID_P, [["Submerged Fraction", "f = ρ_obj / ρ_fluid"]], [g("bf", "Apparent Weight", "t", "Time", "s", "apparentWeight", "W_app", "N")], ["beaker-fluid", "spring-balance", "weighing-balance"]],
  ["bernoullis-principle", "Bernoulli's Principle", "bernoulli", "Intermediate", [p("diameter1", "Wide Diameter", "m", 0.12, 0.04, 0.3, 0.01), p("diameter2", "Narrow Diameter", "m", 0.06, 0.02, 0.2, 0.01), p("flowSpeed", "Inlet Speed v₁", "m/s", 2.0, 0.2, 10, 0.2), p("pressureKPa", "Inlet Pressure", "kPa", 180, 100, 400, 5)], [["Bernoulli", "P₁ + ½ρv₁² = P₂ + ½ρv₂²"]], [g("dp", "Pressure Drop ΔP", "t", "Time", "s", "deltaPKPa", "ΔP", "kPa")], ["beaker-fluid", "pressure-gauge", "meter-scale"]],
  ["viscosity", "Viscosity", "viscosity", "Intermediate", [...MECH_FLUID_P, p("viscosity", "Viscosity η", "Pa·s", 0.05, 0.001, 1.0, 0.01)], [["Stokes Law", "F_d = 6πηrv"]], [g("vt", "Stokes Speed", "t", "Time", "s", "stokesVelocity", "v_t", "m/s")], ["beaker-fluid", "screw-gauge", "stopwatch"]],
  ["surface-tension", "Surface Tension", "surface_tension", "Intermediate", [p("surfaceTension", "Surface Tension γ", "N/m", 0.0728, 0.01, 0.45, 0.005), p("tubeRadiusMm", "Capillary Radius", "mm", 0.5, 0.1, 3.0, 0.05), p("fluidDensity", "Density ρ", "kg/m³", 998, 600, 13600, 20)], [["Capillary Rise", "h = 2γ/(ρgr)"]], [g("ht", "Rise Height", "t", "Time", "s", "capillaryHeightCm", "h", "cm")], ["beaker-fluid", "vernier-calipers", "meter-scale"]],
  ["youngs-modulus", "Young's Modulus", "youngs_modulus", "Intermediate", [p("force", "Load Force", "N", 250, 10, 2000, 10), p("length", "Wire Length", "m", 2.0, 0.5, 5.0, 0.1), p("modulusGPa", "Young's Modulus E", "GPa", 200, 5, 350, 5)], [["Modulus", "E = Stress / Strain = (FL)/(AΔL)"]], [g("dl", "Elongation", "t", "Time", "s", "elongationMm", "ΔL", "mm")], ["screw-gauge", "meter-scale", "mass-holders", "force-sensor"]],
  ["elasticity", "Elasticity", "elasticity", "Foundation", [p("force", "Applied Force", "N", 250, 10, 2000, 10), p("modulusGPa", "Modulus E", "GPa", 110, 5, 350, 5)], [["Hooke (Continuum)", "σ = E·ε"]], [g("st", "Stress (MPa)", "t", "Time", "s", "stress", "σ", "MPa")], ["helical-spring", "screw-gauge", "force-sensor"]],
  ["fluid-flow", "Fluid Flow", "fluid_flow", "Intermediate", [p("diameter1", "Pipe D₁", "m", 0.12, 0.04, 0.3, 0.01), p("diameter2", "Pipe D₂", "m", 0.06, 0.02, 0.2, 0.01), p("flowSpeed", "Speed v₁", "m/s", 2.5, 0.2, 10, 0.2)], [["Continuity", "A₁v₁ = A₂v₂ = Q"]], [g("v2", "Exit Speed v₂", "t", "Time", "s", "v2", "v₂", "m/s")], ["beaker-fluid", "pressure-gauge"]],
];

// B. ELECTRICITY (30)
const ELEC_OHM_P = [p("voltage", "Supply Voltage V", "V", 12, 1, 30, 0.5), p("r1", "Resistance R₁", "Ω", 100, 10, 1000, 10), p("r2", "Resistance R₂", "Ω", 200, 10, 1000, 10)];
const ELEC_ES_P = [p("q1uC", "Charge q₁", "µC", 5, -15, 15, 0.5), p("q2uC", "Charge q₂", "µC", -3, -15, 15, 0.5), p("distance", "Separation r", "m", 0.5, 0.1, 2.5, 0.05)];
const ELEC_RC_P = [p("voltage", "Supply V", "V", 10, 1, 30, 0.5), p("resistance", "Resistance R", "Ω", 1000, 100, 10000, 100), p("capacitanceUf", "Capacitance C", "µF", 470, 50, 4700, 10)];

const ELECTRICITY_SPECS = [
  ["electric-charge", "Electric Charge", "charge", "Foundation", ELEC_ES_P, [["Quantization", "q = n·e"]], [g("f", "Force vs Time", "t", "Time", "s", "forceN", "F", "N")]],
  ["coulombs-law", "Coulomb's Law", "coulomb", "Foundation", ELEC_ES_P, [["Coulomb Force", "F = k_e |q₁q₂| / r²"]], [g("f", "Force", "t", "Time", "s", "forceN", "F", "N")]],
  ["electric-field", "Electric Field", "efield", "Foundation", ELEC_ES_P, [["Field", "E = F/q = k_e Q/r²"]], [g("e", "E-Field at Midpoint", "t", "Time", "s", "eFieldVm", "E", "V/m")]],
  ["electric-potential", "Electric Potential", "epotential", "Intermediate", ELEC_ES_P, [["Potential", "V = k_e Q / r"]], [g("v", "Potential", "t", "Time", "s", "potentialV", "V", "V")]],
  ["electric-potential-difference", "Electric Potential Difference", "epotential_diff", "Foundation", ELEC_ES_P, [["Potential Diff", "ΔV = W/q"]], [g("dv", "ΔV", "t", "Time", "s", "potentialDiffV", "ΔV", "V")]],
  ["electric-field-lines", "Electric Field Lines", "efield_lines", "Foundation", ELEC_ES_P, [["Superposition", "E_net = ΣE_i"]], [g("e", "E-Field", "t", "Time", "s", "eFieldVm", "E", "V/m")]],
  ["capacitor-charging", "Capacitor Charging", "cap_charge", "Intermediate", ELEC_RC_P, [["RC Charging", "V_c(t) = V(1 − e^(−t/RC))"]], [g("vc", "Capacitor Voltage vs Time", "t", "Time", "s", "vCapacitor", "V_c", "V"), g("it", "Current vs Time", "t", "Time", "s", "currentMa", "I", "mA", "#D97706")]],
  ["capacitor-discharging", "Capacitor Discharging", "cap_discharge", "Intermediate", ELEC_RC_P, [["RC Discharge", "V_c(t) = V₀ e^(−t/RC)"]], [g("vc", "Voltage vs Time", "t", "Time", "s", "vCapacitor", "V_c", "V"), g("qc", "Charge vs Time", "t", "Time", "s", "chargeMc", "q", "mC", "#059669")]],
  ["capacitance", "Capacitance", "capacitance", "Foundation", ELEC_RC_P, [["Definition", "C = Q / V"]], [g("vc", "V_c vs Time", "t", "Time", "s", "vCapacitor", "V_c", "V")]],
  ["ohms-law", "Ohm's Law", "ohms", "Foundation", ELEC_OHM_P, [["Ohm's Law", "V = I · R"], ["Power", "P = V · I"]], [g("pt", "Power vs Time", "t", "Time", "s", "power", "P", "W"), g("et", "Energy vs Time", "t", "Time", "s", "energyJ", "E", "J", "#DC2626")]],
  ["resistance", "Resistance", "ohms", "Foundation", ELEC_OHM_P, [["Resistance", "R = V / I"]], [g("it", "Current vs Time", "t", "Time", "s", "current", "I", "A")]],
  ["resistivity", "Resistivity", "resistivity", "Intermediate", [p("length", "Wire Length L", "m", 1.5, 0.2, 8.0, 0.1), p("areaMm2", "Cross-Section A", "mm²", 0.5, 0.1, 5.0, 0.1), p("voltage", "Voltage", "V", 5, 1, 24, 0.5)], [["Resistivity", "R = ρL / A"]], [g("rt", "Resistance", "t", "Time", "s", "resistance", "R", "Ω")]],
  ["series-circuits", "Series Circuits", "series", "Foundation", ELEC_OHM_P, [["Equivalent", "R_eq = R₁ + R₂"]], [g("v1", "V₁ Drop", "t", "Time", "s", "v1", "V₁", "V"), g("v2", "V₂ Drop", "t", "Time", "s", "v2", "V₂", "V", "#059669")]],
  ["parallel-circuits", "Parallel Circuits", "parallel", "Foundation", ELEC_OHM_P, [["Equivalent", "1/R_eq = 1/R₁ + 1/R₂"]], [g("i1", "Branch I₁", "t", "Time", "s", "i1", "I₁", "A"), g("i2", "Branch I₂", "t", "Time", "s", "i2", "I₂", "A", "#D97706")]],
  ["combination-circuits", "Combination Circuits", "combo", "Intermediate", [...ELEC_OHM_P, p("r3", "Resistance R₃", "Ω", 150, 10, 1000, 10)], [["Series–Parallel", "R_eq = R₁ + (R₂‖R₃)"]], [g("pt", "Power vs Time", "t", "Time", "s", "power", "P", "W")]],
  ["kirchhoff-current-law", "Kirchhoff's Current Law", "kcl", "Intermediate", [...ELEC_OHM_P, p("r3", "Resistance R₃", "Ω", 150, 10, 1000, 10)], [["KCL", "ΣI_in = ΣI_out"]], [g("i1", "I₁ vs Time", "t", "Time", "s", "i1", "I₁", "A")]],
  ["kirchhoff-voltage-law", "Kirchhoff's Voltage Law", "kvl", "Intermediate", [...ELEC_OHM_P, p("r3", "Resistance R₃", "Ω", 150, 10, 1000, 10)], [["KVL", "ΣV_loop = 0"]], [g("v1", "V₁ vs Time", "t", "Time", "s", "v1", "V₁", "V")]],
  ["wheatstone-bridge", "Wheatstone Bridge", "wheatstone", "Intermediate", [p("voltage", "Bridge V", "V", 6, 1, 20, 0.5), p("r1", "R₁", "Ω", 100, 10, 500, 10), p("r2", "R₂", "Ω", 200, 10, 500, 10), p("r3", "R₃", "Ω", 150, 10, 500, 10), p("r4", "R₄", "Ω", 300, 10, 500, 10)], [["Balance", "R₁/R₂ = R₃/R₄"]], [g("ig", "Galvanometer Current", "t", "Time", "s", "galvCurrentMa", "I_g", "mA")]],
  ["meter-bridge", "Meter Bridge", "meter_bridge", "Intermediate", [p("voltage", "Source V", "V", 6, 1, 15, 0.5), p("r1", "Known R₁", "Ω", 100, 10, 500, 10), p("r2", "Unknown R₂", "Ω", 200, 10, 500, 10)], [["Balance", "R₂ = R₁ (100−l)/l"]], [g("pos", "Balance Point l", "t", "Time", "s", "wireBalanceCm", "l", "cm")]],
  ["potentiometer", "Potentiometer", "potentiometer", "Intermediate", [p("voltage", "Driver V", "V", 6, 1, 15, 0.5), p("r1", "R₁", "Ω", 100, 10, 500, 10), p("r2", "R₂", "Ω", 150, 10, 500, 10)], [["Potential Gradient", "V_x ∝ l"]], [g("vb", "Bridge Voltage", "t", "Time", "s", "vBridge", "V_b", "V")]],
  ["electrical-power", "Electrical Power", "ohms", "Foundation", ELEC_OHM_P, [["Power", "P = VI = I²R = V²/R"]], [g("pt", "Power vs Time", "t", "Time", "s", "power", "P", "W")]],
  ["joules-law-heating", "Joule's Law of Heating", "ohms", "Foundation", ELEC_OHM_P, [["Joule Heating", "H = I²Rt"]], [g("ht", "Heat Energy vs Time", "t", "Time", "s", "heatJ", "H", "J", "#DC2626")]],
  ["rc-circuits", "RC Circuits", "rc", "Intermediate", ELEC_RC_P, [["Time Constant", "τ = R·C"]], [g("vc", "V_c vs Time", "t", "Time", "s", "vCapacitor", "V_c", "V"), g("it", "Current vs Time", "t", "Time", "s", "currentMa", "I", "mA", "#D97706")]],
  ["rl-circuits", "RL Circuits", "rl", "Intermediate", [p("voltage", "Supply V", "V", 10, 1, 30, 0.5), p("resistance", "Resistance R", "Ω", 50, 5, 500, 5), p("inductanceMh", "Inductance L", "mH", 250, 10, 1500, 10)], [["RL Rise", "I(t) = (V/R)(1 − e^(−Rt/L))"]], [g("it", "Current vs Time", "t", "Time", "s", "currentMa", "I", "mA"), g("vl", "V_L vs Time", "t", "Time", "s", "vInductor", "V_L", "V", "#7C3AED")]],
  ["rlc-circuits", "RLC Circuits", "rlc", "Advanced", [...ELEC_RC_P, p("inductanceMh", "Inductance L", "mH", 150, 10, 1000, 10), p("frequency", "AC Frequency", "Hz", 60, 5, 400, 5)], [["Impedance", "Z = √(R² + (X_L−X_C)²)"]], [g("vi", "Instantaneous V", "t", "Time", "s", "vInst", "V(t)", "V"), g("ii", "Instantaneous I", "t", "Time", "s", "iInst", "I(t)", "A", "#D97706")]],
  ["ac-circuits", "AC Circuits", "ac", "Intermediate", [...ELEC_RC_P, p("frequency", "AC Frequency", "Hz", 50, 5, 250, 5)], [["RMS Power", "P = V_rms I_rms cos φ"]], [g("vi", "AC Voltage", "t", "Time", "s", "vInst", "V(t)", "V")]],
  ["dc-circuits", "DC Circuits", "ohms", "Foundation", ELEC_OHM_P, [["Steady DC", "I = V / R"]], [g("it", "DC Current", "t", "Time", "s", "current", "I", "A")]],
  ["electromotive-force", "Electromotive Force", "ohms", "Foundation", [...ELEC_OHM_P, p("internalR", "Internal r", "Ω", 5, 0, 40, 1)], [["Terminal V", "V = ε − I·r"]], [g("vt", "Terminal Voltage", "t", "Time", "s", "voltage", "V", "V")]],
  ["internal-resistance", "Internal Resistance", "ohms", "Intermediate", [...ELEC_OHM_P, p("internalR", "Internal r", "Ω", 8, 0, 40, 1)], [["Cell Drop", "r = (ε − V)/I"]], [g("vt", "Voltage", "t", "Time", "s", "voltage", "V", "V")]],
  ["electrical-energy", "Electrical Energy", "ohms", "Foundation", ELEC_OHM_P, [["Energy", "E = P · t = VIt"]], [g("et", "Energy vs Time", "t", "Time", "s", "energyJ", "E", "J")]],
];

// C. MAGNETISM (20)
const MAG_BASE_P = [p("current", "Current I", "A", 3.0, 0.2, 15, 0.2), p("turns", "Turns N", "", 200, 20, 1000, 20), p("length", "Length L", "m", 0.25, 0.05, 1.0, 0.05), p("bFieldMt", "External B", "mT", 40, 5, 300, 5)];
const MAGNETISM_SPECS = [
  ["bar-magnet-field", "Magnetic Field of a Bar Magnet", "bar_magnet", "Foundation", [p("dipoleMoment", "Dipole Moment m", "A·m²", 2.5, 0.5, 15, 0.5), p("distance", "Distance r", "m", 0.08, 0.02, 0.4, 0.01)], [["Axial Field", "B = (μ₀/4π)·2m/r³"]], [g("b", "Axial B-Field", "t", "Time", "s", "bAxisMt", "B", "mT")]],
  ["magnetic-field-lines", "Magnetic Field Lines", "field_lines", "Foundation", [p("dipoleMoment", "Dipole Moment", "A·m²", 3.0, 0.5, 15, 0.5), p("distance", "Probe Distance", "m", 0.08, 0.02, 0.4, 0.01)], [["Dipole Field", "∇·B = 0"]], [g("b", "B vs Time", "t", "Time", "s", "bAxisMt", "B", "mT")]],
  ["current-carrying-wire-field", "Magnetic Field Around a Current-Carrying Wire", "wire_field", "Foundation", [p("current", "Current I", "A", 4.0, 0.2, 20, 0.2), p("distance", "Radial r", "m", 0.04, 0.01, 0.3, 0.01)], [["Ampère Law", "B = μ₀I / (2πr)"]], [g("b", "B-Field", "t", "Time", "s", "bFieldMt", "B", "mT")]],
  ["circular-coil-field", "Magnetic Field of a Circular Coil", "coil_field", "Intermediate", [p("current", "Current I", "A", 3.0, 0.2, 15, 0.2), p("turns", "Turns N", "", 100, 10, 500, 10), p("radius", "Radius R", "m", 0.08, 0.02, 0.3, 0.01), p("distance", "Axis x", "m", 0.05, 0, 0.3, 0.01)], [["Biot–Savart", "B = μ₀NIR² / 2(R²+x²)^(3/2)"]], [g("b", "B-Field", "t", "Time", "s", "bFieldMt", "B", "mT")]],
  ["solenoid-field", "Magnetic Field of a Solenoid", "solenoid", "Foundation", MAG_BASE_P, [["Solenoid", "B = μ₀μ_r (N/L) I"]], [g("b", "B-Field", "t", "Time", "s", "bFieldMt", "B", "mT")]],
  ["electromagnets", "Electromagnets", "electromagnet", "Foundation", [...MAG_BASE_P, p("muRelative", "Core μ_r", "", 150, 1, 600, 10)], [["Iron Core", "B = μ_r μ₀ n I"]], [g("b", "Core Field B", "t", "Time", "s", "bFieldMt", "B", "mT")]],
  ["force-current-conductor", "Force on a Current-Carrying Conductor", "conductor_force", "Foundation", [...MAG_BASE_P, p("angleDeg", "Angle θ", "°", 90, 0, 180, 5)], [["Force", "F = BIL sin θ"]], [g("f", "Force F", "t", "Time", "s", "forceN", "F", "N")]],
  ["lorentz-force", "Lorentz Force", "lorentz", "Intermediate", [p("bFieldMt", "Magnetic Field B", "mT", 40, 5, 300, 5), p("speed", "Charge Speed v", "m/s", 1e6, 1e5, 5e6, 1e5), p("angleDeg", "Angle θ", "°", 90, 0, 180, 5)], [["Lorentz", "F = q(v × B)"]], [g("f", "Lorentz Force", "t", "Time", "s", "forceN", "F", "N")]],
  ["charged-particle-magnetic-field", "Motion of a Charged Particle in a Magnetic Field", "charged_particle", "Intermediate", [p("bFieldMt", "Magnetic Field B", "mT", 25, 2, 200, 2), p("speed", "Electron Speed v", "m/s", 2e6, 2e5, 8e6, 2e5)], [["Cyclotron Radius", "r = mv / (qB)"]], [g("r", "Cyclotron Radius", "t", "Time", "s", "cyclotronRadiusMm", "r", "mm")]],
  ["magnetic-flux", "Magnetic Flux", "flux", "Foundation", [...MAG_BASE_P, p("frequency", "Rotation f", "Hz", 4, 0.5, 20, 0.5)], [["Flux", "Φ = N B A cos(ωt)"]], [g("fl", "Flux vs Time", "t", "Time", "s", "fluxMwb", "Φ", "mWb")]],
  ["faradays-law", "Faraday's Law", "faraday", "Intermediate", [...MAG_BASE_P, p("frequency", "Speed f", "Hz", 5, 0.5, 30, 0.5)], [["Faraday", "ε = −N dΦ/dt"]], [g("emf", "Induced EMF vs Time", "t", "Time", "s", "inducedEmfV", "ε", "V", "#7C3AED")]],
  ["lenzs-law", "Lenz's Law", "lenz", "Intermediate", [...MAG_BASE_P, p("frequency", "Speed f", "Hz", 5, 0.5, 30, 0.5)], [["Lenz Opposition", "ε = −N dΦ/dt"]], [g("emf", "EMF vs Time", "t", "Time", "s", "inducedEmfV", "ε", "V", "#DC2626")]],
  ["electromagnetic-induction", "Electromagnetic Induction", "induction", "Intermediate", [...MAG_BASE_P, p("frequency", "Frequency", "Hz", 5, 0.5, 30, 0.5)], [["Induction", "ε(t) = NBAω sin(ωt)"]], [g("emf", "EMF vs Time", "t", "Time", "s", "inducedEmfV", "ε", "V"), g("fl", "Flux vs Time", "t", "Time", "s", "fluxMwb", "Φ", "mWb", "#059669")]],
  ["eddy-currents", "Eddy Currents", "eddy", "Intermediate", [...MAG_BASE_P, p("frequency", "Frequency", "Hz", 10, 1, 50, 1)], [["Loss", "P_eddy ∝ B² f²"]], [g("emf", "Induced EMF", "t", "Time", "s", "inducedEmfV", "ε", "V")]],
  ["self-induction", "Self-Induction", "self_induction", "Intermediate", MAG_BASE_P, [["Inductance", "L = μ₀N²A / l"]], [g("emf", "Back EMF", "t", "Time", "s", "inducedEmfV", "ε", "V")]],
  ["mutual-induction", "Mutual Induction", "mutual_induction", "Intermediate", MAG_BASE_P, [["Mutual", "ε₂ = −M dI₁/dt"]], [g("emf", "Secondary EMF", "t", "Time", "s", "inducedEmfV", "ε₂", "V")]],
  ["transformer", "Transformer", "transformer", "Foundation", [p("voltage", "Primary V_p", "V", 12, 1, 240, 1), p("nPrimary", "Primary Turns N_p", "", 200, 20, 1000, 20), p("nSecondary", "Secondary Turns N_s", "", 600, 20, 1500, 20), p("frequency", "AC Frequency", "Hz", 50, 10, 200, 5)], [["Turns Ratio", "V_s / V_p = N_s / N_p"]], [g("vi", "Primary AC Waveform", "t", "Time", "s", "vInstant", "V(t)", "V")]],
  ["ac-generator", "AC Generator", "ac_generator", "Intermediate", [...MAG_BASE_P, p("frequency", "Shaft Speed f", "Hz", 6, 0.5, 30, 0.5)], [["EMF", "ε(t) = NBAω sin(ωt)"]], [g("emf", "Output EMF vs Time", "t", "Time", "s", "inducedEmfV", "ε", "V"), g("fl", "Flux vs Time", "t", "Time", "s", "fluxMwb", "Φ", "mWb", "#059669")]],
  ["dc-motor", "DC Motor", "dc_motor", "Intermediate", [...MAG_BASE_P, p("frequency", "Spin Speed", "Hz", 5, 0.5, 25, 0.5)], [["Armature Torque", "τ = NIAB sin θ"]], [g("tq", "Torque vs Time", "t", "Time", "s", "torqueNm", "τ", "N·m")]],
  ["magnetic-dipole", "Magnetic Dipole", "dipole", "Intermediate", [p("dipoleMoment", "Dipole Moment m", "A·m²", 3.0, 0.5, 15, 0.5), p("bFieldMt", "External B", "mT", 45, 5, 300, 5), p("distance", "Distance r", "m", 0.08, 0.02, 0.4, 0.01)], [["Dipole Torque", "τ = m × B"]], [g("b", "Axial B", "t", "Time", "s", "bAxisMt", "B", "mT")]],
];

// D. OPTICS (28)
const OPT_LENS_P = [p("focalLength", "Focal Length |f|", "m", 0.25, 0.08, 1.0, 0.02), p("objectDistance", "Object Distance d_o", "m", 0.55, 0.1, 2.0, 0.02), p("objectHeight", "Object Height h_o", "m", 0.12, 0.03, 0.3, 0.01), p("wavelengthNm", "Wavelength λ", "nm", 550, 400, 700, 5)];
const OPT_RAY_P = [p("incidenceDeg", "Incidence Angle θ_i", "°", 38, 2, 85, 1), p("n1", "Medium n₁", "", 1.0, 1.0, 2.2, 0.02), p("n2", "Medium n₂", "", 1.52, 1.0, 2.2, 0.02), p("wavelengthNm", "Wavelength λ", "nm", 532, 400, 700, 5)];
const OPT_WAVE_P = [p("wavelengthNm", "Wavelength λ", "nm", 532, 400, 700, 5), p("slitSpacingMm", "Slit Spacing d", "mm", 0.4, 0.08, 1.5, 0.02), p("slitWidthMm", "Slit Width a", "mm", 0.1, 0.02, 0.5, 0.01), p("screenDistance", "Screen Distance D", "m", 1.2, 0.4, 3.0, 0.1)];

const OPTICS_SPECS = [
  ["reflection-of-light", "Reflection of Light", "reflection", "Foundation", OPT_RAY_P.slice(0, 1).concat([p("wavelengthNm", "Wavelength λ", "nm", 550, 400, 700, 5)]), [["Reflection", "θ_i = θ_r"]], [g("d", "Deviation Angle", "t", "Time", "s", "deviationDeg", "δ", "°")]],
  ["laws-of-reflection", "Laws of Reflection", "laws_reflection", "Foundation", OPT_RAY_P.slice(0, 1), [["Law", "θ_r = θ_i"]], [g("r", "Reflection Angle", "t", "Time", "s", "reflectionDeg", "θ_r", "°")]],
  ["refraction-of-light", "Refraction of Light", "refraction", "Foundation", OPT_RAY_P, [["Snell", "n₁ sin θ₁ = n₂ sin θ₂"]], [g("r", "Refraction Angle", "t", "Time", "s", "refractionDeg", "θ_r", "°")]],
  ["snells-law", "Snell's Law", "snell", "Foundation", OPT_RAY_P, [["Snell's Law", "n₁ sin θ_i = n₂ sin θ_r"]], [g("r", "Refraction Angle", "t", "Time", "s", "refractionDeg", "θ_r", "°")]],
  ["total-internal-reflection", "Total Internal Reflection", "tir", "Intermediate", [p("incidenceDeg", "Incidence Angle", "°", 48, 5, 85, 1), p("n1", "Dense n₁", "", 1.52, 1.2, 2.4, 0.02), p("n2", "Less Dense n₂", "", 1.0, 1.0, 1.6, 0.02)], [["Critical Angle", "sin θ_c = n₂/n₁"]], [g("c", "Critical Angle", "t", "Time", "s", "criticalAngleDeg", "θ_c", "°")]],
  ["critical-angle", "Critical Angle", "critical_angle", "Foundation", [p("incidenceDeg", "Angle θ_i", "°", 42, 5, 85, 1), p("n1", "Medium n₁", "", 1.52, 1.2, 2.4, 0.02), p("n2", "Medium n₂", "", 1.0, 1.0, 1.5, 0.02)], [["Critical", "θ_c = arcsin(n₂/n₁)"]], [g("c", "θ_c", "t", "Time", "s", "criticalAngleDeg", "θ_c", "°")]],
  ["convex-lens", "Convex Lens", "convex_lens", "Foundation", OPT_LENS_P, [["Thin Lens", "1/f = 1/d_o + 1/d_i"], ["Magnification", "M = −d_i/d_o"]], [g("di", "Image Distance d_i", "t", "Time", "s", "imageDistanceCm", "d_i", "cm")]],
  ["concave-lens", "Concave Lens", "concave_lens", "Foundation", OPT_LENS_P, [["Diverging Lens", "1/(−f) = 1/d_o + 1/d_i"]], [g("di", "Image Distance d_i", "t", "Time", "s", "imageDistanceCm", "d_i", "cm")]],
  ["convex-mirror", "Convex Mirror", "convex_mirror", "Foundation", OPT_LENS_P, [["Mirror Formula", "1/f = 1/d_o + 1/d_i (f<0)"]], [g("di", "Image Distance", "t", "Time", "s", "imageDistanceCm", "d_i", "cm")]],
  ["concave-mirror", "Concave Mirror", "concave_mirror", "Foundation", OPT_LENS_P, [["Mirror Formula", "1/f = 1/d_o + 1/d_i"]], [g("di", "Image Distance", "t", "Time", "s", "imageDistanceCm", "d_i", "cm")]],
  ["lens-formula", "Lens Formula", "convex_lens", "Foundation", OPT_LENS_P, [["Gaussian", "1/f = 1/d_o + 1/d_i"]], [g("m", "Magnification", "t", "Time", "s", "magnification", "M", "×")]],
  ["mirror-formula", "Mirror Formula", "concave_mirror", "Foundation", OPT_LENS_P, [["Mirror", "1/f = 1/v + 1/u"]], [g("m", "Magnification", "t", "Time", "s", "magnification", "M", "×")]],
  ["magnification", "Magnification", "convex_lens", "Foundation", OPT_LENS_P, [["Lateral", "M = h_i / h_o = −d_i / d_o"]], [g("m", "Magnification", "t", "Time", "s", "magnification", "M", "×")]],
  ["prism-dispersion", "Prism and Dispersion", "prism", "Intermediate", [p("apexDeg", "Apex Angle A", "°", 60, 30, 75, 1), p("incidenceDeg", "Incidence θ_i", "°", 48, 15, 80, 1), p("wavelengthNm", "Wavelength λ", "nm", 540, 400, 700, 5)], [["Deviation", "δ = i + e − A"]], [g("dev", "Deviation", "t", "Time", "s", "deviationDeg", "δ", "°")]],
  ["spectrum-formation", "Spectrum Formation", "spectrum", "Intermediate", [p("apexDeg", "Apex Angle A", "°", 60, 30, 75, 1), p("wavelengthNm", "Wavelength λ", "nm", 480, 400, 700, 5)], [["Cauchy Dispersion", "n(λ) = A + B/λ²"]], [g("n", "Refractive Index", "t", "Time", "s", "refractiveIndex", "n", "")]],
  ["youngs-double-slit", "Young's Double Slit Experiment", "double_slit", "Intermediate", OPT_WAVE_P, [["Fringe Width", "β = λD / d"]], [g("fr", "Fringe Width", "t", "Time", "s", "fringeWidthMm", "β", "mm")]],
  ["interference-of-light", "Interference of Light", "interference", "Intermediate", OPT_WAVE_P, [["Path Diff", "Δ = d sin θ = mλ"]], [g("fr", "Fringe Width", "t", "Time", "s", "fringeWidthMm", "β", "mm")]],
  ["diffraction-of-light", "Diffraction of Light", "diffraction", "Intermediate", OPT_WAVE_P, [["Minima", "a sin θ = mλ"]], [g("fm", "First Minimum", "t", "Time", "s", "firstMinimumMm", "y₁", "mm")]],
  ["single-slit-diffraction", "Single Slit Diffraction", "single_slit", "Intermediate", OPT_WAVE_P, [["Single Slit", "y₁ = λD / a"]], [g("fm", "First Minimum", "t", "Time", "s", "firstMinimumMm", "y₁", "mm")]],
  ["diffraction-grating", "Diffraction Grating", "grating", "Advanced", [p("wavelengthNm", "Wavelength λ", "nm", 589, 400, 700, 5), p("linesPerMm", "Lines/mm", "lines/mm", 500, 100, 1200, 50)], [["Grating Eq.", "d sin θ = mλ"]], [g("ga", "1st Order Angle", "t", "Time", "s", "gratingAngleDeg", "θ₁", "°")]],
  ["polarization", "Polarization", "polarization", "Intermediate", [p("intensity", "Input Intensity I₀", "W/m²", 100, 10, 500, 10), p("analyzerDeg", "Analyzer Angle θ", "°", 45, 0, 180, 5)], [["Malus Law", "I = I₀ cos²θ"]], [g("io", "Transmitted Intensity", "t", "Time", "s", "intensityOut", "I", "W/m²")]],
  ["malus-law", "Malus's Law", "malus", "Foundation", [p("intensity", "I₀", "W/m²", 100, 10, 500, 10), p("analyzerDeg", "Angle θ", "°", 30, 0, 180, 5)], [["Malus", "I = I₀ cos²θ"]], [g("io", "Intensity I", "t", "Time", "s", "intensityOut", "I", "W/m²")]],
  ["brewsters-law", "Brewster's Law", "brewster", "Advanced", OPT_RAY_P, [["Brewster", "tan θ_B = n₂ / n₁"]], [g("b", "Brewster Angle", "t", "Time", "s", "brewsterAngleDeg", "θ_B", "°")]],
  ["optical-fiber", "Optical Fiber", "optical_fiber", "Intermediate", [p("incidenceDeg", "Core Angle", "°", 68, 20, 88, 1), p("n1", "Core n₁", "", 1.48, 1.3, 1.8, 0.01), p("n2", "Cladding n₂", "", 1.42, 1.0, 1.6, 0.01)], [["TIR Condition", "θ > arcsin(n₂/n₁)"]], [g("c", "Critical Angle", "t", "Time", "s", "criticalAngleDeg", "θ_c", "°")]],
  ["microscope", "Compound Microscope", "microscope", "Intermediate", OPT_LENS_P, [["Total Mag.", "M ≈ (L/f_o)(D/f_e)"]], [g("mg", "Gain", "t", "Time", "s", "opticalGain", "M", "×")]],
  ["telescope", "Astronomical Telescope", "telescope", "Intermediate", OPT_LENS_P, [["Angular Mag.", "M = f_o / f_e"]], [g("mg", "Gain", "t", "Time", "s", "opticalGain", "M", "×")]],
  ["spectrometer", "Spectrometer", "spectrometer", "Advanced", [p("apexDeg", "Prism Angle A", "°", 60, 30, 75, 1), p("wavelengthNm", "Wavelength λ", "nm", 589, 400, 700, 5)], [["Min Deviation", "n = sin((A+δ_m)/2)/sin(A/2)"]], [g("md", "Min Deviation", "t", "Time", "s", "minDeviationDeg", "δ_m", "°")]],
  ["newtons-rings", "Newton's Rings", "newtons_rings", "Advanced", [p("wavelengthNm", "Wavelength λ", "nm", 589, 400, 700, 5), p("radiusCurvature", "Lens R", "m", 1.0, 0.3, 3.0, 0.1)], [["Ring Radius", "r_m = √(mλR)"]], [g("rr", "3rd Ring Radius", "t", "Time", "s", "newtonRing3Mm", "r₃", "mm")]],
];

export const EXPERIMENTS_PART_1 = [
  ...MECHANICS_SPECS.map(([id, title, solverKey, difficulty, params, equations, graphs, eq], i) =>
    makeExp({
      id, categoryId: "mechanics", number: i + 1, title, solverKey, difficulty, params, equations, graphs,
      summary: `Interactive 3D Mechanics simulation of ${title} powered by real-time SI physics calculations.`,
      equipment: eq || ["pendulum-stand", "meter-scale", "stopwatch"],
      instruments: ["stopwatch", "meter-scale", "force-sensor"],
      featured: ["projectile-motion", "simple-pendulum", "hookes-law", "elastic-collision", "inclined-plane"].includes(id),
    })
  ),
  ...ELECTRICITY_SPECS.map(([id, title, solverKey, difficulty, params, equations, graphs], i) =>
    makeExp({
      id, categoryId: "electricity", number: i + 1, title, solverKey, difficulty, params, equations, graphs,
      summary: `Interactive 3D Electricity simulation of ${title} with real-time meters, electron flow, and live curves.`,
      equipment: ["dc-power-supply", "resistor", "ammeter", "voltmeter", "connecting-wires"],
      instruments: ["ammeter", "voltmeter", "multimeter"],
      featured: ["ohms-law", "capacitor-charging", "wheatstone-bridge", "rlc-circuits"].includes(id),
    })
  ),
  ...MAGNETISM_SPECS.map(([id, title, solverKey, difficulty, params, equations, graphs], i) =>
    makeExp({
      id, categoryId: "magnetism", number: i + 1, title, solverKey, difficulty, params, equations, graphs,
      summary: `Interactive 3D Magnetism simulation of ${title} with live flux density, field lines, and induction readouts.`,
      equipment: ["bar-magnet", "solenoid", "compass", "mag-field-sensor", "galvanometer"],
      instruments: ["magnetic-sensor", "galvanometer", "voltmeter"],
      featured: ["solenoid-field", "faradays-law", "transformer", "ac-generator"].includes(id),
    })
  ),
  ...OPTICS_SPECS.map(([id, title, solverKey, difficulty, params, equations, graphs], i) =>
    makeExp({
      id, categoryId: "optics", number: i + 1, title, solverKey, difficulty, params, equations, graphs,
      summary: `Interactive 3D Optics simulation of ${title} with wavelength-accurate ray tracing and fringe visualization.`,
      equipment: ["optical-bench", "convex-lens", "laser-source", "screen", "glass-prism"],
      instruments: ["meter-scale", "light-meter"],
      featured: ["convex-lens", "snells-law", "prism-dispersion", "youngs-double-slit", "malus-law"].includes(id),
    })
  ),
];
