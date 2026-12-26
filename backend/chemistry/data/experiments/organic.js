import { experiment, vessel, add, pour, read, put, set, rod, wait, melt, see, step, times, q, calc } from "./dsl.js";

/** Liquids whose names label the tubes of the solubility test. */
const LIQUIDS = [["Ethanol", "ethanol"], ["Acetone", "acetone"], ["Ethyl acetate", "etoac"], ["Toluene", "toluene"], ["Cyclohexene", "cyclohexene"]];

export default [
  experiment(28, "functional-groups", "organic", "Functional Group Tests", {
    minutes: 40, refs: ["VOGEL_O"], accuracy: "qualitative",
    objective: "Use characteristic tests to detect an aldehyde group, a ketone, a phenol, an alkene and a carboxylic acid.",
    theory: ["Aldehydes, including open-chain glucose, are easily oxidised. They reduce Tollens' and Benedict's reagents.", "Aldehydes and ketones give orange-yellow hydrazones with 2,4-dinitrophenylhydrazine.", "Phenols form violet complexes with iron(III). Alkenes add bromine and decolourise it. Carboxylic acids release CO₂ from hydrogencarbonate."],
    equations: ["RCHO + 2[Ag(NH₃)₂]⁺ + 3OH⁻ → RCOO⁻ + 2Ag + 4NH₃ + 2H₂O", "C₆H₁₀ + Br₂ → C₆H₁₀Br₂", "RCOOH + HCO₃⁻ → RCOO⁻ + CO₂ + H₂O"],
    chemicals: ["tollens", "benedict", "glucose", "dnph", "acetone", "phenol", "fecl3", "br2aq", "cyclohexene", "hoac", "nahco3"], equipment: ["testTube", "testTubeRack", "waterbath", "dropper"],
    safety: ["Work in the fume hood; bromine water and phenol are toxic.", "Never store Tollens' reagent.", "Heat flammable liquids only in the water bath."],
    setup: ["Tollens", "Benedict", "DNP", "Phenol", "Alkene", "Acid"].map((l) => vessel("testTube", l)),
    steps: [
      step("Tollens' test: 5 mL of reagent and 1 mL of 0.10 M glucose at 60 °C for five minutes.", [add("Tollens", "tollens", 5, "mL"), add("Tollens", "glucose", 1, "mL", 0.1, "solution"), put("Tollens", "waterbath"), set("waterbath", { setC: 60, on: true }), wait(300), read("observe", "Tollens"), put("Tollens", "bench")], ["all", ["ppt", "Tollens", "AgMirror"], ["reads", "observe", 1, "Tollens"]]),
      step("Benedict's test: 5 mL of reagent and 1 mL of 0.10 M glucose at 85 °C for five minutes.", [add("Benedict", "benedict", 5, "mL"), add("Benedict", "glucose", 1, "mL", 0.1, "solution"), put("Benedict", "waterbath"), set("waterbath", { setC: 85, on: true }), wait(400), read("observe", "Benedict"), put("Benedict", "bench")], ["all", ["ppt", "Benedict", "Cu2O"], ["reads", "observe", 1, "Benedict"]]),
      step("Carbonyl test: 3 mL of 2,4-DNP reagent and 0.5 mL of acetone.", [add("DNP", "dnph", 3, "mL"), add("DNP", "acetone", 0.5, "mL"), wait(30), read("observe", "DNP")], ["all", ["ppt", "DNP", "Hydrazone"], ["reads", "observe", 1, "DNP"]]),
      step("Phenol test: 5 mL of 0.05 M phenol and 1 mL of 0.05 M iron(III) chloride.", [add("Phenol", "phenol", 5, "mL", 0.05), add("Phenol", "fecl3", 1, "mL", 0.05), read("observe", "Phenol")]),
      step("Unsaturation test: 5 mL of 0.02 M bromine water and 0.5 mL of cyclohexene.", [add("Alkene", "br2aq", 5, "mL", 0.02), read("observe", "Alkene"), add("Alkene", "cyclohexene", 0.5, "mL"), read("observe", "Alkene")]),
      step("Acid test: 5 mL of 1.0 M acetic acid and 0.3 g of sodium hydrogencarbonate.", [add("Acid", "hoac", 5, "mL", 1, "solution"), add("Acid", "nahco3", 0.3, "g"), wait(20), read("observe", "Acid"), read("gas", "Acid")]),
    ],
    table: { title: "Test results", instruments: ["observe", "gas"] },
    calculations: [
      calc("co2", "Volume of CO₂ (25 °C, 1 atm, 24.47 L/mol) that 0.30 g of NaHCO₃ can release", "mL", ["mul", 24465, ["div", 0.3, 84.01]], 3),
      calc("ag", "Mass of silver that 1.0 mL of 0.10 M glucose can deposit", "g", 0.021574, 3),
    ],
    expected: "Silver mirror, brick-red Cu₂O, orange-yellow hydrazone, violet iron complex, loss of the bromine colour, and bubbles of CO₂.",
    conclusion: "Say which two tests together distinguish an aldehyde from a ketone.",
    questions: [
      q("A compound gives a 2,4-DNP precipitate but no silver mirror. It is probably a", ["aldehyde", "ketone", "alkene", "phenol"], 1, "Ketones are not oxidised by Tollens' reagent."),
      q("The red solid in Benedict's test is", ["Cu", "CuO", "Cu₂O", "CuSO₄"], 2, "Copper(I) oxide."),
      q("Decolourisation of bromine water shows", ["an alkene", "an alcohol", "an alkane", "an ether"], 0, "Bromine adds to the double bond."),
    ],
  }),

  experiment(29, "esterification", "organic", "Esterification", {
    minutes: 45, refs: ["VOGEL_O", "ATKINS"], accuracy: "approximate",
    objective: "Prepare ethyl acetate from acetic acid and ethanol under reflux and compare the yield with the equilibrium limit.",
    theory: ["Fischer esterification is an acid-catalysed equilibrium: CH₃COOH + C₂H₅OH ⇌ CH₃COOC₂H₅ + H₂O with K ≈ 4.", "Starting from equal amounts, about two thirds of the acid is converted at equilibrium: x²/(1 − x)² = 4 gives x = 0.67.", "Reflux keeps the mixture boiling without loss of the volatile ester and alcohol. The rate constant in this model is an educational estimate."],
    equations: ["CH₃COOH + C₂H₅OH ⇌ CH₃COOC₂H₅ + H₂O", "K = [ester][water] / ([acid][alcohol])"],
    chemicals: ["ethanol", "hoac", "h2so4"], equipment: ["roundFlask", "mantle", "condenser", "clampStand", "thermometer"],
    safety: ["Ethanol and ethyl acetate are highly flammable. No flames.", "Concentrated sulfuric acid causes severe burns. It is added slowly with cooling.", "Turn on the condenser water before heating."],
    setup: [vessel("roundFlask", "Flask")],
    steps: [
      step("Put 20 mL of ethanol and 20 mL of pure acetic acid in the round-bottom flask.", [add("Flask", "ethanol", 20, "mL", null, "liquid"), add("Flask", "hoac", 20, "mL", null, "liquid")]),
      step("Add 1.0 mL of concentrated (18 M) sulfuric acid as catalyst.", [add("Flask", "h2so4", 1, "mL", 18)]),
      step("Fit the reflux condenser and put the flask in the heating mantle.", [{ type: "fitCondenser", vesselId: "@Flask", on: true }, put("Flask", "mantle")]),
      step("Heat under reflux for about 40 minutes.", [set("mantle", { setC: 110, on: true }), ...wait(600, 600, 600, 600), read("thermometer", "Flask")], ["all", ["ev", "heat:mantle"], ["ev", "reaction:esterification", 1500]]),
      step("Switch off the mantle, let the flask cool and record your observations.", [set("mantle", { on: false }), put("Flask", "bench"), wait(300), read("observe", "Flask")]),
      step("Study the model of ethanol in the molecular viewer and find the bond that breaks.", [see("molecule", "C2H5OH")]),
    ],
    table: { title: "Record", instruments: ["thermometer", "observe"] },
    calculations: [
      calc("nlim", "Amount of the limiting reactant", "mol", ["min", ["mol", "ethanol"], ["mol", "hoac"]], 3),
      calc("theory", "Theoretical yield of ethyl acetate (M = 88.11 g/mol)", "g", ["mul", 88.11, ["min", ["mol", "ethanol"], ["mol", "hoac"]]], 3),
      calc("pct", "Percentage of the limiting reactant converted at equilibrium for K = 4 (equal amounts)", "%", 66.67, 4),
    ],
    expected: "The mixture refluxes at about 80–85 °C. Conversion levels off near two thirds.",
    conclusion: "Suggest two ways of raising the yield and justify them with Le Chatelier's principle.",
    questions: [
      q("The sulfuric acid is a", ["reactant", "catalyst", "product", "solvent"], 1, "It speeds up both directions and is regenerated."),
      q("The yield rises if", ["water is removed", "more ester is added", "the catalyst is removed", "the flask is open"], 0, "The equilibrium moves towards the products."),
      q("Reflux is used to", ["cool the reaction", "heat for a long time without losing vapour", "dry the ester", "remove the acid"], 1, "The condenser returns the vapour."),
    ],
  }),

  experiment(30, "organic-solubility", "organic", "Solubility of Organic Compounds", {
    minutes: 30, refs: ["VOGEL_O", "CRC"],
    objective: "Classify organic liquids by their solubility in water and separate an acid by salt formation.",
    theory: ["Like dissolves like. Molecules that hydrogen-bond with water mix with it; non-polar hydrocarbons form a separate layer.", "Less dense liquids float. Toluene, cyclohexene and ethyl acetate all form the upper layer.", "Benzoic acid is almost insoluble in cold water but dissolves in sodium hydroxide as sodium benzoate, an ionic salt."],
    equations: ["C₆H₅COOH + NaOH → C₆H₅COONa + H₂O"],
    chemicals: ["water", "ethanol", "acetone", "etoac", "toluene", "cyclohexene", "benzoic", "naoh"], equipment: ["testTube", "testTubeRack", "glassRod"], safety: ["All the liquids are flammable. Keep away from flames.", "Work in the fume hood."],
    setup: [...LIQUIDS.map(([l]) => vessel("testTube", l)), vessel("testTube", "Acid in water"), vessel("testTube", "Acid in NaOH")],
    steps: [
      step("Put 5 mL of water in each of the first five tubes.", LIQUIDS.map(([l]) => add(l, "water", 5))),
      step("Add 3 mL of the named liquid to each tube, stir and observe.", LIQUIDS.flatMap(([l, id]) => [add(l, id, 3, "mL", null, "liquid"), rod(l), read("observe", l)])),
      step("Put 0.20 g of benzoic acid and 10 mL of water in one tube, and the same mass with 10 mL of 0.50 M sodium hydroxide in the other.", [add("Acid in water", "water", 10), add("Acid in water", "benzoic", 0.2, "g"), add("Acid in NaOH", "naoh", 10, "mL", 0.5, "solution"), add("Acid in NaOH", "benzoic", 0.2, "g")]),
      step("Stir both tubes for ten minutes and compare them.", [...times(4, 0).flatMap(() => [rod("Acid in water"), rod("Acid in NaOH"), ...wait(150)]), read("observe", "Acid in water"), read("observe", "Acid in NaOH")], ["all", ["clear", "Acid in NaOH"], ["reads", "observe", 1, "Acid in water"], ["reads", "observe", 1, "Acid in NaOH"]]),
    ],
    table: { title: "Observations", instruments: ["observe"] },
    calculations: [
      calc("sol", "Mass of benzoic acid that 10 mL of water can dissolve at 25 °C (0.34 g per 100 g)", "g", 0.034, 4),
      calc("n", "Amount of NaOH needed to dissolve 0.20 g of benzoic acid (M = 122.12)", "mol", ["div", 0.2, 122.12], 3),
    ],
    expected: "Ethanol and acetone mix completely. Ethyl acetate, toluene and cyclohexene form an upper layer. Benzoic acid dissolves only in the alkali.",
    conclusion: "Explain each result with intermolecular forces.",
    questions: [
      q("Ethanol mixes with water because it", ["is ionic", "forms hydrogen bonds", "is less dense", "is volatile"], 1, "The –OH group donates and accepts hydrogen bonds."),
      q("Benzoic acid can be recovered from its sodium salt by adding", ["NaOH", "HCl", "ethanol", "NaCl"], 1, "Acid regenerates the insoluble neutral molecule."),
      q("A liquid of density 1.6 g/mL that does not mix with water forms the", ["upper layer", "lower layer", "same layer", "vapour"], 1, "It is denser than water."),
    ],
  }),

  experiment(31, "recrystallisation", "organic", "Recrystallisation of Benzoic Acid", {
    minutes: 45, refs: ["VOGEL_O", "CRC"],
    objective: "Purify benzoic acid contaminated with sodium chloride by recrystallisation from water and calculate the recovery.",
    theory: ["A good solvent dissolves much of the solid when hot and little when cold. Water dissolves 5.6 g of benzoic acid per 100 g at 95 °C but only 0.17 g at 0 °C.", "The impurity must stay dissolved in the cold. Sodium chloride does.", "Some product always remains in solution, so the recovery is below 100%."],
    equations: ["recovery = (mass recovered / mass taken) × 100%"],
    chemicals: ["benzoic", "nacl", "water"], equipment: ["beaker250", "hotplate", "icebath", "funnel", "thermometer", "balance"], safety: ["Benzoic acid irritates the eyes.", "Handle hot glassware with care."],
    setup: [vessel("beaker250", "Beaker"), vessel("beaker250", "Filtrate")],
    steps: [
      step("Put 3.0 g of benzoic acid, 0.20 g of sodium chloride and 100 mL of water in the beaker.", [add("Beaker", "benzoic", 3, "g"), add("Beaker", "nacl", 0.2, "g"), add("Beaker", "water", 100)]),
      step("Heat to about 95 °C with stirring until everything has dissolved.", [{ type: "addStirBar", vesselId: "@Beaker" }, put("Beaker", "hotplate"), set("hotplate", { setC: 130, on: true, rpm: 500 }), ...wait(600, 300), read("thermometer", "Beaker"), read("observe", "Beaker")], ["all", ["ev", "heat:hotplate"], ["clear", "Beaker"], ["T", "Beaker", 80, 101]]),
      step("Switch off the heater and cool the beaker in the ice bath until crystals have formed.", [set("hotplate", { on: false, rpm: 0 }), put("Beaker", "icebath"), ...wait(600, 300), read("thermometer", "Beaker"), read("observe", "Beaker")], ["all", ["ev", "station:icebath"], ["ppt", "Beaker", "sol:benzoic"], ["T", "Beaker", -1, 8]]),
      step("Filter off the liquid through a funnel. The crystals stay on the paper.", [pour("Beaker", "Filtrate", 200, { filtered: true })], ["ev", "filter"]),
      step("Weigh the dry crystals.", [put("Beaker", "balance"), read("balance", "Beaker")]),
    ],
    table: { title: "Record", instruments: ["thermometer", "balance", "observe"] },
    calculations: [
      calc("left", "Mass of benzoic acid left in 100 mL of water at 0–2 °C (0.18 g per 100 g)", "g", 0.18, 10),
      calc("rec", "Percentage recovery", "%", ["mul", 100, ["div", ["read", "balance", "Beaker"], ["gram", "benzoic"]]], 2),
    ],
    expected: "All the solid dissolves near 90 °C. White needles form on cooling and about 94% is recovered.",
    conclusion: "State where the sodium chloride went and how you would check the purity of the product.",
    questions: [
      q("Too much solvent leads to", ["higher recovery", "lower recovery", "purer impurity", "no change"], 1, "More product stays dissolved."),
      q("Slow cooling gives crystals that are", ["smaller and less pure", "larger and purer", "coloured", "liquid"], 1, "Impurities have time to be excluded from the lattice."),
      q("The purity of the product is best checked by its", ["mass", "melting point", "volume", "smell"], 1, "A sharp melting point at the literature value indicates purity."),
    ],
  }),

  experiment(32, "distillation", "organic", "Distillation of Ethanol and Water", {
    minutes: 45, refs: ["GMEHLING", "NIST"],
    objective: "Separate ethanol from a mixture with water by simple distillation and follow the boiling temperature.",
    theory: ["A mixture boils when the sum of the partial pressures equals the external pressure. The vapour is richer in the more volatile component.", "As ethanol leaves, the boiling temperature of the liquid in the flask rises.", "Ethanol and water form an azeotrope (95.6% ethanol by mass, 78.2 °C), so distillation cannot give pure ethanol. The model uses van Laar activity coefficients."],
    equations: ["P = x₁γ₁P₁° + x₂γ₂P₂°", "y₁ = x₁γ₁P₁° / P"],
    chemicals: ["ethanol", "water"], equipment: ["roundFlask", "mantle", "condenser", "condReceiver", "thermometer", "clampStand"], safety: ["Ethanol vapour is flammable. Heat with the mantle, never with a flame.", "Never heat a closed system.", "Turn on the condenser water first."],
    setup: [vessel("roundFlask", "Flask"), vessel("condReceiver", "Receiver")],
    steps: [
      step("Put 40 mL of ethanol and 60 mL of water in the flask.", [add("Flask", "ethanol", 40, "mL", null, "liquid"), add("Flask", "water", 60)]),
      step("Place the flask in the heating mantle and the receiver at the end of the condenser.", [put("Flask", "mantle"), put("Receiver", "receiver")]),
      step("Heat until the mixture boils and record the boiling temperature.", [set("mantle", { setC: 130, on: true }), ...wait(330), read("thermometer", "Flask")], ["all", ["ev", "heat:mantle"], ["reads", "thermometer", 1], ["ev", "distillate"]]),
      step("Collect about 30 mL of distillate, reading the temperature from time to time.", times(6, 0).flatMap(() => [...wait(240), read("thermometer", "Flask"), read("volume", "Receiver")]), ["all", ["reads", "thermometer", 4], ["gt", ["vol", "Receiver"], 20]]),
      step("Stop heating and weigh the receiver.", [set("mantle", { on: false }), read("balance", "Receiver")]),
    ],
    table: { title: "Distillation record", instruments: ["thermometer", "volume", "balance"] },
    graph: { title: "Boiling temperature", instrument: "thermometer", x: "time", y: "value", xLabel: "Time (s)", yLabel: "Temperature (°C)" },
    calculations: [
      calc("x", "Mole fraction of ethanol in the starting mixture", "", ["div", ["mol", "ethanol"], ["add", ["mol", "ethanol"], ["mol", "water"]]], 3),
      calc("d", "Density of the distillate", "g/mL", ["div", ["read", "balance", "Receiver"], ["vol", "Receiver"]], 3),
      calc("tb", "First boiling temperature recorded", "°C", ["read", "thermometer", "Flask", 0], 1.5),
    ],
    expected: "Boiling starts near 83 °C and climbs steadily. The distillate is much richer in ethanol than the starting mixture.",
    conclusion: "Explain why the temperature rises during the distillation and why pure ethanol cannot be obtained.",
    questions: [
      q("The first distillate contains mainly", ["water", "ethanol", "air", "equal amounts of both"], 1, "Ethanol is more volatile."),
      q("At lower external pressure the mixture boils at", ["a higher temperature", "a lower temperature", "the same temperature", "100 °C"], 1, "Less vapour pressure is needed."),
      q("An azeotrope is a mixture that", ["cannot boil", "boils without changing composition", "is a compound", "has two layers"], 1, "Liquid and vapour have the same composition."),
    ],
  }),

  experiment(33, "melting-point", "organic", "Melting Point and Purity", {
    workspace: "melting", minutes: 20, refs: ["VOGEL_O", "CRC"], accuracy: "approximate",
    objective: "Measure melting ranges, see how an impurity changes them, and identify an unknown solid.",
    theory: ["A pure crystalline solid melts sharply, usually within 1 °C.", "A soluble impurity lowers the melting point and widens the range, because it lowers the chemical potential of the liquid.", "The simulation uses ideal freezing-point depression with an average enthalpy of fusion of 18 kJ/mol, so depressions are approximate."],
    equations: ["ΔT ≈ R T² x / ΔH(fus)"],
    chemicals: ["benzoic", "salicylic", "urea", "citric", "unknown-solid"], equipment: ["meltingApparatus"], safety: ["The heating block is hot.", "Do not inhale dust of the solids."],
    unknowns: [{ id: "unknown-solid", name: "Unknown solid", base: ["benzoic", "salicylic", "urea", "glucose"] }],
    steps: [
      step("Measure the melting range of pure benzoic acid.", [melt("benzoic")]),
      step("Measure benzoic acid containing 5 mol% impurity.", [melt("benzoic", 0.05)]),
      step("Measure pure salicylic acid and urea for comparison.", [melt("salicylic"), melt("urea")]),
      step("Measure the unknown solid.", [melt("unknown-solid")]),
    ],
    table: { title: "Melting ranges", instruments: ["melting"] },
    calculations: [
      calc("dep", "Drop in the clear point of benzoic acid caused by 5 mol% impurity", "°C", ["sub", ["read", "melting", "benzoic", 0], ["read", "melting", "benzoic", 1]], 5),
      { id: "ident", prompt: "Which substance is the unknown solid?", unit: "", identityOf: "unknown-solid", choices: [["benzoic", "Benzoic acid (122 °C)"], ["salicylic", "Salicylic acid (159 °C)"], ["urea", "Urea (133 °C)"], ["glucose", "Glucose (146 °C)"]] },
    ],
    expected: "Pure benzoic acid melts at 122 °C over less than 1 °C. The impure sample starts to melt several degrees lower and over a wider range.",
    conclusion: "Explain how a mixed melting point confirms an identification.",
    questions: [
      q("A wide, low melting range indicates", ["a pure solid", "an impure solid", "a salt", "a metal"], 1, "Impurities lower and broaden the range."),
      q("Two solids both melt at 133 °C. Their mixture melts at 118–125 °C. They are", ["identical", "different", "both impure", "ionic"], 1, "A mixture of identical solids would still melt at 133 °C."),
      q("Heating too quickly near the melting point gives", ["a value that is too high", "an exact value", "decomposition always", "no melting"], 0, "The thermometer reading runs ahead of the sample."),
    ],
  }),

  experiment(34, "ester-hydrolysis", "organic", "Alkaline Hydrolysis of an Ester", {
    minutes: 35, refs: ["ATKINS", "CRC"],
    objective: "Follow the saponification of ethyl acetate by pH and find its second-order rate constant.",
    theory: ["CH₃COOC₂H₅ + OH⁻ → CH₃COO⁻ + C₂H₅OH. The reaction is first order in each reactant and goes to completion.", "With equal starting concentrations, 1/[OH⁻] = 1/c₀ + k t. A graph of 1/[OH⁻] against time is a straight line of slope k.", "[OH⁻] is found from the pH: [OH⁻] = 10^(pH − 14.00)."],
    equations: ["CH₃COOC₂H₅ + NaOH → CH₃COONa + C₂H₅OH", "1/[OH⁻] = 1/c₀ + k t"],
    chemicals: ["etoac", "naoh"], equipment: ["beaker100", "phMeter", "stopwatch", "pipette"], safety: ["Ethyl acetate is highly flammable.", "Sodium hydroxide is corrosive."],
    setup: [vessel("beaker100", "Reaction")],
    steps: [
      step("Put 40 mL of 0.050 M ethyl acetate solution in the beaker.", [add("Reaction", "etoac", 40, "mL", 0.05, "solution")]),
      step("Add 40 mL of 0.050 M sodium hydroxide, stir and read the pH at once.", [add("Reaction", "naoh", 40, "mL", 0.05, "solution"), rod("Reaction"), read("ph", "Reaction")]),
      step("Read the pH every two minutes for at least 14 minutes.", times(8, 0).flatMap(() => [...wait(120), read("ph", "Reaction")]), ["reads", "ph", 7]),
    ],
    table: { title: "pH against time", instruments: ["ph"] },
    graph: { title: "Second-order plot", instrument: "ph", x: "time", y: "invOH", xLabel: "Time (s)", yLabel: "1/[OH⁻] (L/mol)", fit: "line" },
    calculations: [
      calc("c0", "Starting concentration of OH⁻ after mixing", "mol/L", ["div", ["mul", 0.05, ["ml", "naoh"]], ["add", ["ml", "naoh"], ["ml", "etoac"]]], 3),
      calc("k", "Second-order rate constant k", "L mol⁻¹ s⁻¹", ["k", "etoac-oh"], 8),
      calc("t", "Time for half of the ester to react", "s", ["div", 1, ["mul", ["k", "etoac-oh"], 0.025]], 8),
    ],
    expected: "The pH falls slowly from about 12.4. k is close to 0.11 L mol⁻¹ s⁻¹ and the first half-life is about 360 s.",
    conclusion: "Explain why the half-life gets longer as a second-order reaction proceeds.",
    questions: [
      q("Alkaline ester hydrolysis goes to completion because", ["the acid formed is removed as its salt", "the ester evaporates", "NaOH is a catalyst only", "K is 4"], 0, "Carboxylate does not react back with the alcohol."),
      q("The units of a second-order rate constant are", ["s⁻¹", "mol L⁻¹ s⁻¹", "L mol⁻¹ s⁻¹", "L² mol⁻² s⁻¹"], 2, "rate = k c²."),
      q("The products of saponifying ethyl acetate are", ["acetic acid and ethane", "sodium acetate and ethanol", "ethanoic anhydride", "acetone and water"], 1, "The acyl–oxygen bond is broken by hydroxide."),
    ],
  }),
];
