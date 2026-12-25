import { experiment, vessel, add, pour, read, put, set, rod, wait, cell, step, times, q, calc } from "./dsl.js";

const absorb = (label, wavelength) => read("spectro", label, { wavelength });
const E0_ZN_CU = ["sub", ["E", "Cu"], ["E", "Zn"]];
/** Warm the dye in the water bath, start the reaction and follow the absorbance. */
const kineticRun = (label, tempC, gap) => [put(label, "waterbath"), set("waterbath", { setC: tempC, on: true }), wait(600), add(label, "naoh", 1, "mL", 1, "solution"), read("thermometer", label), ...times(7, 0).flatMap((_, i) => [...(i ? wait(gap) : []), absorb(label, 590)])];

export default [
  experiment(17, "chemical-kinetics", "physical", "Rate Law of Crystal Violet Fading", {
    minutes: 35, refs: ["ATKINS"], accuracy: "approximate",
    objective: "Show that the fading of crystal violet in alkali is first order in the dye and find the rate constant.",
    theory: ["Crystal violet reacts with hydroxide to give a colourless product: CV⁺ + OH⁻ → CVOH. The rate law is rate = k[CV⁺][OH⁻].", "Hydroxide is in very large excess, so its concentration stays constant and the reaction is pseudo-first-order with k′ = k[OH⁻].", "Absorbance is proportional to [CV⁺], so a graph of ln A against time is a straight line of slope −k′."],
    equations: ["CV⁺ + OH⁻ → CVOH", "ln A = ln A₀ − k′t", "k = k′ / [OH⁻]"],
    chemicals: ["crystalviolet", "naoh"], equipment: ["beaker100", "spectrophotometer", "stopwatch", "pipette"], safety: ["Crystal violet stains strongly.", "Sodium hydroxide is corrosive."],
    setup: [vessel("beaker100", "Reaction")],
    steps: [
      step("Put 25 mL of 2.0 × 10⁻⁵ M crystal violet in the beaker.", [add("Reaction", "crystalviolet", 25, "mL", 2e-5)]),
      step("Add 25 mL of 0.10 M sodium hydroxide, stir, and read the absorbance at 590 nm at once.", [add("Reaction", "naoh", 25, "mL", 0.1, "solution"), rod("Reaction"), absorb("Reaction", 590)]),
      step("Read the absorbance every 30 s for at least four minutes.", times(8, 0).flatMap(() => [...wait(30), absorb("Reaction", 590)]), ["reads", "spectro", 7]),
    ],
    table: { title: "Absorbance at 590 nm", instruments: ["spectro"] },
    graph: { title: "First-order plot", instrument: "spectro", x: "time", y: "ln", xLabel: "Time (s)", yLabel: "ln(absorbance)", fit: "line" },
    calculations: [
      calc("kobs", "Pseudo-first-order rate constant k′ from the slope", "s⁻¹", ["mul", ["k", "cv-oh"], 0.05], 6),
      calc("k", "Second-order rate constant k at 25 °C", "L mol⁻¹ s⁻¹", ["k", "cv-oh"], 6),
      calc("half", "Half-life of the dye under these conditions", "s", ["div", 0.693147, ["mul", ["k", "cv-oh"], 0.05]], 6),
    ],
    expected: "ln A falls linearly with time. The half-life is about 92 s and does not depend on the starting concentration.",
    conclusion: "State the order with respect to the dye and how you would find the order in hydroxide.",
    questions: [
      q("A straight line of ln A against t shows the reaction is", ["zero order in the dye", "first order in the dye", "second order in the dye", "not a simple reaction"], 1, "The integrated first-order law is linear in ln c."),
      q("Doubling [OH⁻] would make k′", ["half", "the same", "double", "four times"], 2, "k′ = k[OH⁻]."),
      q("Why is hydroxide used in large excess?", ["To colour the solution", "To keep its concentration constant", "To cool it", "To stop the reaction"], 1, "Then only the dye concentration changes."),
    ],
  }),

  experiment(18, "arrhenius", "physical", "Arrhenius Equation", {
    minutes: 45, refs: ["ATKINS"], accuracy: "approximate",
    objective: "Measure the rate constant of crystal violet fading at three temperatures and find the activation energy.",
    theory: ["Rate constants rise with temperature according to k = A exp(−Eₐ/RT).", "A graph of ln k against 1/T is a straight line of slope −Eₐ/R.", "The dye is brought to temperature first. The reaction starts when a small volume of concentrated alkali is added, so the temperature hardly changes."],
    equations: ["ln k = ln A − Eₐ/(RT)", "ln(k₂/k₁) = −(Eₐ/R)(1/T₂ − 1/T₁)"],
    chemicals: ["crystalviolet", "naoh"], equipment: ["beaker100", "waterbath", "spectrophotometer", "thermometer", "stopwatch"], safety: ["Take care with hot water.", "Sodium hydroxide is corrosive."],
    setup: ["25 °C", "35 °C", "45 °C"].map((l) => vessel("beaker100", l)),
    steps: [
      step("Put 50 mL of 1.0 × 10⁻⁵ M crystal violet in each beaker.", ["25 °C", "35 °C", "45 °C"].map((l) => add(l, "crystalviolet", 50, "mL", 1e-5))),
      step("Hold the first beaker at 25 °C in the water bath. Add 1.0 mL of 1.0 M sodium hydroxide and follow the absorbance at 590 nm.", kineticRun("25 °C", 25, 40), ["reads", "spectro", 5, "25 °C"]),
      step("Repeat at 35 °C.", [put("25 °C", "bench"), ...kineticRun("35 °C", 35, 25)], ["all", ["reads", "spectro", 5, "35 °C"], ["reads", "thermometer", 2]]),
      step("Repeat at 45 °C.", [put("35 °C", "bench"), ...kineticRun("45 °C", 45, 12)], ["all", ["reads", "spectro", 5, "45 °C"], ["reads", "thermometer", 3]]),
    ],
    table: { title: "Absorbance and temperature", instruments: ["thermometer", "spectro"] },
    graph: { title: "ln(absorbance) at each temperature", instrument: "spectro", x: "time", y: "ln", xLabel: "Time (s)", yLabel: "ln(absorbance)", series: "label" },
    calculations: [
      calc("k25", "Rate constant k at 25 °C ([OH⁻] = 0.0196 M)", "L mol⁻¹ s⁻¹", ["k", "cv-oh", 25], 8),
      calc("ratio", "Ratio k(45 °C) / k(25 °C)", "", ["div", ["k", "cv-oh", 45], ["k", "cv-oh", 25]], 12),
      calc("ea", "Activation energy", "kJ/mol", ["Ea", "cv-oh"], 8),
    ],
    expected: "The rate roughly doubles for each 10 °C. Eₐ is about 62 kJ/mol.",
    conclusion: "Explain the increase in rate with the fraction of collisions that exceed Eₐ.",
    questions: [
      q("The slope of ln k against 1/T equals", ["Eₐ", "−Eₐ/R", "A", "ln A"], 1, "From ln k = ln A − Eₐ/(RT)."),
      q("A catalyst raises the rate mainly by", ["raising T", "lowering Eₐ", "raising ΔH", "increasing volume"], 1, "It provides a path with a lower barrier."),
      q("A reaction with a larger Eₐ is", ["less sensitive to temperature", "more sensitive to temperature", "always faster", "exothermic"], 1, "Its slope is steeper."),
    ],
  }),

  experiment(19, "chemical-equilibrium", "physical", "Equilibrium Constant of [Fe(SCN)]²⁺", {
    minutes: 30, refs: ["HARRIS", "VOGEL_Q"],
    objective: "Determine the formation constant of the iron(III) thiocyanate complex by spectrophotometry.",
    theory: ["Fe³⁺ + SCN⁻ ⇌ [Fe(SCN)]²⁺. The product is red-orange; the reactants are almost colourless.", "The complex absorbs at 447 nm with ε = 4700 L mol⁻¹ cm⁻¹, so its concentration is A/ε.", "The free concentrations follow by subtraction, and K = [FeSCN²⁺]/([Fe³⁺][SCN⁻]). A little of the iron is also present as [Fe(OH)]²⁺, which makes the simple result slightly low."],
    equations: ["K = x / ((c(Fe) − x)(c(SCN) − x))", "x = A / (ε l)"],
    chemicals: ["fecl3", "kscn"], equipment: ["beaker100", "spectrophotometer", "pipette"], safety: ["Iron(III) chloride stains and is corrosive.", "Never add concentrated acid to thiocyanate."],
    setup: ["Mix 1", "Mix 2", "Mix 3"].map((l) => vessel("beaker100", l)),
    steps: [
      step("Mix 1: 20 mL of 0.0050 M iron(III) chloride and 20 mL of 0.0010 M potassium thiocyanate.", [add("Mix 1", "fecl3", 20, "mL", 0.005), add("Mix 1", "kscn", 20, "mL", 0.001)]),
      step("Mix 2: 20 mL of 0.0100 M iron(III) chloride and 20 mL of 0.0010 M thiocyanate.", [add("Mix 2", "fecl3", 20, "mL", 0.01), add("Mix 2", "kscn", 20, "mL", 0.001)]),
      step("Mix 3: 20 mL of 0.0200 M iron(III) chloride and 20 mL of 0.0010 M thiocyanate.", [add("Mix 3", "fecl3", 20, "mL", 0.02), add("Mix 3", "kscn", 20, "mL", 0.001)]),
      step("Read the absorbance of each mixture at 447 nm.", ["Mix 1", "Mix 2", "Mix 3"].map((l) => absorb(l, 447))),
    ],
    table: { title: "Absorbance at 447 nm", instruments: ["spectro"] },
    calculations: [
      calc("x", "[FeSCN²⁺] in Mix 2 (ε = 4700, l = 1 cm)", "mol/L", ["div", ["read", "spectro", "Mix 2"], 4700], 4),
      calc("k", "Equilibrium constant K from Mix 2", "", ["div", ["div", ["read", "spectro", "Mix 2"], 4700], ["mul", ["sub", 0.005, ["div", ["read", "spectro", "Mix 2"], 4700]], ["sub", 0.0005, ["div", ["read", "spectro", "Mix 2"], 4700]]]], 8),
    ],
    expected: "The colour deepens as iron(III) increases. The simple calculation gives K of about 105, below the tabulated 138, because some iron(III) is present as [Fe(OH)]²⁺.",
    conclusion: "Compare K from the three mixtures. Should they agree?",
    questions: [
      q("Adding more Fe³⁺ makes K", ["larger", "smaller", "unchanged", "negative"], 2, "K depends only on temperature; the position of equilibrium moves."),
      q("The absorbance is read at 447 nm because", ["all ions absorb there", "the complex absorbs most strongly there", "water absorbs there", "it is infrared"], 1, "This gives the best sensitivity."),
      q("K = 138 means that at equal concentrations of free ions of 0.01 M, [FeSCN²⁺] is about", ["0.0138 M", "0.138 M", "1.38 M", "138 M"], 0, "138 × 0.01 × 0.01 = 0.0138 M."),
    ],
  }),

  experiment(20, "le-chatelier", "physical", "Le Chatelier's Principle", {
    minutes: 25, refs: ["VOGEL_I", "ATKINS"], accuracy: "approximate",
    objective: "Shift two coloured equilibria by changing concentration and temperature.",
    theory: ["A system at equilibrium responds to a change by moving in the direction that opposes it.", "2CrO₄²⁻ (yellow) + 2H⁺ ⇌ Cr₂O₇²⁻ (orange) + H₂O. Acid moves it right, base moves it left.", "[Co(H₂O)₆]²⁺ (pink) + 4Cl⁻ ⇌ [CoCl₄]²⁻ (blue) + 6H₂O is endothermic, so heating favours the blue complex."],
    equations: ["2CrO₄²⁻ + 2H⁺ ⇌ Cr₂O₇²⁻ + H₂O", "[Co(H₂O)₆]²⁺ + 4Cl⁻ ⇌ [CoCl₄]²⁻ + 6H₂O"],
    chemicals: ["k2cro4", "hcl", "naoh", "cocl2", "water"], equipment: ["testTube", "waterbath", "icebath", "thermometer"], safety: ["Chromium(VI) compounds are toxic and carcinogenic. Handle in the simulation only.", "Concentrated hydrochloric acid gives off irritating vapour."],
    setup: [vessel("testTube", "Chromate"), vessel("testTube", "Cobalt")],
    steps: [
      step("Put 5 mL of 0.050 M potassium chromate in the first tube and record the colour.", [add("Chromate", "k2cro4", 5, "mL", 0.05), read("observe", "Chromate")]),
      step("Add 1 mL of 1 M hydrochloric acid and observe.", [add("Chromate", "hcl", 1, "mL", 1), read("observe", "Chromate")]),
      step("Add 2 mL of 1 M sodium hydroxide and observe.", [add("Chromate", "naoh", 2, "mL", 1, "solution"), read("observe", "Chromate")]),
      step("Put 2 mL of 0.50 M cobalt(II) chloride and 3 mL of 12 M hydrochloric acid in the second tube. Observe, then add 12 mL of water and observe again.", [add("Cobalt", "cocl2", 2, "mL", 0.5), add("Cobalt", "hcl", 3, "mL", 12), read("observe", "Cobalt"), add("Cobalt", "water", 12), read("observe", "Cobalt")]),
      step("Measure the absorbance of the diluted mixture at 690 nm at room temperature, where only the blue complex absorbs.", [absorb("Cobalt", 690)], ["reads", "spectro", 1, "Cobalt"]),
      step("Warm the tube to about 80 °C in the water bath and record the colour.", [put("Cobalt", "waterbath"), set("waterbath", { setC: 85, on: true }), wait(300), read("observe", "Cobalt")], ["all", ["ev", "station:waterbath"], ["reads", "observe", 3, "Cobalt"]]),
      step("Cool the tube in the ice bath, record the colour and measure the absorbance again.", [put("Cobalt", "icebath"), wait(300), read("observe", "Cobalt"), absorb("Cobalt", 690)], ["all", ["ev", "station:icebath"], ["reads", "spectro", 2, "Cobalt"]]),
    ],
    table: { title: "Observations", instruments: ["observe", "spectro"] },
    calculations: [
      calc("ratio", "Ratio of the absorbance at 690 nm, room temperature : ice bath", "", ["div", ["read", "spectro", "Cobalt", 0], ["read", "spectro", "Cobalt", 1]], 4),
    ],
    expected: "Yellow chromate turns orange in acid and yellow again in base. The cobalt tube is bluer when hot and pinker when cold.",
    conclusion: "Explain each colour change by the direction in which the equilibrium moved.",
    questions: [
      q("Base turns dichromate yellow because it", ["oxidises Cr", "removes H⁺", "adds CrO₄²⁻", "raises T"], 1, "Removing H⁺ shifts the equilibrium to chromate."),
      q("Heating favours the blue cobalt complex, so the forward reaction is", ["exothermic", "endothermic", "thermoneutral", "irreversible"], 1, "Heat drives an endothermic change forward."),
      q("Diluting the cobalt mixture with water makes it", ["bluer", "pinker", "colourless", "green"], 1, "Water is a product and chloride is diluted."),
    ],
  }),

  experiment(21, "electrochemical-cell", "physical", "Electrochemical Cell", {
    workspace: "cell", minutes: 25, refs: ["CRC", "ATKINS"],
    objective: "Build the Daniell cell, measure its voltage and relate it to the free energy of the reaction.",
    theory: ["Oxidation happens at the anode and reduction at the cathode. Electrons flow through the wire from anode to cathode.", "The salt bridge lets ions move, so each half-cell stays neutral. Without it no current flows.", "E°(cell) = E°(cathode) − E°(anode) and ΔG° = −nFE°."],
    equations: ["Zn + Cu²⁺ → Zn²⁺ + Cu", "E° = E°(cathode) − E°(anode)", "ΔG° = −nFE°"],
    chemicals: ["znso4", "cuso4"], equipment: ["electrochemicalCell"], safety: ["Copper and zinc salts are harmful to the environment. Collect the solutions."],
    steps: [
      step("Choose zinc in 1.0 M Zn²⁺ for the left half-cell and copper in 1.0 M Cu²⁺ for the right. Insert both electrodes.", [cell({ left: { electrode: "Zn", conc: 1, inserted: true }, right: { electrode: "Cu", conc: 1, inserted: true } })], ["any", ["ev", "cellReady"], ["ev", "cellAssembled"]]),
      step("Connect the salt bridge and the voltmeter, then read the voltage.", [cell({ saltBridge: true, wired: true }), read("voltmeter")], ["all", ["ev", "cell:Zn-Cu"], ["reads", "voltmeter", 1]]),
      step("Connect a 10 Ω load for ten minutes. Watch the electrodes, then read the voltage again.", [cell({ loadOhm: 10 }), wait(600), read("voltmeter")], ["reads", "voltmeter", 2]),
      step("Replace zinc by lead in 1.0 M Pb²⁺ and read the voltage.", [cell({ loadOhm: null, left: { electrode: "Pb", conc: 1 }, right: { electrode: "Cu", conc: 1 } }), read("voltmeter")], ["all", ["ev", "cell:Pb-Cu"], ["reads", "voltmeter", 3]]),
    ],
    table: { title: "Cell voltages", instruments: ["voltmeter"] },
    calculations: [
      calc("e", "Standard cell potential of the Zn–Cu cell", "V", E0_ZN_CU, 1),
      calc("dg", "ΔG° of the Zn–Cu reaction", "kJ/mol", ["div", ["mul", -2, 96485.33, E0_ZN_CU], 1000], 1.5),
      calc("pb", "Standard cell potential of the Pb–Cu cell", "V", ["sub", ["E", "Cu"], ["E", "Pb"]], 1.5),
    ],
    expected: "Zn–Cu gives 1.104 V and Pb–Cu 0.468 V. Under load, zinc dissolves and copper grows.",
    conclusion: "Name the anode and cathode and state the direction of electron flow.",
    questions: [
      q("In the Zn–Cu cell the anode is", ["copper", "zinc", "the salt bridge", "the voltmeter"], 1, "Zinc is oxidised."),
      q("Without a salt bridge the voltmeter reads", ["1.10 V", "0 V", "2.2 V", "0.34 V"], 1, "The circuit is open."),
      q("A positive cell potential means the reaction is", ["non-spontaneous", "spontaneous", "at equilibrium", "endothermic"], 1, "ΔG = −nFE is negative."),
    ],
  }),

  experiment(22, "nernst-equation", "physical", "Nernst Equation", {
    workspace: "cell", minutes: 25, refs: ["CRC", "ATKINS"],
    objective: "Measure how the voltage of a zinc–copper cell depends on the copper(II) concentration and test the Nernst equation.",
    theory: ["Away from standard conditions E = E° − (RT/nF) ln Q.", "At 25 °C this becomes E = E° − (0.0592/n) log₁₀ Q, with Q = [Zn²⁺]/[Cu²⁺] and n = 2.", "A graph of E against log₁₀ Q is a straight line of slope −0.0296 V and intercept E°. Activities are taken as equal to concentrations."],
    equations: ["E = E° − (0.0592/n) log₁₀ Q", "Q = [Zn²⁺]/[Cu²⁺]"],
    chemicals: ["znso4", "cuso4"], equipment: ["electrochemicalCell"], safety: ["Copper and zinc salts are harmful to the environment."],
    steps: [
      step("Assemble the cell with 1.0 M Zn²⁺ and 1.0 M Cu²⁺ and read the voltage.", [cell({ left: { electrode: "Zn", conc: 1, inserted: true }, right: { electrode: "Cu", conc: 1, inserted: true }, saltBridge: true, wired: true }), read("voltmeter")], ["all", ["ev", "cell:Zn-Cu"], ["reads", "voltmeter", 1]]),
      step("Repeat with 0.10, 0.010 and 0.0010 M Cu²⁺.", [0.1, 0.01, 0.001].flatMap((c) => [cell({ right: { conc: c } }), read("voltmeter")]), ["reads", "voltmeter", 4]),
      step("Return to 0.010 M Cu²⁺, warm the cell to 50 °C and read again.", [cell({ right: { conc: 0.01 }, tempC: 50 }), read("voltmeter")], ["reads", "voltmeter", 5]),
    ],
    table: { title: "Cell voltages", instruments: ["voltmeter"] },
    graph: { title: "Nernst plot", instrument: "voltmeter", x: "logQ", y: "value", xLabel: "log₁₀ Q", yLabel: "E (V)", fit: "line" },
    calculations: [
      calc("e001", "Calculated E at 25 °C for [Zn²⁺] = 1.0 M and [Cu²⁺] = 0.010 M", "V", ["sub", ["E", "Cu", 0.01], ["E", "Zn", 1]], 0.6),
      calc("slope", "Slope of E against log₁₀ Q at 25 °C", "V", ["mul", -1, ["sub", ["E", "Cu", 1], ["E", "Cu", 0.1]]], 4),
      calc("n", "Number of electrons transferred, from the slope", "", 2, 3),
    ],
    expected: "The voltage falls by 0.0296 V for each tenfold dilution of Cu²⁺.",
    conclusion: "Compare the slope and intercept with theory.",
    questions: [
      q("When Q = K the cell voltage is", ["E°", "0", "negative", "infinite"], 1, "The reaction is at equilibrium."),
      q("Raising [Zn²⁺] makes E", ["larger", "smaller", "unchanged", "zero"], 1, "Q increases."),
      q("A concentration cell with the same metal on both sides has E° equal to", ["0", "0.0592 V", "1.10 V", "the metal's E°"], 0, "The standard potentials cancel."),
    ],
  }),

  experiment(23, "enthalpy-of-solution", "physical", "Thermodynamics of Dissolution", {
    minutes: 30, refs: ["CRC", "ATKINS"],
    objective: "Measure the enthalpy of solution of potassium nitrate and ammonium chloride and explain why endothermic dissolution can be spontaneous.",
    theory: ["Dissolving a salt breaks the lattice (endothermic) and hydrates the ions (exothermic). The balance is the enthalpy of solution.", "ΔG = ΔH − TΔS. KNO₃ dissolves although ΔH is positive because the entropy increase is large.", "The temperature change of the solution gives q, and ΔH(solution) = −q/n."],
    equations: ["q = m c ΔT", "ΔH(sol) = −q / n", "ΔG = ΔH − TΔS"],
    chemicals: ["kno3", "nh4cl", "water"], equipment: ["beaker100", "thermometer", "glassRod", "balance"], safety: ["Potassium nitrate is an oxidiser.", "Ammonium chloride is harmful if swallowed."],
    setup: ["KNO3", "NH4Cl"].map((l) => vessel("beaker100", l)),
    steps: [
      step("Put 75 mL of water in each beaker and record both temperatures.", [add("KNO3", "water", 75), add("NH4Cl", "water", 75), read("thermometer", "KNO3"), read("thermometer", "NH4Cl")]),
      step("Add 5.0 g of potassium nitrate to the first beaker and stir until dissolved.", [add("KNO3", "kno3", 5, "g"), ...times(15, 0).flatMap(() => [rod("KNO3"), ...wait(6)])], ["all", ["ev", "add:kno3"], ["clear", "KNO3"]]),
      step("Record the lowest temperature.", [read("thermometer", "KNO3")], ["reads", "thermometer", 2, "KNO3"]),
      step("Add 5.0 g of ammonium chloride to the second beaker, stir until dissolved and record the lowest temperature.", [add("NH4Cl", "nh4cl", 5, "g"), ...times(15, 0).flatMap(() => [rod("NH4Cl"), ...wait(6)]), read("thermometer", "NH4Cl")], ["all", ["clear", "NH4Cl"], ["reads", "thermometer", 2, "NH4Cl"]]),
    ],
    table: { title: "Temperatures", instruments: ["thermometer"] },
    calculations: [
      calc("dtk", "Temperature change with KNO₃ (final − initial)", "°C", ["sub", ["readMin", "thermometer", "KNO3"], ["read", "thermometer", "KNO3", 0]], 3),
      calc("dhk", "Enthalpy of solution of KNO₃ (solution mass 79.8 g, c = 4.18, M = 101.10)", "kJ/mol", ["neg", ["div", ["mul", 0.0798, 4.18, ["sub", ["readMin", "thermometer", "KNO3"], ["read", "thermometer", "KNO3", 0]]], ["mol", "kno3"]]], 5),
      calc("dhn", "Enthalpy of solution of NH₄Cl (solution mass 79.8 g, M = 53.49)", "kJ/mol", ["neg", ["div", ["mul", 0.0798, 4.18, ["sub", ["readMin", "thermometer", "NH4Cl"], ["read", "thermometer", "NH4Cl", 0]]], ["mol", "nh4cl"]]], 6),
    ],
    expected: "Both solutions cool. The values are close to +35 kJ/mol (KNO₃) and +15 kJ/mol (NH₄Cl).",
    conclusion: "State the sign of ΔH, ΔS and ΔG for the dissolution of KNO₃.",
    questions: [
      q("KNO₃ dissolves although the process is endothermic because", ["ΔS is positive", "ΔG is positive", "it is an acid", "water is hot"], 0, "TΔS exceeds ΔH, so ΔG < 0."),
      q("Raising the temperature makes KNO₃", ["less soluble", "more soluble", "equally soluble", "insoluble"], 1, "Endothermic dissolution is favoured by heat."),
      q("If heat enters from the room, the measured ΔH is", ["too large", "too small", "exact", "negative"], 1, "The solution cools less than it should."),
    ],
  }),
];
