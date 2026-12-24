import { experiment, vessel, add, read, set, scan, flame, step, titrate, times, q, calc } from "./dsl.js";

export default [
  experiment(24, "flame-tests", "inorganic", "Flame Tests", {
    workspace: "flame", minutes: 20, level: "Foundation", refs: ["VOGEL_I", "NIST"], accuracy: "qualitative",
    objective: "Identify metal ions from the colour they give to a flame and calculate the energy of an emitted photon.",
    theory: ["Heat promotes outer electrons to higher energy levels. When they fall back they emit light of fixed wavelengths.", "The set of wavelengths is characteristic of the element, so the flame colour identifies it.", "The photon energy is E = hc/λ. Sodium's yellow light at 589 nm is so intense that traces of it hide other colours."],
    equations: ["E = h c / λ"],
    chemicals: ["licl", "nacl", "kcl", "cacl2", "srcl2", "bacl2", "cuso4"], equipment: ["flameStation"], safety: ["Tie back long hair and keep flammables away from the burner.", "Barium salts are toxic."],
    steps: [
      step("Test lithium chloride, sodium chloride and potassium chloride. Clean the loop between samples.", ["licl", "nacl", "kcl"].map(flame)),
      step("Test calcium chloride, strontium chloride and barium chloride.", ["cacl2", "srcl2", "bacl2"].map(flame)),
      step("Test copper(II) sulfate.", [flame("cuso4")]),
    ],
    table: { title: "Flame colours", instruments: ["flame"] },
    calculations: [
      calc("na", "Energy of one sodium photon at 589.0 nm (h = 6.626 × 10⁻³⁴ J s, c = 2.998 × 10⁸ m/s)", "J", 3.3727e-19, 1, "Type powers of ten as 3.4e-19."),
      calc("li", "Energy of one mole of lithium photons at 670.8 nm", "kJ/mol", 178.33, 1),
    ],
    expected: "Li crimson, Na intense yellow, K lilac, Ca orange-red, Sr scarlet, Ba apple green, Cu blue-green.",
    conclusion: "Explain why different elements give different colours.",
    questions: [
      q("Flame colours come from", ["burning of the metal", "electrons falling to lower levels", "the anion", "water vapour"], 1, "Emission follows excitation."),
      q("The light with the most energy per photon is", ["red", "yellow", "green", "violet"], 3, "It has the shortest wavelength."),
      q("Cobalt-blue glass is used when testing for potassium to", ["cool the flame", "absorb sodium's yellow light", "colour the salt", "protect the loop"], 1, "It lets the lilac through."),
    ],
  }),

  experiment(25, "complex-formation", "inorganic", "Complex Formation", {
    minutes: 25, refs: ["VOGEL_I", "HARRIS"],
    objective: "Form ammine and thiocyanate complexes and see how ligands change colour and solubility.",
    theory: ["A complex forms when ligands donate electron pairs to a metal ion.", "A large formation constant can dissolve a precipitate by removing the free metal ion: AgCl(s) + 2NH₃ ⇌ [Ag(NH₃)₂]⁺ + Cl⁻.", "Ammonia first acts as a base and precipitates Cu(OH)₂. In excess it acts as a ligand and the solid dissolves."],
    equations: ["Cu²⁺ + 4NH₃ ⇌ [Cu(NH₃)₄]²⁺", "AgCl(s) + 2NH₃ ⇌ [Ag(NH₃)₂]⁺ + Cl⁻", "Fe³⁺ + SCN⁻ ⇌ [Fe(SCN)]²⁺"],
    chemicals: ["cuso4", "nh3", "agno3", "nacl", "fecl3", "kscn"], equipment: ["testTube", "testTubeRack", "dropper"], safety: ["Use ammonia in the fume hood.", "Discard silver–ammonia solutions at once; they must not be stored."],
    setup: ["Copper", "Silver", "Iron"].map((l) => vessel("testTube", l)),
    steps: [
      step("Copper tube: 4 mL of 0.10 M copper(II) sulfate. Add 0.4 mL of 1 M ammonia and observe.", [add("Copper", "cuso4", 4, "mL", 0.1, "solution"), add("Copper", "nh3", 0.4, "mL", 1), read("observe", "Copper")]),
      step("Add 5 mL of 5 M ammonia to the copper tube and observe.", [add("Copper", "nh3", 5, "mL", 5), read("observe", "Copper")]),
      step("Silver tube: mix 3 mL each of 0.10 M silver nitrate and 0.10 M sodium chloride and observe.", [add("Silver", "agno3", 3, "mL", 0.1), add("Silver", "nacl", 3, "mL", 0.1, "solution"), read("observe", "Silver")]),
      step("Add 8 mL of 5 M ammonia to the silver tube and observe.", [add("Silver", "nh3", 8, "mL", 5), read("observe", "Silver")]),
      step("Iron tube: mix 4 mL of 0.0050 M iron(III) chloride and 4 mL of 0.0050 M potassium thiocyanate and observe.", [add("Iron", "fecl3", 4, "mL", 0.005), add("Iron", "kscn", 4, "mL", 0.005), read("observe", "Iron")]),
    ],
    table: { title: "Observations", instruments: ["observe"] },
    calculations: [
      calc("k", "Equilibrium constant of AgCl(s) + 2NH₃ ⇌ [Ag(NH₃)₂]⁺ + Cl⁻ (Ksp = 1.82 × 10⁻¹⁰, β₂ = 1.70 × 10⁷)", "", ["mul", ["ksp", "AgCl"], ["stability", "AgNH32"]], 3),
      calc("cn", "Coordination number of copper in [Cu(NH₃)₄]²⁺", "", 4, 0),
      calc("ncu", "Amount of ammonia needed to convert the copper in the tube completely to the complex", "mol", ["mul", 4, ["mol", "cuso4", "Copper"]], 3),
    ],
    expected: "Pale blue Cu(OH)₂ dissolves to a deep blue solution. White AgCl dissolves completely. The iron tube turns orange-red.",
    conclusion: "Explain how a ligand can dissolve a sparingly soluble salt.",
    questions: [
      q("In [Cu(NH₃)₄]²⁺ ammonia is a", ["Brønsted acid", "Lewis base", "reducing agent", "counter ion"], 1, "It donates a lone pair."),
      q("AgI does not dissolve in ammonia because", ["its Ksp is too small", "it is coloured", "iodide is a ligand", "ammonia is weak"], 0, "The overall constant is far below 1."),
      q("The first precipitate with a little ammonia is", ["CuSO₄", "Cu(OH)₂", "CuO", "Cu"], 1, "Ammonia supplies OH⁻."),
    ],
  }),

  experiment(26, "coordination-chemistry", "inorganic", "Coordination Chemistry and Ligand Field Splitting", {
    minutes: 30, refs: ["ATKINS", "CRC"], accuracy: "approximate",
    objective: "Compare the visible spectra of aqua and ammine complexes and calculate the ligand field splitting.",
    theory: ["Ligands split the d orbitals of a transition-metal ion. Light with energy equal to the gap is absorbed.", "The colour seen is what remains after absorption. Strong-field ligands such as NH₃ give a larger gap than H₂O, so absorption moves to shorter wavelength.", "Taking the main d–d band as the gap, Δ = N_A h c/λ(max) = 1.196 × 10⁵/λ kJ/mol with λ in nm. For real copper(II) complexes this is an approximation because the band contains several transitions."],
    equations: ["Δ = N_A h c / λ(max)", "[Cu(H₂O)₆]²⁺ + 4NH₃ ⇌ [Cu(NH₃)₄(H₂O)₂]²⁺ + 4H₂O"],
    chemicals: ["cuso4", "nh3", "niso4", "cocl2", "water"], equipment: ["beaker100", "spectrophotometer"], safety: ["Nickel and cobalt salts are carcinogenic and sensitising. Handle in the simulation only."],
    setup: ["Cu ammine", "Ni aqua", "Ni ammine", "Co aqua"].map((l) => vessel("beaker100", l)),
    steps: [
      step("Cu ammine: 10 mL of 0.10 M copper(II) sulfate and 30 mL of 5 M ammonia. Scan the spectrum.", [add("Cu ammine", "cuso4", 10, "mL", 0.1, "solution"), add("Cu ammine", "nh3", 30, "mL", 5), scan("Cu ammine")]),
      step("Ni aqua: 40 mL of 0.20 M nickel(II) sulfate. Scan the spectrum.", [add("Ni aqua", "niso4", 40, "mL", 0.2), scan("Ni aqua")]),
      step("Ni ammine: 20 mL of 0.20 M nickel(II) sulfate and 20 mL of 14 M ammonia. Scan the spectrum.", [add("Ni ammine", "niso4", 20, "mL", 0.2), add("Ni ammine", "nh3", 20, "mL", 14), scan("Ni ammine")]),
      step("Co aqua: 40 mL of 0.10 M cobalt(II) chloride. Scan the spectrum.", [add("Co aqua", "cocl2", 40, "mL", 0.1), scan("Co aqua")]),
      step("Record the colour of each solution.", ["Cu ammine", "Ni aqua", "Ni ammine", "Co aqua"].map((l) => read("observe", l))),
    ],
    table: { title: "Spectra and colours", instruments: ["scan", "observe"] },
    calculations: [
      calc("cu", "λ(max) of [Cu(NH₃)₄]²⁺", "nm", ["read", "scan", "Cu ammine"], 1.5),
      calc("dcu", "Ligand field splitting Δ for [Cu(NH₃)₄]²⁺", "kJ/mol", ["div", 119627, ["read", "scan", "Cu ammine"]], 2),
      calc("co", "λ(max) of [Co(H₂O)₆]²⁺", "nm", ["read", "scan", "Co aqua"], 1.5),
    ],
    expected: "The copper ammine absorbs near 600 nm. Nickel bands move to shorter wavelength when ammonia replaces water. Cobalt(II) in water absorbs near 511 nm and looks pink.",
    conclusion: "Place H₂O and NH₃ in the spectrochemical series and justify the order.",
    questions: [
      q("A complex that absorbs orange light looks", ["orange", "blue", "red", "colourless"], 1, "The complementary colour is transmitted."),
      q("Replacing H₂O by NH₃ moves λ(max) to", ["longer wavelength", "shorter wavelength", "zero", "the same value"], 1, "Δ increases."),
      q("Zn²⁺ solutions are colourless because zinc has", ["no electrons", "a full 3d subshell", "a small radius", "one unpaired electron"], 1, "No d–d transition is possible."),
    ],
  }),

  experiment(27, "redox-titration", "inorganic", "Redox Titration with Permanganate", {
    minutes: 30, refs: ["VOGEL_Q"],
    objective: "Find the concentration of an iron(II) sulfate solution by titration with 0.0200 M potassium permanganate.",
    theory: ["In acid each permanganate ion accepts five electrons and each iron(II) ion gives one, so they react 1 : 5.", "Permanganate is its own indicator. The first drop in excess leaves a permanent pink colour.", "Sulfuric acid is used. Hydrochloric acid would be oxidised and nitric acid would oxidise the iron."],
    equations: ["MnO₄⁻ + 5Fe²⁺ + 8H⁺ → Mn²⁺ + 5Fe³⁺ + 4H₂O", "n(Fe²⁺) = 5 n(MnO₄⁻)"],
    chemicals: ["unknown-fe", "h2so4", "kmno4"], equipment: ["burette", "clampStand", "flask", "pipette", "stirBar"], safety: ["Permanganate is a strong oxidiser and stains.", "Dilute sulfuric acid is irritating."],
    unknowns: [{ id: "unknown-fe", name: "Unknown iron(II) sulfate", base: "feso4", min: 0.08, max: 0.12, step: 0.002 }],
    setup: [vessel("burette", "Burette", "burette"), vessel("flask", "Flask", "titration"), { type: "addStirBar", vesselId: "@Flask" }],
    steps: [
      step("Pipette 25.0 mL of the iron(II) solution into the flask and add 25 mL of 1.0 M sulfuric acid.", [add("Flask", "unknown-fe", 25), add("Flask", "h2so4", 25, "mL", 1)]),
      step("Fill the burette with 0.0200 M potassium permanganate and switch on the stirrer.", [add("Burette", "kmno4", 50, "mL", 0.02, "solution"), set("titration", { rpm: 400 })]),
      step("Add permanganate in portions, observing the colour, until a faint pink colour remains.", titrate("Burette", "Flask", [10, 5, 3, ...times(16, 1)], "observe"), ["all", ["reads", "observe", 5], ["gt", ["conc", "MnO4", "Flask"], 1e-6]]),
    ],
    table: { title: "Titration record", instruments: ["observe"] },
    calculations: [
      calc("v", "Volume of permanganate at the end point", "mL", ["div", ["mul", ["unk", "unknown-fe"], ["ml", "unknown-fe", "Flask"]], 0.1], 5, "Smaller portions near the end point give a better value."),
      calc("c", "Concentration of the iron(II) sulfate", "mol/L", ["unk", "unknown-fe"], 5),
      calc("m", "Mass of iron in 1.00 L of the solution (M = 55.85 g/mol)", "g", ["mul", 55.845, ["unk", "unknown-fe"]], 5),
    ],
    expected: "Each portion is decolourised until the iron(II) is used up. The flask then turns pink.",
    conclusion: "Report the iron(II) concentration and explain why no indicator was added.",
    questions: [
      q("The oxidation number of manganese changes from", ["+7 to +2", "+7 to +4", "+4 to +2", "+6 to +2"], 0, "MnO₄⁻ is reduced to Mn²⁺."),
      q("The oxidising agent is", ["Fe²⁺", "MnO₄⁻", "H⁺", "SO₄²⁻"], 1, "It gains electrons."),
      q("Without enough acid the mixture would", ["react faster", "give brown MnO₂", "turn green", "freeze"], 1, "Permanganate is then reduced only to manganese(IV)."),
    ],
  }),
];
