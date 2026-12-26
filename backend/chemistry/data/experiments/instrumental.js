import { experiment, vessel, add, read, scan, calibrate, step, q, calc } from "./dsl.js";

const absorb = (label, wavelength) => read("spectro", label, { wavelength });
const STANDARDS = [["Std 1", 0.5], ["Std 2", 1], ["Std 3", 1.5], ["Std 4", 2]];
const KCL = [["KCl 0.010 M", 0.01], ["KCl 0.050 M", 0.05], ["KCl 0.10 M", 0.1]];
const molar = (label, c) => ["div", ["read", "conductivity", label], c];
/** S cm2/mol from mS/cm and mol/L: Lambda = kappa(mS/cm) / c. */

export default [
  experiment(35, "beer-lambert", "instrumental", "Beer–Lambert Law", {
    minutes: 30, refs: ["HARRIS", "VOGEL_Q"],
    objective: "Make a calibration graph for potassium permanganate and use it to find an unknown concentration.",
    theory: ["Absorbance is proportional to concentration and path length: A = ε c l.", "A calibration graph of A against c is a straight line through the origin. Its slope is ε when l = 1 cm.", "Measurements are made at the wavelength of maximum absorption, 525 nm, where they are most sensitive."],
    equations: ["A = ε c l", "A = −log₁₀ T"],
    chemicals: ["kmno4", "unknown-kmno4"], equipment: ["beaker100", "spectrophotometer", "pipette"], safety: ["Permanganate stains skin and clothing."],
    unknowns: [{ id: "unknown-kmno4", name: "Unknown permanganate solution", base: "kmno4", min: 0.00006, max: 0.00018, step: 0.000004 }],
    setup: [...STANDARDS.map(([l]) => vessel("beaker100", l)), vessel("beaker100", "Unknown")],
    steps: [
      step("Put 20 mL of 0.50, 1.00, 1.50 and 2.00 × 10⁻⁴ M potassium permanganate in the standard beakers.", STANDARDS.map(([l, c]) => add(l, "kmno4", 20, "mL", c * 1e-4, "solution"))),
      step("Read the absorbance of each standard at 525 nm.", STANDARDS.map(([l]) => absorb(l, 525))),
      step("Put 20 mL of the unknown in its beaker and read its absorbance at 525 nm.", [add("Unknown", "unknown-kmno4", 20), absorb("Unknown", 525)]),
    ],
    table: { title: "Absorbance", instruments: ["spectro"] },
    graph: { title: "Calibration graph", instrument: "spectro", x: "component", component: "MnO4", y: "value", wavelength: 525, xLabel: "[MnO₄⁻] (mol/L)", yLabel: "Absorbance", fit: "line" },
    calculations: [
      calc("eps", "Molar absorptivity ε at 525 nm", "L mol⁻¹ cm⁻¹", ["div", ["read", "spectro", "Std 4"], 0.0002], 3),
      calc("c", "Concentration of the unknown", "mol/L", ["unk", "unknown-kmno4"], 3, "Type powers of ten as 1.2e-4."),
      calc("t", "Percentage transmittance of the unknown", "%", ["mul", 100, ["exp10", ["neg", ["read", "spectro", "Unknown"]]]], 3),
    ],
    expected: "The graph is linear with a slope of about 2400 L mol⁻¹ cm⁻¹.",
    conclusion: "Report the unknown concentration and state the range in which your calibration is valid.",
    questions: [
      q("An absorbance of 1 means that the sample transmits", ["1%", "10%", "50%", "90%"], 1, "T = 10⁻¹."),
      q("Doubling the path length makes the absorbance", ["half", "the same", "double", "four times"], 2, "A is proportional to l."),
      q("At very high concentration the graph may curve because", ["ε changes and stray light matters", "the lamp fails", "c becomes negative", "the cuvette dissolves"], 0, "Beer's law is a limiting law."),
    ],
  }),

  experiment(36, "uv-vis", "instrumental", "UV–Visible Spectroscopy", {
    minutes: 25, refs: ["HARRIS", "CRC"], accuracy: "approximate",
    objective: "Record visible spectra of coloured ions and relate the absorption maximum to the colour seen.",
    theory: ["A spectrum shows absorbance against wavelength. Each coloured species has characteristic bands.", "Intense bands (ε in the thousands), as in MnO₄⁻ and Cr₂O₇²⁻, come from charge transfer. Weak bands (ε below about 50) are d–d transitions.", "The solution shows the complementary colour of the light it absorbs. The spectra in this simulation are Gaussian fits to published maxima."],
    equations: ["E = h c / λ", "A = ε c l"],
    chemicals: ["kmno4", "k2cr2o7", "niso4", "cocl2"], equipment: ["beaker100", "spectrophotometer"], safety: ["Chromium(VI), nickel and cobalt salts are carcinogenic. Handle in the simulation only."],
    setup: ["Permanganate", "Dichromate", "Nickel", "Cobalt"].map((l) => vessel("beaker100", l)),
    steps: [
      step("Permanganate: 20 mL of 2.0 × 10⁻⁴ M. Scan the spectrum.", [add("Permanganate", "kmno4", 20, "mL", 0.0002, "solution"), scan("Permanganate")]),
      step("Dichromate: 20 mL of 5.0 × 10⁻⁴ M. Scan the spectrum.", [add("Dichromate", "k2cr2o7", 20, "mL", 0.0005), scan("Dichromate")]),
      step("Nickel(II): 20 mL of 0.10 M nickel(II) sulfate. Scan the spectrum.", [add("Nickel", "niso4", 20, "mL", 0.1), scan("Nickel")]),
      step("Cobalt(II): 20 mL of 0.10 M cobalt(II) chloride. Scan the spectrum.", [add("Cobalt", "cocl2", 20, "mL", 0.1), scan("Cobalt")]),
      step("Record the colour of each solution.", ["Permanganate", "Dichromate", "Nickel", "Cobalt"].map((l) => read("observe", l))),
    ],
    table: { title: "Absorption maxima", instruments: ["scan", "observe"] },
    calculations: [
      calc("mn", "λ(max) of permanganate", "nm", ["read", "scan", "Permanganate"], 1.5),
      calc("co", "λ(max) of cobalt(II)", "nm", ["read", "scan", "Cobalt"], 1.5),
      calc("e", "Molar absorptivity of cobalt(II) at its maximum", "L mol⁻¹ cm⁻¹", 4.8, 5),
    ],
    expected: "Permanganate absorbs green light near 525 nm and looks purple. Nickel absorbs violet and red and looks green.",
    conclusion: "Explain why the permanganate solution can be 500 times more dilute than the cobalt solution and still look strongly coloured.",
    questions: [
      q("A solution that absorbs at 525 nm looks", ["green", "purple", "yellow", "colourless"], 1, "Red and blue light pass through."),
      q("Which solution has the most intense band per mole?", ["Co²⁺", "Ni²⁺", "MnO₄⁻", "Na⁺"], 2, "Charge-transfer bands are strong."),
      q("Quartz cuvettes are needed below about 350 nm because glass", ["melts", "absorbs ultraviolet light", "is coloured", "reacts"], 1, "Ordinary glass is opaque in the UV."),
    ],
  }),

  experiment(37, "spectrophotometer", "instrumental", "Using a Spectrophotometer", {
    minutes: 25, refs: ["HARRIS"],
    objective: "Learn to choose a wavelength, relate absorbance to transmittance and recognise the working range of the instrument.",
    theory: ["The instrument compares the light passing through the sample, I, with that through a blank, I₀. T = I/I₀ and A = −log₁₀ T.", "The best wavelength is the absorption maximum: sensitivity is highest and small wavelength errors matter least.", "This instrument reads up to A = 3. Above about 2 so little light reaches the detector that readings are unreliable; dilute the sample."],
    equations: ["T = I / I₀", "A = −log₁₀ T"],
    chemicals: ["kmno4", "water"], equipment: ["beaker100", "spectrophotometer", "pipette"], safety: ["Permanganate stains skin and clothing."],
    setup: ["Blank", "Sample", "Concentrated"].map((l) => vessel("beaker100", l)),
    steps: [
      step("Fill the blank beaker with 20 mL of water and read it at 525 nm.", [add("Blank", "water", 20), absorb("Blank", 525)]),
      step("Put 20 mL of 2.0 × 10⁻⁴ M permanganate in the sample beaker.", [add("Sample", "kmno4", 20, "mL", 0.0002, "solution")]),
      step("Read the sample at 450, 480, 500, 525, 550, 580 and 620 nm.", [450, 480, 500, 525, 550, 580, 620].map((l) => absorb("Sample", l)), ["reads", "spectro", 6, "Sample"]),
      step("Put 20 mL of 2.0 × 10⁻³ M permanganate in the third beaker and read it at 525 nm.", [add("Concentrated", "kmno4", 20, "mL", 0.002, "solution"), absorb("Concentrated", 525)]),
      step("Dilute it: add 60 mL of water and read again.", [add("Concentrated", "water", 60), absorb("Concentrated", 525)]),
    ],
    table: { title: "Absorbance readings", instruments: ["spectro"] },
    graph: { title: "Absorbance and wavelength", instrument: "spectro", x: "wavelength", y: "value", xLabel: "Wavelength (nm)", yLabel: "Absorbance", vessel: "Sample" },
    calculations: [
      calc("t", "Percentage transmittance of the sample at 525 nm", "%", ["mul", 100, ["exp10", ["neg", ["mul", 0.0002, ["div", ["read", "spectro", "Concentrated", -1], 0.0005]]]]], 4),
      calc("true", "Actual absorbance of the 2.0 × 10⁻³ M solution, from the diluted reading", "", ["mul", 4, ["read", "spectro", "Concentrated", -1]], 3),
      calc("e", "Energy of a 525 nm photon", "J", 3.784e-19, 1.5, "Type powers of ten as 3.8e-19."),
    ],
    expected: "The blank reads zero. The sample has its maximum at 525 nm. The concentrated solution goes off scale and becomes measurable after dilution.",
    conclusion: "Explain why a sample with an absorbance above 2 should be diluted.",
    questions: [
      q("The blank is used to", ["clean the cell", "correct for the solvent and cuvette", "warm the lamp", "set the wavelength"], 1, "Only the absorbance of the solute remains."),
      q("A = 2 corresponds to", ["T = 1%", "T = 2%", "T = 20%", "T = 50%"], 0, "T = 10⁻²."),
      q("Fingerprints on the cuvette make A", ["too low", "too high", "exact", "negative"], 1, "They scatter and absorb light."),
    ],
  }),

  experiment(38, "ph-meter-calibration", "instrumental", "pH Meter Calibration", {
    minutes: 20, refs: ["HARRIS"], world: { meterCalibrated: false, meterError: { offset: 0.62, slope: 0.93 } },
    objective: "Calibrate a pH meter with two standard buffers, check it with a third and measure a sample correctly.",
    theory: ["A glass electrode gives a voltage that changes linearly with pH, ideally 59.2 mV per unit at 25 °C.", "Real electrodes drift. Calibration at two pH values corrects both the offset and the slope.", "The two buffers should bracket the pH of the sample. A third buffer checks the calibration."],
    equations: ["E = E₀ − 0.0592 pH", "slope efficiency = measured slope / ideal slope"],
    chemicals: ["buffer4", "buffer7", "buffer10", "hoac"], equipment: ["beaker100", "phMeter"], safety: ["Rinse the electrode with water between solutions.", "Do not let the glass bulb dry out."],
    setup: ["pH 4", "pH 7", "pH 10", "Sample"].map((l) => vessel("beaker100", l)),
    steps: [
      step("Fill the beakers with 30 mL of each buffer and 30 mL of 0.10 M acetic acid.", [add("pH 4", "buffer4", 30, "mL"), add("pH 7", "buffer7", 30, "mL"), add("pH 10", "buffer10", 30, "mL"), add("Sample", "hoac", 30, "mL", 0.1, "solution")]),
      step("Read the pH 7 buffer and the pH 4 buffer with the uncalibrated meter.", [read("ph", "pH 7"), read("ph", "pH 4")]),
      step("Read the sample with the uncalibrated meter.", [read("ph", "Sample")]),
      step("Calibrate with the pH 7 buffer, then with the pH 4 buffer.", [calibrate("pH 7"), calibrate("pH 4")]),
      step("Check the calibration with the pH 10 buffer.", [read("ph", "pH 10")]),
      step("Measure the sample again.", [read("ph", "Sample")]),
    ],
    table: { title: "Meter readings", instruments: ["ph"] },
    calculations: [
      calc("eff", "Slope efficiency of the uncalibrated electrode, from its pH 7 and pH 4 readings", "%", ["mul", 100, ["div", ["sub", ["read", "ph", "pH 7", 0], ["read", "ph", "pH 4", 0]], 3]], 2),
      calc("err", "Error in the first sample reading (first reading − calibrated reading)", "", ["sub", ["read", "ph", "Sample", 0], ["read", "ph", "Sample", -1]], 4),
      calc("ph", "Correct pH of the sample", "", ["read", "ph", "Sample", -1], 1),
    ],
    expected: "The uncalibrated meter is off by several tenths of a unit. After calibration the pH 10 buffer reads 10.00 ± 0.02 and the sample 2.88.",
    conclusion: "Explain why one buffer is not enough to calibrate a meter.",
    questions: [
      q("One-point calibration corrects only the", ["slope", "offset", "temperature", "colour"], 1, "Two points are needed to fix both parameters of a line."),
      q("For a sample of pH 9 the best buffers are", ["4 and 7", "7 and 10", "4 and 10", "only 7"], 1, "They bracket the sample most closely."),
      q("The ideal electrode slope at 25 °C is", ["0.0592 mV/pH", "59.2 mV/pH", "592 mV/pH", "7 mV/pH"], 1, "It is 2.303RT/F."),
    ],
  }),

  experiment(39, "conductivity", "instrumental", "Conductivity of Electrolytes", {
    minutes: 30, refs: ["CRC", "ATKINS"], accuracy: "approximate",
    objective: "Compare strong, weak and non-electrolytes and find the degree of ionisation of acetic acid.",
    theory: ["Conductivity κ depends on the number, charge and mobility of ions. Molar conductivity is Λ = κ/c.", "For strong electrolytes Λ falls slowly with concentration because ions hinder each other. For weak electrolytes it falls steeply because fewer molecules ionise.", "The degree of ionisation is α = Λ/Λ₀. For acetic acid Λ₀ = 390.7 S cm² mol⁻¹."],
    equations: ["Λ = κ / c", "α = Λ / Λ₀", "Kₐ = α² c / (1 − α)"],
    chemicals: ["kcl", "hcl", "hoac", "glucose"], equipment: ["beaker100", "conductivityMeter"], safety: ["Dilute acids irritate the eyes."],
    setup: [...KCL.map(([l]) => l), "HCl 0.10 M", "Acetic acid 0.10 M", "Glucose 0.10 M"].map((l) => vessel("beaker100", l)),
    steps: [
      step("Put 30 mL of 0.010, 0.050 and 0.10 M potassium chloride in the first three beakers and measure them.", KCL.flatMap(([l, c]) => [add(l, "kcl", 30, "mL", c, "solution"), read("conductivity", l)])),
      step("Measure 30 mL of 0.10 M hydrochloric acid.", [add("HCl 0.10 M", "hcl", 30, "mL", 0.1), read("conductivity", "HCl 0.10 M")]),
      step("Measure 30 mL of 0.10 M acetic acid.", [add("Acetic acid 0.10 M", "hoac", 30, "mL", 0.1, "solution"), read("conductivity", "Acetic acid 0.10 M")]),
      step("Measure 30 mL of 0.10 M glucose.", [add("Glucose 0.10 M", "glucose", 30, "mL", 0.1, "solution"), read("conductivity", "Glucose 0.10 M")]),
    ],
    table: { title: "Conductivity", instruments: ["conductivity"] },
    calculations: [
      calc("kcl", "Molar conductivity of 0.10 M KCl", "S cm² mol⁻¹", molar("KCl 0.10 M", 0.1), 3, "κ in mS/cm divided by c in mol/L gives S cm² mol⁻¹."),
      calc("hac", "Molar conductivity of 0.10 M acetic acid", "S cm² mol⁻¹", molar("Acetic acid 0.10 M", 0.1), 3),
      calc("alpha", "Degree of ionisation of the acetic acid", "", ["div", molar("Acetic acid 0.10 M", 0.1), 390.7], 4),
    ],
    expected: "HCl conducts best, then KCl. Acetic acid conducts poorly and glucose hardly at all. α is about 0.013.",
    conclusion: "Rank the solutions and explain the order.",
    questions: [
      q("Glucose solution does not conduct because it", ["is dilute", "contains no ions", "is organic", "is viscous"], 1, "Glucose dissolves as neutral molecules."),
      q("HCl conducts better than KCl at the same concentration because", ["H⁺ is very mobile", "it is a gas", "Cl⁻ differs", "it is denser"], 0, "Protons hop along hydrogen bonds."),
      q("Diluting acetic acid makes its molar conductivity", ["lower", "higher", "constant", "zero"], 1, "A larger fraction ionises."),
    ],
  }),
];
