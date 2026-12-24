/**
 * University physics-laboratory experiments (the 56 named in the Physics Lab v2 specification).
 * Each one is backed by a browser simulation from backend/science: metadata.simId and simMode tell the Physics Lab page
 * which simulation to open and in which mode. They are seeded next to the 209 catalogue experiments and placed in
 * the existing branches, plus two new branches (Laser Optics, Solid State Physics).
 */
import { SIMULATIONS } from "../../science/catalog.js";
import { PHYSICS_EXPERIMENTS } from "./experiments.js";

export const PHYSICS_LAB_EXTRA_CATEGORIES = [
  {
    id: "laser-optics", name: "Laser Optics Lab", slug: "laser-optics",
    description: "Michelson interferometry, Newton's rings, Gaussian beam divergence, Brewster's angle and optical-fibre numerical aperture.",
    iconKey: "sun", accentColor: "#DC2626", workstationKey: "optics-station", displayOrder: 9,
  },
  {
    id: "solid-state", name: "Solid State Physics Lab", slug: "solid-state",
    description: "Zener diodes, thermistors, four-probe resistivity, the Hall effect, B–H curves, Cornu's method and crystal structures.",
    iconKey: "cpu", accentColor: "#0F766E", workstationKey: "electronics-station", displayOrder: 10,
  },
];

// [id, title, category, simId, simMode?]
const LIST = [
  // A. Heat and thermodynamics
  ["lab-thermal-radiation", "Thermal Radiation: Emission and Absorption", "thermodynamics", "heat-transfer", "radiation"],
  ["lab-thermal-conduction", "Thermal Conduction along a Bar", "thermodynamics", "heat-transfer", "conduction"],
  ["lab-natural-convection", "Natural Convection: Heat-Transfer Coefficient", "thermodynamics", "natural-convection"],
  ["lab-phase-change", "Phase Change: Heating and Cooling Curves", "thermodynamics", "heating-cooling"],
  ["lab-stefan-blackbody", "Black-Body Radiation and Stefan's Constant", "thermodynamics", "stefan-blackbody"],
  ["lab-newton-cooling", "Newton's Law of Cooling", "thermodynamics", "newton-cooling"],
  ["lab-lees-disc", "Lee's Disc: Thermal Conductivity of a Bad Conductor", "thermodynamics", "lees-disc"],
  ["lab-thermocouple", "Thermocouple: Seebeck emf and Calibration", "thermodynamics", "thermocouple-seebeck"],
  // B. Electricity and magnetism
  ["lab-tangent-galvanometer", "Tangent Galvanometer: Reduction Factor and B_H", "magnetism", "coil-magnetometer", "tangent"],
  ["lab-coil-axis-field", "Magnetic Field along the Axis of a Circular Coil", "magnetism", "coil-magnetometer", "axis"],
  ["lab-deflection-magnetometer", "Deflection Magnetometer: Tan A and Tan B Positions", "magnetism", "deflection-magnetometer"],
  ["lab-van-de-graaff", "Van de Graaff Generator", "electricity", "van-de-graaff"],
  ["lab-barkhausen", "Barkhausen Effect", "magnetism", "magnetic-hysteresis", "barkhausen"],
  ["lab-tcr", "Temperature Coefficient of Resistance", "electricity", "tcr-resistance"],
  ["lab-anderson-bridge", "Anderson's Bridge: Self-Inductance", "electricity", "anderson-bridge"],
  ["lab-quincke", "Quincke's Method: Magnetic Susceptibility", "magnetism", "quincke-method"],
  // C. Harmonic motion and waves
  ["lab-astable", "Astable Multivibrator", "electronics", "astable-multivibrator"],
  ["lab-melde", "Melde's Experiment", "waves", "melde-string"],
  ["lab-kundt", "Kundt's Tube: Speed of Sound", "waves", "kundt-tube"],
  ["lab-ultrasonic", "Ultrasonic Interferometer: Velocity in Liquids", "waves", "ultrasonic-interferometer"],
  ["lab-doppler", "Doppler Effect", "waves", "interference-doppler", "doppler"],
  ["lab-ac-sonometer", "AC Sonometer: Frequency of the Mains", "waves", "ac-sonometer"],
  ["lab-colpitts", "Colpitts Oscillator", "electronics", "lc-oscillators", "colpitts"],
  ["lab-hartley", "Hartley Oscillator", "electronics", "lc-oscillators", "hartley"],
  // D. Modern physics
  ["lab-franck-hertz", "Franck–Hertz Experiment", "modern", "franck-hertz"],
  ["lab-soldering", "Soldering: Heat, Wetting and Joint Quality", "electronics", "soldering"],
  ["lab-solar-panel", "Solar Panel: I–V Characteristics and Maximum Power", "modern", "solar-panel"],
  ["lab-photoelectric", "Photoelectric Effect", "modern", "photoelectric-effect"],
  ["lab-planck-led", "Planck's Constant using LEDs", "modern", "planck-led"],
  ["lab-abbe-refractometer", "Abbe's Refractometer", "optics", "abbe-refractometer"],
  ["lab-emission-spectra", "Emission Spectra with a Grating Spectrometer", "modern", "emission-spectra"],
  ["lab-millikan", "Millikan's Oil-Drop Experiment", "modern", "millikan-oil-drop"],
  ["lab-hysteresis", "Magnetic Hysteresis Loop", "magnetism", "magnetic-hysteresis", "loop"],
  // E. Laser optics
  ["lab-michelson-plate", "Michelson Interferometer: Refractive Index of a Glass Plate", "laser-optics", "michelson-interferometer", "plate"],
  ["lab-newtons-rings-liquid", "Newton's Rings: Refractive Index of a Liquid", "laser-optics", "newtons-rings", "liquid"],
  ["lab-michelson-wavelength", "Michelson Interferometer: Wavelength of a Laser", "laser-optics", "michelson-interferometer", "wavelength"],
  ["lab-laser-divergence", "Laser Beam Divergence and Spot Size", "laser-optics", "laser-divergence"],
  ["lab-newtons-rings-wavelength", "Newton's Rings: Wavelength of Sodium Light", "laser-optics", "newtons-rings", "wavelength"],
  ["lab-brewster", "Brewster's Angle", "laser-optics", "brewster-angle"],
  ["lab-fibre-na", "Numerical Aperture of an Optical Fibre", "laser-optics", "fibre-na"],
  // F. Mechanics
  ["lab-flywheel-torque", "Flywheel: Torque and Angular Acceleration", "mechanics", "flywheel", "torque"],
  ["lab-torsional-liquids", "Torsional Oscillations in Different Liquids", "mechanics", "torsion-pendulum"],
  ["lab-flywheel-inertia", "Flywheel: Moment of Inertia", "mechanics", "flywheel", "inertia"],
  ["lab-newton-second-law", "Newton's Second Law of Motion", "mechanics", "forces-newton"],
  ["lab-ballistic-pendulum", "Ballistic Pendulum", "mechanics", "ballistic-pendulum"],
  ["lab-collision-balls", "Collision Balls (Newton's Cradle)", "mechanics", "newtons-cradle"],
  ["lab-projectile", "Projectile Motion", "mechanics", "projectile-motion"],
  ["lab-elastic-inelastic", "Elastic and Inelastic Collisions", "mechanics", "collisions-momentum"],
  // G. Solid state
  ["lab-zener-characteristics", "Zener Diode Characteristics", "solid-state", "zener-diode", "characteristics"],
  ["lab-thermistor", "Thermistor: Temperature Characteristics", "solid-state", "thermistor"],
  ["lab-four-probe", "Four-Probe Method: Resistivity and Band Gap", "solid-state", "four-probe"],
  ["lab-bh-curve", "B–H Curve of a Ferromagnetic Material", "solid-state", "magnetic-hysteresis", "loop"],
  ["lab-hall-effect", "Hall Effect", "solid-state", "hall-effect"],
  ["lab-cornu", "Cornu's Method: Elastic Constants", "solid-state", "cornu-method"],
  ["lab-zener-regulator", "Zener Diode Voltage Regulator", "solid-state", "zener-diode", "regulator"],
  ["lab-crystal-structure", "Crystal Structure and Miller Planes", "solid-state", "crystal-structure"],
];

