import { experiment, vessel, add, pour, read, rod, wait, see, step, q, calc } from "./dsl.js";

const FIVE = ["HCl", "Acetic acid", "Water", "Ammonia", "NaOH"];
const hAcetic = ["exp10", ["neg", ["read", "ph", "Acetic acid", 0]]];
const dT = ["sub", ["readMax", "thermometer", "Calorimeter"], ["read", "thermometer", "Calorimeter", 0]];

export default [
  experiment(1, "atomic-structure", "fundamental", "Atomic Structure", {
    workspace: "periodic", minutes: 20, level: "Foundation", refs: ["IUPAC", "CRC"],
    objective: "Relate atomic number, mass number and electron configuration to the structure of selected atoms and ions.",
    theory: ["The atomic number Z is the number of protons. The mass number A is protons plus neutrons, so neutrons = A − Z.", "Electrons fill subshells in order of energy. The outermost shell of a main-group atom holds its valence electrons, which decide its chemistry.", "A cation has lost electrons and an anion has gained them. The nucleus is unchanged."],
    equations: ["N = A − Z", "electrons in an ion = Z − charge"],
    chemicals: [], equipment: [], safety: ["No chemicals are handled in this experiment."],
    steps: [
      step("Open sodium (Na) in the periodic table. Note its protons, shells and configuration.", [see("element", "Na")]),
      step("Open chlorine (Cl) and compare its outer shell with sodium's.", [see("element", "Cl")]),
      step("Open copper (Cu) and iron (Fe). Notice that copper is an exception to the simple filling order.", [see("element", "Cu"), see("element", "Fe")]),
      step("Open neon (Ne) and argon (Ar). Compare them with Na⁺ and Cl⁻.", [see("element", "Ne"), see("element", "Ar")]),
    ],
    calculations: [
      calc("neutrons", "Neutrons in an atom of ²³Na", "", ["sub", 23, ["el", "Na", "atomicNumber"]], 0),
      calc("valence", "Valence electrons in a chlorine atom", "", ["sub", ["el", "Cl", "group"], 10], 0),
      calc("cu2", "Electrons in a Cu²⁺ ion", "", ["sub", ["el", "Cu", "atomicNumber"], 2], 0),
      calc("fe3d", "3d electrons in a neutral iron atom", "", 6, 0),
    ],
    expected: "Na⁺ has the configuration of neon and Cl⁻ that of argon. Copper is [Ar] 3d¹⁰ 4s¹ rather than 3d⁹ 4s².",
    conclusion: "State how the outer electrons explain why sodium forms Na⁺ and chlorine forms Cl⁻.",
    questions: [
      q("Which quantity identifies an element?", ["Mass number", "Atomic number", "Number of neutrons", "Number of electrons in an ion"], 1, "Only the proton number is the same for every atom and ion of an element."),
      q("The ground-state configuration of copper is", ["[Ar] 3d⁹ 4s²", "[Ar] 3d¹⁰ 4s¹", "[Ar] 3d⁸ 4s² 4p¹", "[Ar] 3d¹⁰"], 1, "A filled 3d subshell makes 3d¹⁰ 4s¹ lower in energy."),
      q("Isotopes of an element differ in their number of", ["protons", "electrons", "neutrons", "shells"], 2, "They have the same Z but different A."),
    ],
  }),

  experiment(2, "periodic-trends", "fundamental", "Periodic Trends", {
    workspace: "periodic", minutes: 25, level: "Foundation", refs: ["IUPAC", "CRC"],
    objective: "Find how electronegativity and melting point vary along a period and down a group.",
    theory: ["Along a period the nuclear charge rises while the added electrons enter the same shell. Atoms shrink and hold electrons more tightly, so electronegativity rises.", "Down a group each element has one more shell. The outer electrons are further from the nucleus and electronegativity falls.", "The electronegativity difference between two atoms indicates how ionic their bond is."],
    equations: ["Δχ = |χ(A) − χ(B)|"],
    chemicals: [], equipment: [], safety: ["No chemicals are handled in this experiment."],
    trend: { property: "electronegativity", period: 3, label: "Pauling electronegativity" },
    steps: [
      step("Open lithium, sodium and potassium. Record the electronegativity and melting point of each.", [see("element", "Li"), see("element", "Na"), see("element", "K")]),
      step("Open fluorine, chlorine and bromine. Record their electronegativities.", [see("element", "F"), see("element", "Cl"), see("element", "Br")]),
      step("Open magnesium, aluminium, silicon and sulfur, then study the period 3 trend graph.", [see("element", "Mg"), see("element", "Al"), see("element", "Si"), see("element", "S")]),
    ],
    calculations: [
      calc("nacl", "Electronegativity difference in NaCl", "", ["sub", ["el", "Cl", "electronegativity"], ["el", "Na", "electronegativity"]], 1),
      calc("kf", "Electronegativity difference in KF", "", ["sub", ["el", "F", "electronegativity"], ["el", "K", "electronegativity"]], 1),
      calc("mp", "How much lower is potassium's melting point than lithium's?", "°C", ["sub", ["el", "Li", "meltingPointC"], ["el", "K", "meltingPointC"]], 1),
    ],
    expected: "Electronegativity rises from sodium to chlorine and falls from fluorine to bromine. Alkali-metal melting points fall down the group.",
    conclusion: "Explain both trends with nuclear charge, shielding and distance.",
    questions: [
      q("Which element is the most electronegative?", ["Oxygen", "Chlorine", "Fluorine", "Neon"], 2, "Fluorine has a Pauling value of 3.98, the highest of all."),
      q("Atomic radius along period 3 from Na to Cl", ["increases", "decreases", "stays constant", "increases then decreases"], 1, "Nuclear charge rises while shielding hardly changes."),
      q("First ionisation energy down group 1", ["increases", "decreases", "is constant", "is zero"], 1, "The outer electron is further out and better shielded."),
    ],
  }),

  experiment(3, "molarity-dilution", "fundamental", "Molarity and Dilution", {
    objective: "Prepare 100 mL of 0.100 M sodium chloride by mass, dilute it ten times and check the ratio by conductivity.",
    theory: ["Molarity is the amount of solute per litre of solution. The solution is made up to the mark; solvent is not added as a fixed 100 mL.", "Dilution changes the volume but not the amount of solute, so c₁V₁ = c₂V₂.", "For a dilute strong electrolyte the conductivity is nearly proportional to concentration."],
    equations: ["c = n / V", "m = c V M", "c₁V₁ = c₂V₂"],
    chemicals: ["nacl", "water"], equipment: ["volumetric100", "balance", "conductivityMeter", "pipette"], safety: ["Sodium chloride has a low hazard. Wipe up spills."],
    setup: [vessel("volumetric100", "Flask A"), vessel("volumetric100", "Flask B")],
    steps: [
      step("Calculate the mass of NaCl needed, weigh it and add it to Flask A.", [add("Flask A", "nacl", 0.5844, "g")], ["gt", ["gram", "nacl", "Flask A"], 0.5]),
      step("Add about 60 mL of water and swirl until the solid has dissolved.", [add("Flask A", "water", 60), rod("Flask A"), wait(240)], ["all", ["ev", "add:water"], ["clear", "Flask A"]]),
      step("Make up to 100 mL with water.", [add("Flask A", "water", 40)], ["gt", ["vol", "Flask A"], 99]),
      step("Measure the conductivity of Flask A.", [read("conductivity", "Flask A")]),
      step("Pipette 10.0 mL of this solution into Flask B and make up to 100 mL.", [pour("Flask A", "Flask B", 10), add("Flask B", "water", 90)], ["gt", ["vol", "Flask B"], 99]),
      step("Measure the conductivity of Flask B.", [read("conductivity", "Flask B")]),
    ],
    table: { title: "Conductivity", instruments: ["conductivity"] },
    calculations: [
      calc("mass", "Mass of NaCl for 100 mL of 0.100 M solution (M = 58.44 g/mol)", "g", 0.5844, 1),
      calc("ca", "Concentration of the solution in Flask A", "mol/L", ["conc", "Cl", "Flask A"], 2),
      calc("cb", "Concentration of the solution in Flask B", "mol/L", ["conc", "Cl", "Flask B"], 2),
      calc("ratio", "Ratio of conductivities, A : B", "", ["div", ["read", "conductivity", "Flask A"], ["read", "conductivity", "Flask B"]], 2),
    ],
    expected: "The concentration falls exactly ten times. The conductivity falls slightly less than ten times because ions move more freely in dilute solution.",
    conclusion: "Compare the conductivity ratio with the dilution factor and explain the difference.",
    questions: [
      q("What stays constant during dilution?", ["Molarity", "Amount of solute", "Volume", "Conductivity"], 1, "Only solvent is added."),
      q("To make 250 mL of 0.0200 M from a 0.100 M stock you need", ["12.5 mL", "25.0 mL", "50.0 mL", "125 mL"], 2, "V₁ = 0.0200 × 250 / 0.100 = 50.0 mL."),
      q("Why is a volumetric flask used instead of a beaker?", ["It is lighter", "Its narrow neck fixes the volume accurately", "It can be heated", "It dissolves salts faster"], 1, "A small error in level is a tiny volume in the narrow neck."),
    ],
  }),

  experiment(4, "ph-measurement", "fundamental", "pH Measurement", {
    objective: "Measure the pH of strong and weak acids and bases of equal concentration and find the acid constant of acetic acid.",
    theory: ["pH = −log₁₀[H⁺]. A strong acid is fully ionised, so 0.10 M HCl has pH 1.", "A weak acid ionises only in part. For HA ⇌ H⁺ + A⁻, Kₐ = [H⁺]²/(c − [H⁺]) when the acid is the only source of H⁺.", "At 25 °C, pH + pOH = 14.00."],
    equations: ["pH = −log₁₀[H⁺]", "Kₐ = [H⁺]² / (c − [H⁺])"],
    chemicals: ["hcl", "hoac", "water", "nh3", "naoh", "universal"], equipment: ["beaker100", "phMeter", "dropper"], safety: ["Dilute acids and bases irritate eyes and skin.", "Rinse the electrode between solutions."],
    setup: FIVE.map((l) => vessel("beaker100", l)),
    steps: [
      step("Pour 25 mL of 0.10 M hydrochloric acid, acetic acid, ammonia and sodium hydroxide, and 25 mL of water, into the labelled beakers.", [add("HCl", "hcl", 25, "mL", 0.1), add("Acetic acid", "hoac", 25, "mL", 0.1, "solution"), add("Water", "water", 25), add("Ammonia", "nh3", 25, "mL", 0.1), add("NaOH", "naoh", 25, "mL", 0.1, "solution")]),
      step("Measure the pH of each beaker.", FIVE.map((l) => read("ph", l))),
      step("Add 3 drops of universal indicator to each beaker and record the colours.", FIVE.flatMap((l) => [add(l, "universal", 3, "drops"), read("observe", l)])),
    ],
    table: { title: "pH and colour", instruments: ["ph", "observe"] },
    calculations: [
      calc("h", "[H⁺] in the hydrochloric acid", "mol/L", ["exp10", ["neg", ["read", "ph", "HCl", 0]]], 5),
      calc("ka", "Kₐ of acetic acid from its measured pH", "", ["div", ["pow", hAcetic, 2], ["sub", 0.1, hAcetic]], 6),
      calc("alpha", "Percentage ionisation of the acetic acid", "%", ["mul", 1000, hAcetic], 5),
    ],
    expected: "HCl about 1.0, acetic acid 2.9, water 7.0, ammonia 11.1, NaOH 13.0.",
    conclusion: "Explain why two acids of the same concentration have different pH.",
    questions: [
      q("The pH of 0.0010 M HCl is", ["1", "3", "7", "11"], 1, "−log₁₀(10⁻³) = 3."),
      q("A solution with pH 4 has how many times the [H⁺] of one with pH 6?", ["2", "20", "100", "1000"], 2, "Each pH unit is a factor of ten."),
      q("Acetic acid is called weak because it", ["is dilute", "ionises only partly", "has a high pH", "is organic"], 1, "Strength describes the extent of ionisation, not concentration."),
    ],
  }),

  experiment(5, "neutralisation", "fundamental", "Heat of Neutralisation", {
    objective: "Measure the temperature rise when a strong acid neutralises a strong base and calculate the molar enthalpy change.",
    theory: ["Neutralisation of any strong acid by any strong base is the same reaction: H⁺ + OH⁻ → H₂O.", "The heat released warms the solution. With q = m c ΔT and the amount of water formed, ΔH = −q/n.", "Heat lost to the room makes the measured value slightly too small, so the highest temperature is read soon after mixing."],
    equations: ["HCl + NaOH → NaCl + H₂O", "q = m c ΔT", "ΔH = −q / n"],
    chemicals: ["hcl", "naoh"], equipment: ["beaker250", "thermometer", "glassRod"], safety: ["1.0 M acid and base are corrosive. Wear goggles.", "The mixture becomes warm."],
    setup: [vessel("beaker250", "Calorimeter")],
    steps: [
      step("Put 50 mL of 1.0 M hydrochloric acid in the calorimeter and record its temperature.", [add("Calorimeter", "hcl", 50, "mL", 1), read("thermometer", "Calorimeter")]),
      step("Add 50 mL of 1.0 M sodium hydroxide and stir.", [add("Calorimeter", "naoh", 50, "mL", 1, "solution"), rod("Calorimeter")]),
      step("Record the highest temperature reached.", [read("thermometer", "Calorimeter")]),
      step("Measure the final pH.", [read("ph", "Calorimeter")]),
    ],
    table: { title: "Temperature and pH", instruments: ["thermometer", "ph"] },
    graph: { title: "Temperature during the experiment", instrument: "thermometer", x: "time", y: "value", xLabel: "Time (s)", yLabel: "Temperature (°C)" },
    calculations: [
      calc("dt", "Temperature rise ΔT", "°C", dT, 2),
      calc("q", "Heat absorbed by the solution (100 g, c = 4.18 J g⁻¹ °C⁻¹)", "kJ", ["mul", 0.418, dT], 3),
      calc("dh", "Molar enthalpy of neutralisation", "kJ/mol", ["neg", ["div", ["mul", 0.418, dT], ["min", ["mol", "hcl"], ["mol", "naoh"]]]], 4),
    ],
    expected: "ΔT is about 6.8 °C, giving ΔH close to −56 kJ/mol (tabulated −55.8 kJ/mol).",
    conclusion: "Compare your value with −55.8 kJ/mol and name two sources of error in a real calorimeter.",
    questions: [
      q("If both volumes were doubled at the same concentration, ΔT would", ["double", "halve", "stay about the same", "become zero"], 2, "Twice the heat warms twice the mass."),
      q("The enthalpy of neutralisation of a weak acid is usually less negative because", ["it is dilute", "some energy is needed to ionise the weak acid", "it forms no water", "it is organic"], 1, "Ionising the weak acid takes up part of the energy."),
      q("The sign of ΔH for this reaction is", ["positive", "negative", "zero", "depends on volume"], 1, "Heat is released, so the reaction is exothermic."),
    ],
  }),
];
