import { experiment, vessel, add, pour, read, set, rod, wait, step, titrate, times, q, calc } from "./dsl.js";

/** Bench ready for a titration. */
const TITRATION = [vessel("burette", "Burette", "burette"), vessel("flask", "Flask", "titration"), { type: "addStirBar", vesselId: "@Flask" }];
/** Coarse portions, then 0.5 mL steps through the end point. */
const PORTIONS = [10, 5, 3, ...times(30, 0.5)];
const TITRATION_EQUIPMENT = ["burette", "clampStand", "flask", "pipette", "phMeter", "stirBar"];
const phGraph = (title, titrant) => ({ title, instrument: "ph", x: "titrantMl", y: "value", xLabel: `${titrant} added (mL)`, yLabel: "pH" });
const TUBES = ["Tube A", "Tube B", "Tube C", "Tube D"];

export default [
  experiment(6, "titration-strong-strong", "analytical", "Strong Acid – Strong Base Titration", {
    objective: "Find the concentration of an unknown hydrochloric acid solution by titration with 0.100 M sodium hydroxide.",
    theory: ["At the equivalence point the amount of base added equals the amount of acid taken: c(acid) V(acid) = c(base) V(base).", "The pH of a strong acid–strong base titration jumps from about 4 to 10 within a fraction of a millilitre, centred at pH 7. Phenolphthalein or bromothymol blue both change inside this jump.", "The equivalence volume is where the curve is steepest (dpH/dV is greatest)."],
    equations: ["HCl + NaOH → NaCl + H₂O", "c₁V₁ = c₂V₂"],
    chemicals: ["unknown-hcl", "naoh", "phenolphthalein"], equipment: TITRATION_EQUIPMENT, safety: ["Sodium hydroxide is corrosive, also when dilute.", "Fill the burette below eye level."], refs: ["VOGEL_Q", "HARRIS"],
    unknowns: [{ id: "unknown-hcl", name: "Unknown hydrochloric acid", base: "hcl", min: 0.082, max: 0.118, step: 0.001 }],
    setup: TITRATION,
    steps: [
      step("Pipette 25.0 mL of the unknown acid into the flask and add 3 drops of phenolphthalein.", [add("Flask", "unknown-hcl", 25), add("Flask", "phenolphthalein", 3, "drops")]),
      step("Fill the burette with 50 mL of 0.100 M sodium hydroxide and switch on the stirrer.", [add("Burette", "naoh", 50, "mL", 0.1, "solution"), set("titration", { rpm: 400 })]),
      step("Read the starting pH.", [read("ph", "Flask")]),
      step("Add base in portions, reading the pH each time. Use 0.5 mL portions or smaller near the end point.", titrate("Burette", "Flask", PORTIONS), ["all", ["reads", "ph", 8], ["pH", "Flask", 9, 14]]),
      step("Continue about 2 mL beyond the end point to complete the curve.", [], ["pH", "Flask", 11, 14]),
    ],
    table: { title: "Titration readings", instruments: ["ph"] }, graph: phGraph("Titration curve", "0.100 M NaOH"),
    calculations: [
      calc("ve", "Equivalence volume of sodium hydroxide", "mL", ["div", ["mul", ["unk", "unknown-hcl"], ["ml", "unknown-hcl", "Flask"]], 0.1], 2.5),
      calc("n", "Amount of acid in the flask", "mol", ["mul", ["unk", "unknown-hcl"], ["div", ["ml", "unknown-hcl", "Flask"], 1000]], 2.5),
      calc("c", "Concentration of the unknown acid", "mol/L", ["unk", "unknown-hcl"], 2.5),
    ],
    expected: "The curve is flat, then rises steeply through pH 7. The first lasting pale pink marks the end point.",
    conclusion: "State the acid concentration with a sensible number of significant figures and comment on the choice of indicator.",
    questions: [
      q("The pH at the equivalence point of this titration is", ["below 7", "7", "above 7", "the same as the starting pH"], 1, "The solution contains only NaCl, which does not hydrolyse."),
      q("Overshooting the end point makes the calculated acid concentration", ["too low", "too high", "unchanged", "zero"], 1, "A larger recorded volume gives a larger calculated amount of acid."),
      q("Adding water to the flask during the titration", ["changes the equivalence volume", "does not change the amount of acid", "adds base", "stops the reaction"], 1, "The number of moles of acid is unaffected."),
    ],
  }),

  experiment(7, "titration-weak-strong", "analytical", "Weak Acid – Strong Base Titration", {
    objective: "Titrate an unknown acetic acid solution with 0.100 M sodium hydroxide and find its concentration and pKₐ.",
    theory: ["Before equivalence the flask holds a buffer of acetic acid and acetate. The pH follows the Henderson–Hasselbalch equation.", "At half the equivalence volume [HA] = [A⁻], so pH = pKₐ.", "At equivalence only acetate remains. It is a weak base, so the pH is about 8.7. The indicator must change on the alkaline side: phenolphthalein fits, methyl orange does not."],
    equations: ["CH₃COOH + NaOH → CH₃COONa + H₂O", "pH = pKₐ + log₁₀([A⁻]/[HA])"],
    chemicals: ["unknown-hoac", "naoh", "phenolphthalein"], equipment: TITRATION_EQUIPMENT, safety: ["Sodium hydroxide is corrosive.", "Acetic acid vapour irritates."], refs: ["VOGEL_Q", "HARRIS"],
    unknowns: [{ id: "unknown-hoac", name: "Unknown acetic acid", base: "hoac", min: 0.082, max: 0.118, step: 0.001 }],
    setup: TITRATION,
    steps: [
      step("Pipette 25.0 mL of the unknown acid into the flask and add 3 drops of phenolphthalein.", [add("Flask", "unknown-hoac", 25), add("Flask", "phenolphthalein", 3, "drops")]),
      step("Fill the burette with 50 mL of 0.100 M sodium hydroxide and switch on the stirrer.", [add("Burette", "naoh", 50, "mL", 0.1, "solution"), set("titration", { rpm: 400 })]),
      step("Read the starting pH.", [read("ph", "Flask")]),
      step("Add base in portions, reading the pH each time. Take several readings around half-equivalence.", titrate("Burette", "Flask", [5, 5, ...times(4, 1), ...times(36, 0.5)]), ["all", ["reads", "ph", 10], ["pH", "Flask", 9.5, 14]]),
      step("Continue about 2 mL beyond the end point.", [], ["pH", "Flask", 11, 14]),
    ],
    table: { title: "Titration readings", instruments: ["ph"] }, graph: phGraph("Titration curve", "0.100 M NaOH"),
    calculations: [
      calc("ve", "Equivalence volume of sodium hydroxide", "mL", ["div", ["mul", ["unk", "unknown-hoac"], ["ml", "unknown-hoac", "Flask"]], 0.1], 2.5),
      calc("c", "Concentration of the unknown acid", "mol/L", ["unk", "unknown-hoac"], 2.5),
      calc("pka", "pKₐ of acetic acid from the half-equivalence point", "", 4.756, 2.5),
    ],
    expected: "The curve starts higher than for a strong acid, has a buffer plateau around pH 4.8 and a smaller jump centred near pH 8.7.",
    conclusion: "Explain why the equivalence point is above pH 7.",
    questions: [
      q("Which indicator suits this titration?", ["Methyl orange", "Methyl red", "Phenolphthalein", "None"], 2, "Its range, pH 8.2–10, lies in the jump."),
      q("At half-equivalence the pH equals", ["7", "pKₐ", "pKₐ + 1", "the starting pH"], 1, "[A⁻] = [HA], so the logarithm is zero."),
      q("The solution at the equivalence point is basic because", ["excess NaOH is present", "acetate hydrolyses", "water is basic", "the acid is strong"], 1, "CH₃COO⁻ + H₂O ⇌ CH₃COOH + OH⁻."),
    ],
  }),

  experiment(8, "titration-strong-weak", "analytical", "Strong Acid – Weak Base Titration", {
    objective: "Find the concentration of an ammonia solution by titration with 0.100 M hydrochloric acid.",
    theory: ["Ammonia is a weak base. As acid is added it is converted to ammonium and the pH falls slowly through a buffer region centred at pKₐ(NH₄⁺) = 9.25.", "At equivalence the solution contains ammonium chloride, a weak acid, so the pH is about 5.3.", "Methyl red changes from yellow to red between pH 6.2 and 4.4, inside the jump. Phenolphthalein would change far too early."],
    equations: ["NH₃ + HCl → NH₄Cl", "pKₐ + pK_b = 14.00"],
    chemicals: ["unknown-nh3", "hcl", "methylred"], equipment: TITRATION_EQUIPMENT, safety: ["Ammonia vapour irritates. Work in the fume hood."], refs: ["VOGEL_Q", "HARRIS"],
    unknowns: [{ id: "unknown-nh3", name: "Unknown ammonia solution", base: "nh3", min: 0.082, max: 0.118, step: 0.001 }],
    setup: TITRATION,
    steps: [
      step("Pipette 25.0 mL of the ammonia solution into the flask and add 3 drops of methyl red.", [add("Flask", "unknown-nh3", 25), add("Flask", "methylred", 3, "drops")]),
      step("Fill the burette with 50 mL of 0.100 M hydrochloric acid and switch on the stirrer.", [add("Burette", "hcl", 50, "mL", 0.1), set("titration", { rpm: 400 })]),
      step("Read the starting pH.", [read("ph", "Flask")]),
      step("Add acid in portions, reading the pH each time, until the indicator turns red.", titrate("Burette", "Flask", [5, 5, ...times(4, 1), ...times(36, 0.5)]), ["all", ["reads", "ph", 10], ["pH", "Flask", 0, 4.5]]),
      step("Continue about 2 mL beyond the end point.", [], ["pH", "Flask", 0, 2.6]),
    ],
    table: { title: "Titration readings", instruments: ["ph"] }, graph: phGraph("Titration curve", "0.100 M HCl"),
    calculations: [
      calc("ve", "Equivalence volume of hydrochloric acid", "mL", ["div", ["mul", ["unk", "unknown-nh3"], ["ml", "unknown-nh3", "Flask"]], 0.1], 2.5),
      calc("c", "Concentration of the ammonia solution", "mol/L", ["unk", "unknown-nh3"], 2.5),
      calc("pkb", "pK_b of ammonia from the half-equivalence point", "", 4.75, 3),
    ],
    expected: "The pH falls from about 11 through a plateau near 9.3 and drops sharply around pH 5.3.",
    conclusion: "Explain why the equivalence point is below pH 7.",
    questions: [
      q("The salt present at equivalence is", ["neutral", "acidic", "basic", "insoluble"], 1, "NH₄⁺ is a weak acid with pKₐ 9.25."),
      q("Phenolphthalein is unsuitable because it", ["reacts with ammonia", "changes before equivalence", "is colourless", "needs heat"], 1, "Its range is pH 8.2–10, in the buffer region."),
      q("The maximum buffering in this titration is at pH", ["4.75", "7.00", "9.25", "11.1"], 2, "At pH = pKₐ of NH₄⁺."),
    ],
  }),

  experiment(9, "buffer-preparation", "analytical", "Buffer Preparation", {
    objective: "Prepare acetate buffers with different base-to-acid ratios and compare their pH with the Henderson–Hasselbalch equation.",
    theory: ["A buffer contains a weak acid and its conjugate base in similar amounts.", "The Henderson–Hasselbalch equation, pH = pKₐ + log₁₀([A⁻]/[HA]), gives the pH from the mixing ratio.", "The pH hardly depends on dilution, because both concentrations change by the same factor."],
    equations: ["pH = pKₐ + log₁₀(n(A⁻)/n(HA))"],
    chemicals: ["hoac", "naoac", "water"], equipment: ["beaker100", "phMeter", "pipette"], safety: ["0.10 M acetic acid is mildly irritating."], refs: ["HARRIS"],
    setup: ["Buffer 1", "Buffer 2", "Buffer 3"].map((l) => vessel("beaker100", l)),
    steps: [
      step("Buffer 1: mix 25 mL of 0.10 M acetic acid and 25 mL of 0.10 M sodium acetate.", [add("Buffer 1", "hoac", 25, "mL", 0.1, "solution"), add("Buffer 1", "naoac", 25, "mL", 0.1)]),
      step("Buffer 2: mix 10 mL of the acid and 40 mL of the acetate.", [add("Buffer 2", "hoac", 10, "mL", 0.1, "solution"), add("Buffer 2", "naoac", 40, "mL", 0.1)]),
      step("Buffer 3: mix 40 mL of the acid and 10 mL of the acetate.", [add("Buffer 3", "hoac", 40, "mL", 0.1, "solution"), add("Buffer 3", "naoac", 10, "mL", 0.1)]),
      step("Measure the pH of the three buffers.", ["Buffer 1", "Buffer 2", "Buffer 3"].map((l) => read("ph", l))),
      step("Add 40 mL of water to Buffer 1 and measure its pH again.", [add("Buffer 1", "water", 40), read("ph", "Buffer 1")]),
    ],
    table: { title: "Buffer pH", instruments: ["ph"] },
    calculations: [
      calc("p1", "Calculated pH of Buffer 1 (pKₐ = 4.76)", "", 4.76, 1),
      calc("p2", "Calculated pH of Buffer 2", "", ["add", 4.756, ["log10", 4]], 1),
      calc("p3", "Calculated pH of Buffer 3", "", ["sub", 4.756, ["log10", 4]], 1),
      calc("shift", "Measured change in the pH of Buffer 1 on dilution", "", ["sub", ["read", "ph", "Buffer 1", -1], ["read", "ph", "Buffer 1", 0]], 5, "Enter final pH minus first pH."),
    ].map((c) => (c.id === "shift" ? { ...c, tolerance: 0.02 } : c)),
    expected: "The pH values are close to 4.76, 5.36 and 4.15. Dilution changes the pH by about 0.01.",
    conclusion: "Say how the ratio, rather than the concentration, controls the pH.",
    questions: [
      q("The best acid for a pH 7.2 buffer has a pKₐ near", ["2.2", "4.8", "7.2", "9.3"], 2, "Buffers work best within one unit of pKₐ."),
      q("Raising [A⁻]/[HA] tenfold changes the pH by", ["0.1", "1", "10", "0"], 1, "log₁₀ 10 = 1."),
      q("Which mixture is a buffer?", ["HCl + NaCl", "NaOH + NaCl", "NH₃ + NH₄Cl", "HNO₃ + KNO₃"], 2, "A weak base with its conjugate acid."),
    ],
  }),

  experiment(10, "buffer-capacity", "analytical", "Buffer Capacity", {
    objective: "Compare how the pH of water and of two acetate buffers changes when the same amount of strong acid is added.",
    theory: ["Buffer capacity β is the amount of strong acid or base per litre needed to change the pH by one unit.", "The conjugate base consumes added acid: A⁻ + H⁺ → HA. More concentrated buffers absorb more.", "Pure water has almost no capacity, so a little acid lowers its pH by several units."],
    equations: ["β = Δn / (V |ΔpH|)", "CH₃COO⁻ + H⁺ → CH₃COOH"],
    chemicals: ["hoac", "naoac", "hcl", "water"], equipment: ["beaker100", "phMeter", "pipette"], safety: ["1.0 M HCl is irritating."], refs: ["HARRIS"],
    setup: ["Water", "Dilute buffer", "Strong buffer"].map((l) => vessel("beaker100", l)),
    steps: [
      step("Put 50 mL of water in the first beaker.", [add("Water", "water", 50)]),
      step("Dilute buffer: 25 mL each of 0.050 M acetic acid and sodium acetate.", [add("Dilute buffer", "hoac", 25, "mL", 0.05, "solution"), add("Dilute buffer", "naoac", 25, "mL", 0.05)]),
      step("Strong buffer: 25 mL each of 0.50 M acetic acid and sodium acetate.", [add("Strong buffer", "hoac", 25, "mL", 0.5, "solution"), add("Strong buffer", "naoac", 25, "mL", 0.5)]),
      step("Measure the three pH values.", ["Water", "Dilute buffer", "Strong buffer"].map((l) => read("ph", l))),
      step("Add 0.50 mL of 1.0 M HCl to each beaker and measure again.", ["Water", "Dilute buffer", "Strong buffer"].flatMap((l) => [add(l, "hcl", 0.5, "mL", 1), read("ph", l)])),
    ],
    table: { title: "pH before and after acid", instruments: ["ph"] },
    calculations: [
      calc("dw", "Change in pH of the water", "", ["sub", ["read", "ph", "Water", -1], ["read", "ph", "Water", 0]], 2),
      calc("dd", "Change in pH of the dilute buffer", "", ["sub", ["read", "ph", "Dilute buffer", -1], ["read", "ph", "Dilute buffer", 0]], 5),
      calc("bd", "Buffer capacity of the dilute buffer", "mol L⁻¹ pH⁻¹", ["div", ["mul", 0.0005, 20], ["abs", ["sub", ["read", "ph", "Dilute buffer", -1], ["read", "ph", "Dilute buffer", 0]]]], 8, "Use V = 0.050 L."),
    ],
    expected: "Water falls by about five units, the dilute buffer by about 0.4 and the strong buffer by about 0.04.",
    conclusion: "Rank the three solutions by capacity and explain the order.",
    questions: [
      q("Capacity is greatest when", ["pH = pKₐ", "pH = 7", "only the acid is present", "the buffer is dilute"], 0, "Equal amounts of acid and base absorb additions both ways."),
      q("Doubling both concentrations makes β", ["half", "unchanged", "double", "zero"], 2, "β is proportional to total buffer concentration."),
      q("Added acid is removed by", ["water", "acetate ion", "sodium ion", "chloride ion"], 1, "It forms acetic acid."),
    ],
  }),

  experiment(11, "precipitation", "analytical", "Precipitation Reactions", {
    objective: "Mix pairs of salt solutions, identify the precipitates and calculate the mass formed from the limiting reagent.",
    theory: ["A precipitate forms when the ion product exceeds the solubility product: Q > Ksp.", "Only the ions that form the solid react. The others are spectators and are left out of the net ionic equation.", "The mass of solid follows from the limiting reagent and the stoichiometric ratio."],
    equations: ["Ag⁺ + Cl⁻ → AgCl(s)", "Pb²⁺ + 2I⁻ → PbI₂(s)", "Ba²⁺ + SO₄²⁻ → BaSO₄(s)", "Cu²⁺ + 2OH⁻ → Cu(OH)₂(s)"],
    chemicals: ["agno3", "nacl", "nono32pb", "ki", "bacl2", "na2so4", "cuso4", "naoh"], equipment: ["testTube", "testTubeRack", "dropper"], safety: ["Lead and barium salts are toxic. Collect all residues.", "Silver nitrate stains skin."], refs: ["VOGEL_I", "CRC"],
    setup: TUBES.map((l) => vessel("testTube", l)),
    steps: [
      step("Tube A: 5 mL of 0.10 M silver nitrate, then 4 mL of 0.10 M sodium chloride. Record what you see.", [add("Tube A", "agno3", 5, "mL", 0.1), add("Tube A", "nacl", 4, "mL", 0.1, "solution"), read("observe", "Tube A")]),
      step("Tube B: 5 mL of 0.10 M lead(II) nitrate, then 5 mL of 0.10 M potassium iodide.", [add("Tube B", "nono32pb", 5, "mL", 0.1), add("Tube B", "ki", 5, "mL", 0.1, "solution"), read("observe", "Tube B")]),
      step("Tube C: 5 mL of 0.10 M barium chloride, then 5 mL of 0.10 M sodium sulfate.", [add("Tube C", "bacl2", 5, "mL", 0.1), add("Tube C", "na2so4", 5, "mL", 0.1), read("observe", "Tube C")]),
      step("Tube D: 5 mL of 0.10 M copper(II) sulfate, then 5 mL of 0.10 M sodium hydroxide.", [add("Tube D", "cuso4", 5, "mL", 0.1, "solution"), add("Tube D", "naoh", 5, "mL", 0.1, "solution"), read("observe", "Tube D")]),
      step("Let the tubes stand for five minutes and watch the solids settle.", [wait(300), read("observe", "Tube B")], ["reads", "observe", 5]),
    ],
    table: { title: "Observations", instruments: ["observe"] },
    calculations: [
      calc("agcl", "Mass of AgCl formed in Tube A (M = 143.32 g/mol)", "g", ["mul", 143.32, ["min", ["mol", "agno3", "Tube A"], ["mol", "nacl", "Tube A"]]], 3),
      calc("pbi2", "Theoretical amount of PbI₂ in Tube B", "mol", ["min", ["mol", "nono32pb", "Tube B"], ["div", ["mol", "ki", "Tube B"], 2]], 3),
      calc("ba", "Theoretical mass of BaSO₄ in Tube C (M = 233.39 g/mol)", "g", ["mul", 233.39, ["min", ["mol", "bacl2", "Tube C"], ["mol", "na2so4", "Tube C"]]], 3),
    ],
    expected: "White curdy AgCl, bright yellow PbI₂, fine white BaSO₄ and pale blue gelatinous Cu(OH)₂.",
    conclusion: "Name the limiting reagent in each tube and the spectator ions.",
    questions: [
      q("The limiting reagent in Tube B is", ["Pb(NO₃)₂", "KI", "neither", "water"], 1, "Each Pb²⁺ needs two I⁻, but equal amounts were mixed."),
      q("The spectator ions in Tube A are", ["Ag⁺ and Cl⁻", "Na⁺ and NO₃⁻", "Ag⁺ and NO₃⁻", "Na⁺ and Cl⁻"], 1, "They stay in solution."),
      q("A precipitate forms when", ["Q < Ksp", "Q = 0", "Q > Ksp", "Ksp = 1"], 2, "The solution is then supersaturated."),
    ],
  }),

  experiment(12, "solubility-product", "analytical", "Solubility Product", {
    objective: "Determine the solubility product of calcium hydroxide by titrating its saturated solution.",
    theory: ["In a saturated solution Ca(OH)₂(s) ⇌ Ca²⁺ + 2OH⁻ is at equilibrium and Ksp = [Ca²⁺][OH⁻]².", "Titration of the clear filtrate with standard acid gives [OH⁻]. Since the solid supplies two OH⁻ per Ca²⁺, [Ca²⁺] = [OH⁻]/2.", "Undissolved solid must be removed first, or it would dissolve during the titration."],
    equations: ["Ca(OH)₂(s) ⇌ Ca²⁺ + 2OH⁻", "Ksp = [OH⁻]³ / 2"],
    chemicals: ["caoh2", "water", "hcl", "phenolphthalein"], equipment: ["beaker250", "funnel", "glassRod", ...TITRATION_EQUIPMENT], safety: ["Calcium hydroxide is an eye irritant."], refs: ["HARRIS", "VOGEL_Q"],
    setup: [vessel("beaker250", "Suspension"), vessel("beaker250", "Filtrate"), ...TITRATION],
    steps: [
      step("Stir 1.0 g of calcium hydroxide with 100 mL of water until no more dissolves.", [add("Suspension", "caoh2", 1, "g"), add("Suspension", "water", 100), rod("Suspension"), wait(300), rod("Suspension"), wait(300)], ["all", ["ev", "add:caoh2"], ["ppt", "Suspension", "CaOH2"]]),
      step("Filter the suspension into the clean beaker.", [pour("Suspension", "Filtrate", 80, { filtered: true })]),
      step("Pipette 50.0 mL of the filtrate into the flask and add 3 drops of phenolphthalein.", [pour("Filtrate", "Flask", 50), add("Flask", "phenolphthalein", 3, "drops")]),
      step("Fill the burette with 0.0500 M hydrochloric acid and titrate until the pink colour disappears, reading the pH after each portion.", [add("Burette", "hcl", 50, "mL", 0.05), set("titration", { rpm: 400 }), read("ph", "Flask"), ...titrate("Burette", "Flask", [10, 5, 3, ...times(12, 0.5)])], ["all", ["reads", "ph", 6], ["pH", "Flask", 0, 5]]),
    ],
    table: { title: "Titration readings", instruments: ["ph"] }, graph: phGraph("Titration of the saturated solution", "0.0500 M HCl"),
    calculations: [
      calc("oh", "[OH⁻] in the saturated solution", "mol/L", ["mul", 2, ["solubility", "CaOH2"]], 5),
      calc("s", "Molar solubility of Ca(OH)₂", "mol/L", ["solubility", "CaOH2"], 5),
      calc("ksp", "Solubility product Ksp", "", ["mul", 4, ["pow", ["solubility", "CaOH2"], 3]], 15),
    ],
    expected: "About 21.5 mL of 0.0500 M acid, so [OH⁻] ≈ 0.0216 M and Ksp ≈ 5 × 10⁻⁶.",
    conclusion: "Compare your Ksp with the literature value 5.0 × 10⁻⁶.",
    questions: [
      q("If solid were left in the flask, Ksp would come out", ["too low", "too high", "unchanged", "negative"], 1, "More solid dissolves as the acid removes OH⁻."),
      q("For a salt MX₂ with solubility s, Ksp equals", ["s²", "2s³", "4s³", "s³"], 2, "[M] = s and [X] = 2s."),
      q("Adding more solid Ca(OH)₂ to a saturated solution", ["raises [OH⁻]", "lowers [OH⁻]", "does not change [OH⁻]", "dissolves completely"], 2, "The solution is already at equilibrium."),
    ],
  }),

  experiment(13, "common-ion", "analytical", "Common-Ion Effect", {
    objective: "Show that calcium hydroxide is less soluble in calcium chloride solution than in water.",
    theory: ["Adding an ion that is already part of an equilibrium shifts it towards the solid (Le Chatelier).", "Ksp stays the same. With extra Ca²⁺ present, a smaller [OH⁻] is enough to satisfy Ksp = [Ca²⁺][OH⁻]².", "The pH of the saturated solution shows the change in [OH⁻] directly."],
    equations: ["Ca(OH)₂(s) ⇌ Ca²⁺ + 2OH⁻", "[OH⁻] = 10^(pH − 14.00)"],
    chemicals: ["caoh2", "water", "cacl2"], equipment: ["beaker100", "glassRod", "phMeter"], safety: ["Calcium hydroxide is an eye irritant."], refs: ["HARRIS"],
    setup: ["In water", "In CaCl2"].map((l) => vessel("beaker100", l)),
    steps: [
      step("Add 50 mL of water to the first beaker and 50 mL of 0.10 M calcium chloride to the second.", [add("In water", "water", 50), add("In CaCl2", "cacl2", 50, "mL", 0.1, "solution")]),
      step("Add 1.0 g of calcium hydroxide to each and stir.", [add("In water", "caoh2", 1, "g"), add("In CaCl2", "caoh2", 1, "g"), rod("In water"), rod("In CaCl2")]),
      step("Wait until both solutions are saturated.", [wait(300), rod("In water"), rod("In CaCl2"), wait(300)], ["all", ["ppt", "In water", "CaOH2"], ["ppt", "In CaCl2", "CaOH2"]]),
      step("Measure both pH values.", [read("ph", "In water"), read("ph", "In CaCl2")]),
    ],
    table: { title: "pH of the saturated solutions", instruments: ["ph"] },
    calculations: [
      calc("ohw", "[OH⁻] in the saturated solution in water", "mol/L", ["mul", 2, ["solubility", "CaOH2"]], 6),
      calc("ohc", "[OH⁻] in the saturated solution in 0.10 M CaCl₂", "mol/L", ["mul", 2, ["solubility", "CaOH2", { Ca: 0.1, Cl: 0.2 }]], 6),
      calc("sc", "Molar solubility of Ca(OH)₂ in 0.10 M CaCl₂", "mol/L", ["solubility", "CaOH2", { Ca: 0.1, Cl: 0.2 }], 6),
    ],
    expected: "pH about 12.33 in water and 11.84 in calcium chloride. The solubility falls to about a third.",
    conclusion: "Explain why the solubility changed although Ksp did not.",
    questions: [
      q("The common ion in this experiment is", ["OH⁻", "Ca²⁺", "Cl⁻", "H⁺"], 1, "Both CaCl₂ and Ca(OH)₂ supply Ca²⁺."),
      q("The common-ion effect changes", ["Ksp", "the solubility", "the molar mass", "the temperature"], 1, "Ksp depends only on temperature."),
      q("AgCl is least soluble in", ["water", "0.1 M NaNO₃", "0.1 M NaCl", "1 M NH₃"], 2, "Chloride is a common ion; ammonia dissolves AgCl as a complex."),
    ],
  }),

  experiment(14, "conductometric-titration", "analytical", "Conductometric Titration", {
    objective: "Find the concentration of hydrochloric acid from the minimum in conductivity during titration with sodium hydroxide.",
    theory: ["H⁺ conducts far better than other ions (λ = 350 S cm² mol⁻¹, against 50 for Na⁺).", "Before equivalence H⁺ is replaced by Na⁺ and the conductivity falls. After equivalence excess OH⁻ (λ = 198) makes it rise.", "Two straight lines cross at the equivalence point. A concentrated titrant keeps dilution small."],
    equations: ["H⁺ + Cl⁻ + Na⁺ + OH⁻ → Na⁺ + Cl⁻ + H₂O"],
    chemicals: ["unknown-hcl", "naoh", "water"], equipment: ["burette", "clampStand", "beaker250", "conductivityMeter", "stirBar"], safety: ["1.0 M sodium hydroxide is corrosive."], refs: ["VOGEL_Q", "CRC"],
    unknowns: [{ id: "unknown-hcl", name: "Unknown hydrochloric acid", base: "hcl", min: 0.07, max: 0.12, step: 0.002 }],
    setup: [vessel("burette", "Burette", "burette"), vessel("beaker250", "Beaker", "titration"), { type: "addStirBar", vesselId: "@Beaker" }],
    steps: [
      step("Pipette 50.0 mL of the acid into the beaker and add 100 mL of water.", [add("Beaker", "unknown-hcl", 50), add("Beaker", "water", 100)]),
      step("Fill the burette with 1.00 M sodium hydroxide, switch on the stirrer and take the first reading.", [add("Burette", "naoh", 20, "mL", 1, "solution"), set("titration", { rpm: 400 }), read("conductivity", "Beaker")]),
      step("Add 0.5 mL portions of base, reading the conductivity after each, until it has clearly risen again.", titrate("Burette", "Beaker", times(20, 0.5), "conductivity"), ["all", ["reads", "conductivity", 10], ["pH", "Beaker", 11.5, 14]]),
    ],
    table: { title: "Conductivity readings", instruments: ["conductivity"] },
    graph: { title: "Conductometric titration", instrument: "conductivity", x: "titrantMl", y: "value", xLabel: "1.00 M NaOH added (mL)", yLabel: "Conductivity (mS/cm)" },
    calculations: [
      calc("ve", "Volume of base at the intersection of the two lines", "mL", ["mul", ["unk", "unknown-hcl"], ["ml", "unknown-hcl", "Beaker"]], 4),
      calc("c", "Concentration of the acid", "mol/L", ["unk", "unknown-hcl"], 4),
    ],
    expected: "A V-shaped graph. The left arm is steeper because H⁺ is the best conductor.",
    conclusion: "Explain why this method needs no indicator and still works for coloured solutions.",
    questions: [
      q("The conductivity falls at first because", ["ions are removed", "H⁺ is replaced by slower Na⁺", "water is added", "HCl evaporates"], 1, "The number of ions stays the same, but Na⁺ conducts less."),
      q("The titrant is more concentrated than the acid in order to", ["speed the reaction", "limit dilution", "raise the temperature", "avoid bubbles"], 1, "Dilution would bend the straight lines."),
      q("After the equivalence point the conductivity rises because of excess", ["H⁺", "Cl⁻", "OH⁻", "H₂O"], 2, "OH⁻ also has a high molar conductivity."),
    ],
  }),

  experiment(15, "cation-analysis", "analytical", "Qualitative Analysis of Cations", {
    objective: "Identify the metal ion in an unknown solution from its reactions with standard reagents.",
    accuracy: "qualitative",
    theory: ["Many metal ions give precipitates of characteristic colour with hydroxide, ammonia, iodide or hexacyanoferrate(II).", "Behaviour in excess reagent matters too. Zn(OH)₂ and Al(OH)₃ dissolve in excess NaOH; Cu(OH)₂ and Ni(OH)₂ dissolve in excess ammonia as complexes.", "One positive test suggests an ion. A second, independent test confirms it."],
    equations: ["Cu²⁺ + 4NH₃ ⇌ [Cu(NH₃)₄]²⁺", "Zn(OH)₂ + 2OH⁻ ⇌ [Zn(OH)₄]²⁻", "4Fe³⁺ + 3[Fe(CN)₆]⁴⁻ → Fe₄[Fe(CN)₆]₃(s)", "Pb²⁺ + 2I⁻ → PbI₂(s)"],
    chemicals: ["unknown-cation", "naoh", "nh3", "ki", "k4fecn6"], equipment: ["testTube", "testTubeRack", "dropper"], safety: ["Treat the unknown as toxic.", "Use ammonia in the fume hood."], refs: ["VOGEL_I"],
    unknowns: [{ id: "unknown-cation", name: "Unknown metal salt solution", base: ["cuso4", "niso4", "znso4", "nono32pb", "fecl3", "alno33"], conc: 0.05 }],
    setup: TUBES.map((l) => vessel("testTube", l)),
    steps: [
      step("Put 2 mL of the unknown solution in each of the four tubes and note its colour.", [...TUBES.map((l) => add(l, "unknown-cation", 2)), read("observe", "Tube A")], ["ev", "add:unknown-cation", 4]),
      step("Tube A: add 0.10 M sodium hydroxide drop by drop (4 mL), observe, then add 4 mL of 6 M NaOH.", [add("Tube A", "naoh", 4, "mL", 0.1, "solution"), read("observe", "Tube A"), add("Tube A", "naoh", 4, "mL", 6, "solution"), read("observe", "Tube A")]),
      step("Tube B: add 0.5 mL of 1 M ammonia, observe, then add 5 mL of 5 M ammonia.", [add("Tube B", "nh3", 0.5, "mL", 1), read("observe", "Tube B"), add("Tube B", "nh3", 5, "mL", 5), read("observe", "Tube B")]),
      step("Tube C: add 2 mL of 0.10 M potassium iodide.", [add("Tube C", "ki", 2, "mL", 0.1, "solution"), read("observe", "Tube C")]),
      step("Tube D: add 2 mL of 0.05 M potassium hexacyanoferrate(II).", [add("Tube D", "k4fecn6", 2, "mL", 0.05), read("observe", "Tube D")]),
    ],
    table: { title: "Test results", instruments: ["observe"] },
    calculations: [{ id: "ion", prompt: "Which metal ion is in the unknown?", unit: "", identityOf: "unknown-cation", choices: [["cuso4", "Cu²⁺"], ["niso4", "Ni²⁺"], ["znso4", "Zn²⁺"], ["nono32pb", "Pb²⁺"], ["fecl3", "Fe³⁺"], ["alno33", "Al³⁺"]] }],
    expected: "Cu²⁺: pale blue solid, deep blue with excess ammonia. Ni²⁺: green solid, blue with ammonia. Zn²⁺: white solid soluble in excess NaOH and in ammonia. Al³⁺: white, soluble in NaOH only. Pb²⁺: yellow with iodide. Fe³⁺: brown with NaOH, dark blue with hexacyanoferrate(II).",
    conclusion: "List the tests that identify the ion and those that rule out the others.",
    questions: [
      q("Which reagent separates Zn²⁺ from Al³⁺?", ["Dilute NaOH", "Excess ammonia", "Water", "HCl"], 1, "Only zinc hydroxide dissolves, as [Zn(NH₃)₄]²⁺."),
      q("A dark blue precipitate with K₄[Fe(CN)₆] shows", ["Cu²⁺", "Zn²⁺", "Fe³⁺", "Pb²⁺"], 2, "Prussian blue."),
      q("The deep blue solution with excess ammonia contains", ["Cu(OH)₂", "[Cu(NH₃)₄]²⁺", "CuSO₄", "Cu"], 1, "The tetraammine complex."),
    ],
  }),

  experiment(16, "anion-analysis", "analytical", "Qualitative Analysis of Anions", {
    objective: "Identify the anion in an unknown sodium or potassium salt solution.",
    accuracy: "qualitative",
    theory: ["Halides precipitate with silver nitrate: AgCl is white, AgBr cream and AgI yellow. Only AgCl dissolves readily in dilute ammonia.", "Sulfate gives white BaSO₄, which does not dissolve in acid.", "Carbonate releases CO₂ when acid is added."],
    equations: ["Ag⁺ + X⁻ → AgX(s)", "Ba²⁺ + SO₄²⁻ → BaSO₄(s)", "CO₃²⁻ + 2H⁺ → CO₂(g) + H₂O", "AgCl + 2NH₃ ⇌ [Ag(NH₃)₂]⁺ + Cl⁻"],
    chemicals: ["unknown-anion", "agno3", "nh3", "bacl2", "hcl"], equipment: ["testTube", "testTubeRack", "dropper"], safety: ["Barium chloride is toxic.", "Silver nitrate stains skin."], refs: ["VOGEL_I"],
    unknowns: [{ id: "unknown-anion", name: "Unknown salt solution", base: ["nacl", "nabr", "ki", "na2so4", "na2co3"], conc: 0.1 }],
    setup: ["Tube A", "Tube B", "Tube C"].map((l) => vessel("testTube", l)),
    steps: [
      step("Put 3 mL of the unknown solution in each tube.", ["Tube A", "Tube B", "Tube C"].map((l) => add(l, "unknown-anion", 3))),
      step("Tube A: add 3 mL of 0.10 M silver nitrate and record the colour of any solid.", [add("Tube A", "agno3", 3, "mL", 0.1), read("observe", "Tube A")]),
      step("Tube A: add 6 mL of 5 M ammonia and see whether the solid dissolves.", [add("Tube A", "nh3", 6, "mL", 5), read("observe", "Tube A")]),
      step("Tube B: add 3 mL of 0.10 M barium chloride, observe, then add 3 mL of 1 M hydrochloric acid.", [add("Tube B", "bacl2", 3, "mL", 0.1), read("observe", "Tube B"), add("Tube B", "hcl", 3, "mL", 1), wait(3), read("observe", "Tube B")]),
      step("Tube C: add 3 mL of 1 M hydrochloric acid and look for gas.", [add("Tube C", "hcl", 3, "mL", 1), wait(2), read("observe", "Tube C"), read("gas", "Tube C")]),
    ],
    table: { title: "Test results", instruments: ["observe", "gas"] },
    calculations: [{ id: "ion", prompt: "Which anion is in the unknown?", unit: "", identityOf: "unknown-anion", choices: [["nacl", "Cl⁻"], ["nabr", "Br⁻"], ["ki", "I⁻"], ["na2so4", "SO₄²⁻"], ["na2co3", "CO₃²⁻"]] }],
    expected: "Cl⁻: white, soluble in ammonia. Br⁻: cream, mostly insoluble. I⁻: yellow, insoluble. SO₄²⁻: white BaSO₄ that stays in acid. CO₃²⁻: BaCO₃ dissolves in acid with bubbles.",
    conclusion: "Give the evidence for your identification.",
    questions: [
      q("Why is acid added after barium chloride?", ["To dissolve BaSO₄", "To show the solid is not BaCO₃", "To cool the tube", "To colour the solid"], 1, "BaCO₃ dissolves in acid, BaSO₄ does not."),
      q("The silver halide that dissolves in dilute ammonia is", ["AgI", "AgBr", "AgCl", "none"], 2, "It has the largest Ksp of the three."),
      q("The gas from a carbonate and acid", ["relights a splint", "turns limewater milky", "burns with a pop", "smells of ammonia"], 1, "It is carbon dioxide."),
    ],
  }),
];