const MODEL = { exact: "EXACT_ANALYTICAL", numerical: "NUMERICAL_INTEGRATION" };
const clip = (s, n) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s || "");

const nextNumber = (() => {
  const max = new Map();
  for (const e of PHYSICS_EXPERIMENTS) max.set(e.categoryId, Math.max(max.get(e.categoryId) || 0, e.number || 0));
  return (cat) => { const n = (max.get(cat) || 0) + 1; max.set(cat, n); return n; };
})();

function build([id, title, categoryId, simId, simMode]) {
  const def = SIMULATIONS.find((s) => s.id === simId);
  if (!def) throw new Error(`Physics lab experiment ${id}: unknown simulation ${simId}`);
  return {
    id, categoryId, number: nextNumber(categoryId), slug: id, title,
    summary: clip(def.summary, 500),
    difficulty: "Advanced",
    engineKey: categoryId, solverKey: "science-sim", sceneKey: "science-sim",
    modelType: MODEL[def.modelType] || "CONCEPTUAL_MODEL",
    durationMinutes: 45, status: "PUBLISHED", isFeatured: false,
    simId, simMode: simMode || null,
    equipment: [], // the 3D apparatus is built by the simulation itself
    instruments: def.apparatus || [],
    params: (def.params || []).map((q) => ({ key: q.key, label: q.label, unit: q.unit || "", inputType: "slider", defaultValue: q.default, minValue: q.min, maxValue: q.max, stepValue: q.step })),
    equations: (def.equations || []).map((e) => [e.name, e.expr]),
    graphs: [],
    steps: (def.instructions || []).map((t, i) => ({ title: `Step ${i + 1}`, instruction: t })),
    theory: {
      introduction: def.summary,
      objective: `Perform the ${title} experiment in the 3D laboratory, record observations and calculate the result.`,
      theoryText: def.principle || def.summary,
      physicalLaws: def.covers || [title],
      setupDescription: `Apparatus: ${(def.apparatus || []).join(", ")}.`,
      measurementInstructions: `Measurements: ${(def.measurements || []).join(", ")}.`,
      modelCaveats: def.limitations || "",
    },
  };
}

export const PHYSICS_LAB_EXPERIMENTS = LIST.map(build);
