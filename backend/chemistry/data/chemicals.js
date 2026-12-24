/**
 * Chemical inventory. One record per substance; `forms` lists how it can be dispensed:
 *   solution { c: default mol/L, min, max }        dispensed in mL; `extra` = fixed additives, mol/L
 *   solid    { phase | solid | solubility }        dispensed in g
 *   liquid   (pure liquid, uses density)           dispensed in mL
 *   gas      (ideal gas at 25 deg C, 1 atm)        dispensed in mL
 *   drops    { molPerDrop }                        indicators
 *
 * comp = moles of each tableau component per mole (see species.js), mol = non-ionic molecules.
 * solubility = [[deg C, g per 100 g water], ...]. dHsoln = enthalpy of solution, kJ/mol.
 * ghs = GHS pictogram keys. Physical data: CRC Handbook; hazards: supplier SDS classification.
 */
const chem = (id, name, formula, M, cas, category, data) => ({ id, name, formula, M, cas, category, ...data });
const sol = (c, min = 0.001, max = 2) => ({ c, min, max });
const T = (...rows) => rows;

const list = [
  chem("water", "Distilled water", "H2O", 18.015, "7732-18-5", "solvent", {
    comp: {}, forms: { liquid: {} }, density: 0.997, mp: 0, bp: 100, appearance: "Colourless liquid", ghs: [], hazard: "None.", storage: "Closed wash bottle.", ph: "7.0" }),

  // ---- acids ----
  chem("hcl", "Hydrochloric acid", "HCl", 36.46, "7647-01-0", "acid", {
    comp: { H: 1, Cl: 1 }, forms: { solution: sol(0.1, 0.001, 12) }, density: 1.18, bp: 110, appearance: "Colourless solution", ghs: ["corrosive", "irritant"], hazard: "Corrosive above 1 M; irritating vapour when concentrated.", storage: "Acid cabinet, away from bases and oxidisers.", ph: "Strong acid" }),
  chem("h2so4", "Sulfuric acid", "H2SO4", 98.07, "7664-93-9", "acid", {
    comp: { H: 2, SO4: 1 }, forms: { solution: sol(0.05, 0.001, 18) }, density: 1.84, mp: 10, bp: 337, dHdilution: -72, appearance: "Colourless solution (viscous when concentrated)", ghs: ["corrosive"], hazard: "Severe burns when concentrated; very exothermic on dilution. Always add acid to water.", storage: "Acid cabinet, separate from bases and metals.", ph: "Strong first dissociation, pKa2 1.99" }),
  chem("hno3", "Nitric acid", "HNO3", 63.01, "7697-37-2", "acid", {
    comp: { H: 1, NO3: 1 }, forms: { solution: sol(0.1, 0.001, 6) }, density: 1.42, bp: 122, appearance: "Colourless solution", ghs: ["oxidiser", "corrosive"], hazard: "Oxidising and corrosive. Never mix with organics.", storage: "Oxidiser-compatible acid storage.", ph: "Strong acid" }),
  chem("hoac", "Acetic acid", "CH3COOH", 60.05, "64-19-7", "acid", {
    comp: { H: 1, Ac: 1 }, forms: { solution: sol(0.1, 0.001, 5), liquid: { water: 0 } }, density: 1.049, mp: 16.6, bp: 118, appearance: "Colourless liquid", ghs: ["flammable", "corrosive"], hazard: "Glacial acid is corrosive and flammable.", storage: "Flammables cabinet, away from oxidisers.", ph: "pKa 4.756", organic: true }),
  chem("h3po4", "Phosphoric acid", "H3PO4", 97.99, "7664-38-2", "acid", {
    comp: { H: 3, PO4: 1 }, forms: { solution: sol(0.1, 0.001, 3) }, density: 1.69, mp: 42, appearance: "Colourless solution", ghs: ["corrosive"], hazard: "Corrosive when concentrated.", storage: "Acid cabinet.", ph: "pKa 2.15, 7.20, 12.35" }),
  chem("citric", "Citric acid", "C6H8O7", 192.12, "77-92-9", "acid", {
    comp: { H: 3, Cit: 1 }, forms: { solution: sol(0.1, 0.001, 2), solid: { color: "#fbfbfb", solubility: T([10, 117], [20, 147], [40, 215], [60, 277], [80, 371], [100, 526]) } }, density: 1.665, mp: 153, dHsoln: 18, appearance: "White crystals", ghs: ["irritant"], hazard: "Eye irritant.", storage: "Dry, room temperature.", ph: "pKa 3.13, 4.76, 6.40" }),
  chem("oxalic", "Oxalic acid dihydrate", "H2C2O4·2H2O", 126.07, "6153-56-6", "acid", {
    comp: { H: 2, Ox: 1 }, forms: { solution: sol(0.05, 0.001, 0.5), solid: { color: "#fbfbfb", solubility: T([0, 5], [20, 13], [40, 30], [60, 62], [80, 118]) } }, density: 1.65, mp: 101.5, dHsoln: 37, appearance: "White crystals", ghs: ["harmful"], hazard: "Harmful if swallowed or in contact with skin.", storage: "Closed container, away from oxidisers.", ph: "pKa 1.25, 4.27" }),
  chem("benzoic", "Benzoic acid", "C7H6O2", 122.12, "65-85-0", "organic", {
    comp: { H: 1, Bz: 1 }, forms: { solid: { color: "#fafafa", neutral: "HBz", solubility: T([0, 0.17], [20, 0.29], [25, 0.34], [40, 0.6], [60, 1.2], [80, 2.7], [95, 5.6], [100, 6.8]) } }, density: 1.27, mp: 122.4, bp: 249, dHsoln: 21, appearance: "White crystalline needles or plates", ghs: ["harmful", "corrosive"], hazard: "Causes serious eye damage.", storage: "Dry, room temperature.", ph: "pKa 4.20", organic: true }),
  chem("salicylic", "Salicylic acid", "C7H6O3", 138.12, "69-72-7", "organic", {
    comp: { H: 1, Sal: 1 }, forms: { solution: sol(0.01, 0.0005, 0.015), solid: { color: "#fafafa", neutral: "HSal", solubility: T([0, 0.12], [20, 0.2], [25, 0.24], [40, 0.42], [60, 0.9], [80, 2.3], [100, 6.6]) } }, density: 1.44, mp: 158.6, dHsoln: 26, appearance: "White needles", ghs: ["harmful", "corrosive"], hazard: "Harmful if swallowed.", storage: "Dry, away from light.", ph: "pKa 2.97", organic: true }),

  // ---- bases ----
  chem("naoh", "Sodium hydroxide", "NaOH", 39.997, "1310-73-2", "base", {
    comp: { Na: 1, H: -1 }, forms: { solution: sol(0.1, 0.001, 6), solid: { color: "#f7f7f7", solubility: T([0, 42], [20, 109], [40, 129], [60, 174], [100, 347]) } }, density: 2.13, mp: 318, bp: 1388, dHsoln: -44.5, appearance: "White pellets; colourless solution", ghs: ["corrosive"], hazard: "Severe skin and eye burns; dissolves exothermically.", storage: "Airtight plastic, away from acids and aluminium.", ph: "Strong base" }),
  chem("koh", "Potassium hydroxide", "KOH", 56.11, "1310-58-3", "base", {
    comp: { K: 1, H: -1 }, forms: { solution: sol(0.1, 0.001, 6), solid: { color: "#f7f7f7", solubility: T([0, 97], [20, 112], [40, 134], [60, 154], [100, 178]) } }, density: 2.04, mp: 406, bp: 1327, dHsoln: -57.6, appearance: "White pellets; colourless solution", ghs: ["corrosive", "harmful"], hazard: "Severe burns.", storage: "Airtight plastic, away from acids.", ph: "Strong base" }),
  chem("caoh2", "Calcium hydroxide (limewater)", "Ca(OH)2", 74.09, "1305-62-0", "base", {
    comp: { Ca: 1, H: -2 }, forms: { solution: sol(0.02, 0.001, 0.02), solid: { phase: "CaOH2" } }, density: 2.21, mp: 580, appearance: "White powder; limewater is colourless", ghs: ["corrosive", "irritant"], hazard: "Eye damage; irritating dust.", storage: "Airtight; absorbs CO2.", ph: "Strong base, sparingly soluble" }),
  chem("nh3", "Ammonia solution", "NH3", 17.03, "1336-21-6", "base", {
    comp: { NH3: 1 }, forms: { solution: sol(1, 0.001, 14) }, density: 0.91, appearance: "Colourless solution, pungent", ghs: ["corrosive", "environment"], hazard: "Pungent, corrosive vapour. Use the fume hood.", storage: "Cool, ventilated, away from acids and silver salts.", ph: "pKb 4.75" }),

  // ---- salts ----
  chem("nacl", "Sodium chloride", "NaCl", 58.44, "7647-14-5", "salt", {
    comp: { Na: 1, Cl: 1 }, forms: { solution: sol(0.1, 0.001, 5), solid: { color: "#fdfdfd", solubility: T([0, 35.7], [20, 35.9], [40, 36.4], [60, 37.1], [80, 38], [100, 39.2]) } }, density: 2.16, mp: 800.7, bp: 1465, dHsoln: 3.9, appearance: "White crystals; colourless solution", ghs: [], hazard: "Low hazard.", storage: "Dry." }),
  chem("kcl", "Potassium chloride", "KCl", 74.55, "7447-40-7", "salt", {
    comp: { K: 1, Cl: 1 }, forms: { solution: sol(0.1, 0.001, 4), solid: { color: "#fdfdfd", solubility: T([0, 28], [20, 34.2], [40, 40.1], [60, 45.8], [80, 51.3], [100, 56.3]) } }, density: 1.98, mp: 770, dHsoln: 17.2, appearance: "White crystals; colourless solution", ghs: [], hazard: "Low hazard.", storage: "Dry." }),
  chem("nabr", "Sodium bromide", "NaBr", 102.89, "7647-15-6", "salt", {
    comp: { Na: 1, Br: 1 }, forms: { solution: sol(0.1, 0.001, 2) }, density: 3.21, mp: 747, appearance: "Colourless solution", ghs: [], hazard: "Low hazard.", storage: "Dry." }),
  chem("ki", "Potassium iodide", "KI", 166.0, "7681-11-0", "salt", {
    comp: { K: 1, I: 1 }, forms: { solution: sol(0.1, 0.001, 2), solid: { color: "#fbfaf6", solubility: T([0, 128], [20, 144], [40, 162], [60, 176], [100, 206]) } }, density: 3.12, mp: 681, dHsoln: 20.3, appearance: "White crystals; colourless solution", ghs: ["health"], hazard: "Prolonged exposure affects the thyroid.", storage: "Dark bottle." }),
  chem("kno3", "Potassium nitrate", "KNO3", 101.1, "7757-79-1", "salt", {
    comp: { K: 1, NO3: 1 }, forms: { solution: sol(0.1, 0.001, 2), solid: { color: "#fcfcfc", solubility: T([0, 13.3], [10, 20.9], [20, 31.6], [25, 38.3], [30, 45.8], [40, 63.9], [50, 85.5], [60, 110], [70, 138], [80, 169], [100, 246]) } }, density: 2.11, mp: 334, dHsoln: 34.9, appearance: "White crystals; colourless solution", ghs: ["oxidiser"], hazard: "Oxidiser: keep away from combustible material.", storage: "Dry, away from organics." }),
  chem("nh4cl", "Ammonium chloride", "NH4Cl", 53.49, "12125-02-9", "salt", {
    comp: { NH3: 1, H: 1, Cl: 1 }, forms: { solution: sol(0.1, 0.001, 4), solid: { color: "#fcfcfc", solubility: T([0, 29.4], [20, 37.2], [40, 45.8], [60, 55.3], [80, 65.6], [100, 77.3]) } }, density: 1.52, mp: 338, dHsoln: 14.8, appearance: "White crystals; colourless solution", ghs: ["harmful"], hazard: "Harmful if swallowed; eye irritant.", storage: "Dry." }),
  chem("na2co3", "Sodium carbonate", "Na2CO3", 105.99, "497-19-8", "salt", {
    comp: { Na: 2, CO3: 1 }, forms: { solution: sol(0.1, 0.001, 1.5), solid: { color: "#fbfbfb", solubility: T([0, 7], [20, 21.5], [30, 39.7], [40, 49], [100, 45.5]) } }, density: 2.54, mp: 851, dHsoln: -26.7, appearance: "White powder; colourless solution", ghs: ["irritant"], hazard: "Eye irritant.", storage: "Dry, away from acids.", ph: "Basic salt" }),
  chem("nahco3", "Sodium hydrogencarbonate", "NaHCO3", 84.01, "144-55-8", "salt", {
    comp: { Na: 1, H: 1, CO3: 1 }, forms: { solution: sol(0.1, 0.001, 0.9), solid: { color: "#fcfcfc", solubility: T([0, 6.9], [20, 9.6], [40, 12.7], [60, 16.4]) } }, density: 2.2, dHsoln: 18.7, appearance: "White powder; colourless solution", decomposes: "Decomposes above about 100 °C", ghs: [], hazard: "Low hazard.", storage: "Dry." }),
  chem("caco3", "Calcium carbonate", "CaCO3", 100.09, "471-34-1", "salt", {
    comp: { Ca: 1, CO3: 1 }, forms: { solid: { phase: "CaCO3" } }, density: 2.71, appearance: "White powder or marble chips", decomposes: "Decomposes above about 825 °C", ghs: [], hazard: "Low hazard.", storage: "Dry." }),
  chem("cacl2", "Calcium chloride", "CaCl2", 110.98, "10043-52-4", "salt", {
    comp: { Ca: 1, Cl: 2 }, forms: { solution: sol(0.1, 0.001, 3), solid: { color: "#fbfbfb", solubility: T([0, 59.5], [20, 74.5], [40, 115], [60, 137], [100, 159]) } }, density: 2.15, mp: 772, dHsoln: -82.8, appearance: "White granules; colourless solution", ghs: ["irritant"], hazard: "Eye irritant; dissolves exothermically.", storage: "Airtight (hygroscopic)." }),
  chem("bacl2", "Barium chloride", "BaCl2", 208.23, "10361-37-2", "salt", {
    comp: { Ba: 1, Cl: 2 }, forms: { solution: sol(0.1, 0.001, 1) }, density: 3.86, mp: 962, appearance: "Colourless solution", ghs: ["toxic"], hazard: "Toxic if swallowed.", storage: "Locked poisons cabinet." }),
  chem("srcl2", "Strontium chloride", "SrCl2", 158.53, "10476-85-4", "salt", {
    comp: { Sr: 1, Cl: 2 }, forms: { solution: sol(0.1, 0.001, 2) }, density: 3.05, mp: 874, appearance: "Colourless solution", ghs: ["irritant"], hazard: "Eye damage possible.", storage: "Dry." }),
  chem("licl", "Lithium chloride", "LiCl", 42.39, "7447-41-8", "salt", {
    comp: { Li: 1, Cl: 1 }, forms: { solution: sol(0.1, 0.001, 5) }, density: 2.07, mp: 610, appearance: "Colourless solution", ghs: ["harmful"], hazard: "Harmful if swallowed.", storage: "Airtight (hygroscopic)." }),
  chem("mgso4", "Magnesium sulfate", "MgSO4", 120.37, "7487-88-9", "salt", {
    comp: { Mg: 1, SO4: 1 }, forms: { solution: sol(0.1, 0.001, 2) }, density: 2.66, mp: 1124, appearance: "Colourless solution", ghs: [], hazard: "Low hazard.", storage: "Dry." }),
  chem("mgcl2", "Magnesium chloride", "MgCl2", 95.21, "7786-30-3", "salt", {
    comp: { Mg: 1, Cl: 2 }, forms: { solution: sol(0.1, 0.001, 3) }, density: 2.32, mp: 714, appearance: "Colourless solution", ghs: [], hazard: "Low hazard.", storage: "Airtight." }),
  chem("na2so4", "Sodium sulfate", "Na2SO4", 142.04, "7757-82-6", "salt", {
    comp: { Na: 2, SO4: 1 }, forms: { solution: sol(0.1, 0.001, 1) }, density: 2.66, mp: 884, appearance: "Colourless solution", ghs: [], hazard: "Low hazard.", storage: "Dry." }),
  chem("cuso4", "Copper(II) sulfate pentahydrate", "CuSO4·5H2O", 249.68, "7758-99-8", "salt", {
    comp: { Cu: 1, SO4: 1 }, forms: { solution: sol(0.1, 0.0005, 1.2), solid: { color: "#1f6fc2", solubility: T([0, 23.1], [10, 27.5], [20, 32], [30, 37.8], [40, 44.6], [60, 61.8], [80, 83.8], [100, 114]) } }, density: 2.29, dHsoln: 11.7, appearance: "Blue crystals; blue solution", decomposes: "Loses water of crystallisation from about 100 °C", ghs: ["harmful", "corrosive", "environment"], hazard: "Harmful if swallowed; eye damage; toxic to aquatic life.", storage: "Dry." }),
  chem("agno3", "Silver nitrate", "AgNO3", 169.87, "7761-88-8", "salt", {
    comp: { Ag: 1, NO3: 1 }, forms: { solution: sol(0.1, 0.001, 1) }, density: 4.35, mp: 212, appearance: "Colourless solution", ghs: ["oxidiser", "corrosive", "environment"], hazard: "Stains and burns skin; oxidiser.", storage: "Dark bottle, away from organics and ammonia." }),
  chem("kmno4", "Potassium permanganate", "KMnO4", 158.03, "7722-64-7", "oxidiser", {
    comp: { K: 1, MnO4: 1 }, forms: { solution: sol(0.02, 0.00002, 0.3), solid: { color: "#2d1033", solubility: T([0, 2.8], [20, 6.3], [40, 12.6], [60, 22.1]) } }, density: 2.7, dHsoln: 43.6, appearance: "Dark purple crystals; purple solution", decomposes: "Decomposes above about 240 °C", ghs: ["oxidiser", "harmful", "environment"], hazard: "Strong oxidiser. Never mix with organics or concentrated acids.", storage: "Away from combustible and reducing material." }),
  chem("k2cr2o7", "Potassium dichromate", "K2Cr2O7", 294.18, "7778-50-9", "oxidiser", {
    comp: { K: 2, CrO4: 2, H: 2 }, forms: { solution: sol(0.02, 0.0005, 0.3) }, density: 2.68, mp: 398, appearance: "Orange solution", ghs: ["oxidiser", "toxic", "health", "corrosive", "environment"], hazard: "Carcinogenic chromium(VI): simulated handling only with full protection.", storage: "Locked, away from organics." }),
  chem("k2cro4", "Potassium chromate", "K2CrO4", 194.19, "7789-00-6", "oxidiser", {
    comp: { K: 2, CrO4: 1 }, forms: { solution: sol(0.05, 0.0005, 1) }, density: 2.73, mp: 975, appearance: "Yellow solution", ghs: ["health", "irritant", "environment"], hazard: "Carcinogenic chromium(VI).", storage: "Locked, away from organics." }),
  chem("fecl3", "Iron(III) chloride", "FeCl3", 162.2, "7705-08-0", "salt", {
    comp: { Fe3: 1, Cl: 3 }, forms: { solution: { ...sol(0.05, 0.0005, 1), extra: { H: 0.03, Cl: 0.03 } } }, density: 2.9, mp: 307, appearance: "Yellow-brown solution (in 0.03 M HCl to prevent hydrolysis)", ghs: ["corrosive", "harmful"], hazard: "Corrosive; stains.", storage: "Airtight." }),
  chem("feso4", "Iron(II) sulfate", "FeSO4", 151.91, "7720-78-7", "reducer", {
    comp: { Fe2: 1, SO4: 1 }, forms: { solution: sol(0.1, 0.001, 1) }, density: 3.65, appearance: "Pale green solution", ghs: ["harmful"], hazard: "Harmful if swallowed. Air oxidation is not modelled.", storage: "Freshly prepared, acidified." }),
  chem("nono32pb", "Lead(II) nitrate", "Pb(NO3)2", 331.2, "10099-74-8", "salt", {
    comp: { Pb: 1, NO3: 2 }, forms: { solution: sol(0.1, 0.001, 1) }, density: 4.53, appearance: "Colourless solution", ghs: ["oxidiser", "health", "toxic", "environment"], hazard: "Toxic lead compound: simulated handling only.", storage: "Locked poisons cabinet." }),
  chem("znso4", "Zinc sulfate", "ZnSO4", 161.44, "7733-02-0", "salt", {
    comp: { Zn: 1, SO4: 1 }, forms: { solution: sol(0.1, 0.001, 2) }, density: 3.54, appearance: "Colourless solution", ghs: ["harmful", "corrosive", "environment"], hazard: "Eye damage.", storage: "Dry." }),
  chem("niso4", "Nickel(II) sulfate", "NiSO4", 154.76, "7786-81-4", "salt", {
    comp: { Ni: 1, SO4: 1 }, forms: { solution: sol(0.1, 0.001, 1.5) }, density: 3.68, appearance: "Green solution", ghs: ["health", "harmful", "environment"], hazard: "Carcinogenic and sensitising.", storage: "Locked, dry." }),
  chem("cocl2", "Cobalt(II) chloride", "CoCl2", 129.84, "7646-79-9", "salt", {
    comp: { Co: 1, Cl: 2 }, forms: { solution: sol(0.1, 0.001, 1.5) }, density: 3.36, mp: 737, appearance: "Pink solution", ghs: ["health", "harmful", "environment"], hazard: "Carcinogenic by inhalation; sensitising.", storage: "Locked, dry." }),
  chem("alno33", "Aluminium nitrate", "Al(NO3)3", 213.0, "13473-90-0", "salt", {
    comp: { Al: 1, NO3: 3 }, forms: { solution: sol(0.1, 0.001, 1) }, density: 1.72, appearance: "Colourless solution", ghs: ["oxidiser", "irritant"], hazard: "Oxidiser.", storage: "Dry, away from organics." }),
  chem("mnso4", "Manganese(II) sulfate", "MnSO4", 151.0, "7785-87-7", "salt", {
    comp: { Mn2: 1, SO4: 1 }, forms: { solution: sol(0.1, 0.001, 2) }, density: 3.25, appearance: "Very pale pink, almost colourless solution", ghs: ["health", "environment"], hazard: "Harmful on prolonged exposure.", storage: "Dry." }),
  chem("naoac", "Sodium acetate", "CH3COONa", 82.03, "127-09-3", "salt", {
    comp: { Na: 1, Ac: 1 }, forms: { solution: sol(0.1, 0.001, 4) }, density: 1.53, mp: 324, appearance: "Colourless solution", ghs: [], hazard: "Low hazard.", storage: "Dry.", ph: "Basic salt" }),
  chem("nah2po4", "Sodium dihydrogen phosphate", "NaH2PO4", 119.98, "7558-80-7", "salt", {
    comp: { Na: 1, H: 2, PO4: 1 }, forms: { solution: sol(0.1, 0.001, 2) }, density: 2.36, appearance: "Colourless solution", ghs: [], hazard: "Low hazard.", storage: "Dry." }),
  chem("na2hpo4", "Disodium hydrogen phosphate", "Na2HPO4", 141.96, "7558-79-4", "salt", {
    comp: { Na: 2, H: 1, PO4: 1 }, forms: { solution: sol(0.1, 0.001, 0.5) }, density: 1.7, appearance: "Colourless solution", ghs: [], hazard: "Low hazard.", storage: "Dry." }),
  chem("kscn", "Potassium thiocyanate", "KSCN", 97.18, "333-20-0", "salt", {
    comp: { K: 1, SCN: 1 }, forms: { solution: sol(0.05, 0.0005, 1) }, density: 1.89, mp: 173, appearance: "Colourless solution", ghs: ["harmful"], hazard: "Harmful; do not mix with concentrated acid.", storage: "Dry, away from acids." }),
  chem("k4fecn6", "Potassium hexacyanoferrate(II)", "K4[Fe(CN)6]", 368.34, "13943-58-3", "salt", {
    comp: { K: 4, FeCN: 1 }, forms: { solution: sol(0.05, 0.001, 0.5) }, density: 1.85, appearance: "Pale yellow solution", ghs: ["environment"], hazard: "Do not heat or mix with strong acid.", storage: "Dry, away from acids." }),
  chem("na2s2o3", "Sodium thiosulfate", "Na2S2O3", 158.11, "7772-98-7", "reducer", {
    comp: { Na: 2, S2O3: 1 }, forms: { solution: sol(0.1, 0.001, 1) }, density: 1.67, appearance: "Colourless solution", ghs: [], hazard: "Releases irritating SO2 with acid.", storage: "Closed bottle, away from acids." }),
  chem("na2c2o4", "Sodium oxalate", "Na2C2O4", 134.0, "62-76-0", "reducer", {
    comp: { Na: 2, Ox: 1 }, forms: { solution: sol(0.05, 0.001, 0.25) }, density: 2.34, appearance: "Colourless solution", ghs: ["harmful"], hazard: "Harmful if swallowed.", storage: "Dry." }),

  // ---- oxidisers / iodine ----
  chem("i2ki", "Iodine solution (in KI)", "I2 / KI", 253.8, "7553-56-2", "oxidiser", {
    comp: { I2: 1, K: 3, I: 3 }, forms: { solution: sol(0.05, 0.0005, 0.1) }, appearance: "Red-brown solution", ghs: ["harmful", "environment"], hazard: "Stains skin; harmful vapour.", storage: "Dark, stoppered bottle." }),
  chem("h2o2", "Hydrogen peroxide", "H2O2", 34.01, "7722-84-1", "oxidiser", {
    comp: {}, mol: { H2O2: 1 }, forms: { solution: sol(0.88, 0.001, 1.8) }, density: 1.01, appearance: "Colourless solution (3% ≈ 0.88 M)", ghs: ["oxidiser", "corrosive"], hazard: "Oxidiser; higher strengths are excluded from the simulation.", storage: "Vented bottle, cool, dark." }),
  chem("br2aq", "Bromine water", "Br2", 159.81, "7726-95-6", "oxidiser", {
    comp: {}, mol: { Br2: 1 }, forms: { solution: sol(0.02, 0.001, 0.2) }, appearance: "Orange-brown solution", ghs: ["toxic", "corrosive", "environment"], hazard: "Toxic, corrosive vapour. Fume hood only.", storage: "Fume hood, stoppered." }),

  // ---- metals and solids ----
  chem("zn", "Zinc granules", "Zn", 65.38, "7440-66-6", "metal", { mol: {}, comp: {}, forms: { solid: { solid: "Zn" } }, density: 7.14, mp: 419.5, bp: 907, appearance: "Blue-grey metal granules", ghs: ["environment"], hazard: "Releases hydrogen with acids.", storage: "Dry, away from acids." }),
  chem("mg", "Magnesium ribbon", "Mg", 24.305, "7439-95-4", "metal", { comp: {}, forms: { solid: { solid: "Mg" } }, density: 1.738, mp: 650, bp: 1090, appearance: "Silvery ribbon", ghs: ["flammable"], hazard: "Burns with an intense white flame. Do not look directly at it.", storage: "Dry, away from water and acids." }),
  chem("fe", "Iron filings", "Fe", 55.845, "7439-89-6", "metal", { comp: {}, forms: { solid: { solid: "Fe" } }, density: 7.87, mp: 1538, bp: 2861, appearance: "Dark grey filings", ghs: ["flammable"], hazard: "Fine powder is flammable.", storage: "Dry." }),
  chem("cu", "Copper turnings", "Cu", 63.546, "7440-50-8", "metal", { comp: {}, forms: { solid: { solid: "Cu" } }, density: 8.96, mp: 1084.6, bp: 2562, appearance: "Red-brown metal", ghs: [], hazard: "Low hazard.", storage: "Dry." }),
  chem("mno2", "Manganese(IV) oxide", "MnO2", 86.94, "1313-13-9", "catalyst", { comp: {}, forms: { solid: { solid: "MnO2" } }, density: 5.03, mp: 535, appearance: "Black powder", ghs: ["harmful"], hazard: "Harmful if inhaled.", storage: "Dry." }),
  chem("cuco3", "Copper(II) carbonate", "CuCO3", 123.55, "1184-64-1", "salt", { comp: { Cu: 1, CO3: 1 }, forms: { solid: { phase: "CuCO3" } }, density: 4.0, appearance: "Green powder", decomposes: "Decomposes above about 200 °C", ghs: ["harmful", "irritant"], hazard: "Harmful if swallowed.", storage: "Dry." }),
  chem("co2", "Carbon dioxide gas", "CO2", 44.01, "124-38-9", "gas", { comp: { CO3: 1, H: 2 }, forms: { gas: {} }, appearance: "Colourless gas", ghs: ["gas"], hazard: "Asphyxiant in large quantities.", storage: "Cylinder, secured." }),

  // ---- organic ----
  chem("ethanol", "Ethanol", "C2H5OH", 46.07, "64-17-5", "organic", { comp: {}, mol: { EtOH: 1 }, forms: { liquid: { water: 0 } }, density: 0.789, mp: -114.1, bp: 78.2, appearance: "Colourless liquid", ghs: ["flammable", "irritant"], hazard: "Highly flammable.", storage: "Flammables cabinet.", organic: true }),
  chem("acetone", "Acetone", "C3H6O", 58.08, "67-64-1", "organic", { comp: {}, mol: { Me2CO: 1 }, forms: { liquid: { water: 0 } }, density: 0.784, mp: -94.7, bp: 56.1, appearance: "Colourless liquid", ghs: ["flammable", "irritant"], hazard: "Highly flammable.", storage: "Flammables cabinet.", organic: true }),
  chem("etoac", "Ethyl acetate", "C4H8O2", 88.11, "141-78-6", "organic", { comp: {}, mol: { EtOAc: 1 }, forms: { liquid: { water: 0 }, solution: sol(0.05, 0.001, 0.8) }, density: 0.902, mp: -83.6, bp: 77.1, appearance: "Colourless liquid, fruity odour", ghs: ["flammable", "irritant"], hazard: "Highly flammable.", storage: "Flammables cabinet.", organic: true }),
  chem("benzene", "Benzene", "C6H6", 78.11, "71-43-2", "organic", { comp: {}, mol: { PhH: 1 }, forms: { liquid: { water: 0 } }, density: 0.876, mp: 5.5, bp: 80.1, appearance: "Colourless liquid", ghs: ["flammable", "health", "irritant"], hazard: "Carcinogen: available for simulated solubility tests only.", storage: "Locked flammables cabinet.", organic: true }),
  chem("toluene", "Toluene", "C7H8", 92.14, "108-88-3", "organic", { comp: {}, mol: { PhMe: 1 }, forms: { liquid: { water: 0 } }, density: 0.867, mp: -95, bp: 110.6, appearance: "Colourless liquid", ghs: ["flammable", "health", "irritant"], hazard: "Highly flammable; harmful vapour.", storage: "Flammables cabinet.", organic: true }),
  chem("cyclohexene", "Cyclohexene", "C6H10", 82.14, "110-83-8", "organic", { comp: {}, mol: { C6H10: 1 }, forms: { liquid: { water: 0 } }, density: 0.811, mp: -103.5, bp: 83, appearance: "Colourless liquid", ghs: ["flammable", "harmful", "environment"], hazard: "Highly flammable.", storage: "Flammables cabinet, inhibited.", organic: true }),
  chem("phenol", "Phenol", "C6H5OH", 94.11, "108-95-2", "organic", { comp: { H: 1, PhO: 1 }, forms: { solution: sol(0.05, 0.001, 0.5) }, density: 1.07, mp: 40.5, bp: 181.7, appearance: "Colourless dilute solution", ghs: ["toxic", "corrosive", "health"], hazard: "Toxic by skin absorption.", storage: "Locked, dark.", ph: "pKa 9.99", organic: true }),
  chem("glucose", "Glucose", "C6H12O6", 180.16, "50-99-7", "organic", { comp: {}, mol: { Glc: 1 }, forms: { solution: sol(0.1, 0.001, 2), solid: { color: "#fcfcfc", solubility: T([20, 84], [30, 120], [50, 244], [70, 357]) } }, density: 1.54, mp: 146, dHsoln: 10.9, appearance: "White powder; colourless solution", ghs: [], hazard: "Low hazard.", storage: "Dry.", organic: true }),
  chem("urea", "Urea", "CO(NH2)2", 60.06, "57-13-6", "organic", { comp: {}, mol: { Urea: 1 }, forms: { solution: sol(0.1, 0.001, 5), solid: { color: "#fcfcfc", solubility: T([0, 67], [20, 108], [40, 167], [60, 251], [80, 400]) } }, density: 1.32, mp: 133, dHsoln: 15.4, appearance: "White crystals", ghs: [], hazard: "Low hazard.", storage: "Dry.", organic: true }),

  // ---- reagents ----
  chem("benedict", "Benedict's reagent", "Cu(II)-citrate", 252.6, null, "reagent", { comp: { Na: 9, CO3: 4 }, mol: { CuCit: 1 }, forms: { solution: sol(0.07, 0.07, 0.07) }, appearance: "Blue solution", ghs: ["irritant", "environment"], hazard: "Eye irritant.", storage: "Room temperature.", note: "Carbonate-buffered copper(II) citrate; the complex is treated as inert except towards reducing sugars." }),
  chem("tollens", "Tollens' reagent", "[Ag(NH3)2]OH", 158.94, null, "reagent", { comp: { NH3: 1, H: -1 }, mol: { AgTol: 1 }, forms: { solution: sol(0.05, 0.05, 0.05) }, appearance: "Colourless solution", ghs: ["corrosive", "environment"], hazard: "Prepare fresh; never store (explosive residues form).", storage: "Do not store.", note: "Prepared reagent; its preparation and storage are not simulated." }),
  chem("dnph", "2,4-Dinitrophenylhydrazine reagent", "C6H6N4O4", 198.14, "119-26-6", "reagent", { comp: { H: 2, Cl: 2 }, mol: { DNP: 1 }, forms: { solution: sol(0.02, 0.02, 0.02) }, appearance: "Orange-yellow solution", ghs: ["flammable", "harmful"], hazard: "Solid is explosive when dry.", storage: "Solution only." }),
  chem("dmg", "Dimethylglyoxime solution", "C4H8N2O2", 116.12, "95-45-4", "reagent", { comp: { DMG: 1 }, forms: { solution: sol(0.05, 0.05, 0.05) }, appearance: "Colourless solution", ghs: ["harmful", "flammable"], hazard: "Flammable alcoholic solution.", storage: "Flammables cabinet." }),
  chem("starch", "Starch solution (1%)", "(C6H10O5)n", 162.14, "9005-25-8", "indicator", { comp: {}, mol: { Starch: 1 }, forms: { solution: sol(0.06, 0.06, 0.06) }, appearance: "Colourless, slightly opalescent solution", ghs: [], hazard: "Low hazard.", storage: "Prepare fresh." }),
  chem("crystalviolet", "Crystal violet solution", "C25H30ClN3", 407.98, "548-62-9", "reagent", { comp: { Cl: 1 }, mol: { CV: 1 }, forms: { solution: sol(0.00002, 0.000002, 0.0001) }, appearance: "Violet solution", ghs: ["harmful", "corrosive", "environment"], hazard: "Stains strongly.", storage: "Dark." }),

  // ---- buffers for meter calibration ----
  chem("buffer4", "Buffer solution pH 4.00", "acetate buffer", null, null, "buffer", { comp: { Ac: 1, H: 0.8502, Na: 0.1498 }, forms: { solution: sol(0.1, 0.1, 0.1) }, appearance: "Colourless solution", ghs: [], hazard: "Low hazard.", storage: "Closed bottle.", ph: "4.00" }),
  chem("buffer7", "Buffer solution pH 7.00", "phosphate buffer", null, null, "buffer", { comp: { PO4: 1, H: 1.6133, Na: 1.3867 }, forms: { solution: sol(0.05, 0.05, 0.05) }, appearance: "Colourless solution", ghs: [], hazard: "Low hazard.", storage: "Closed bottle.", ph: "7.00" }),
  chem("buffer10", "Buffer solution pH 10.00", "carbonate buffer", null, null, "buffer", { comp: { CO3: 1, H: 0.677, Na: 1.323 }, forms: { solution: sol(0.05, 0.05, 0.05) }, appearance: "Colourless solution", ghs: [], hazard: "Low hazard.", storage: "Closed bottle.", ph: "10.00" }),

  // ---- indicators (drops) ----
  ...[
    ["phenolphthalein", "Phenolphthalein", "C20H14O4", 318.32, "77-09-8", { phenolphthalein: 7.9e-7 }, "Colourless (acid) to pink (base), pH 8.2–10.0"],
    ["methylorange", "Methyl orange", "C14H14N3NaO3S", 327.33, "547-58-0", { methylOrange: 1.5e-7 }, "Red to yellow-orange, pH 3.1–4.4"],
    ["methylred", "Methyl red", "C15H15N3O2", 269.3, "493-52-7", { methylRed: 1.9e-7 }, "Red to yellow, pH 4.4–6.2"],
    ["btb", "Bromothymol blue", "C27H28Br2O5S", 624.38, "76-59-5", { bromothymolBlue: 1.6e-7 }, "Yellow to blue, pH 6.0–7.6"],
    ["universal", "Universal indicator", "indicator mixture", null, null, { thymolBlue: 1.1e-7, methylRed: 0.8e-7, bromothymolBlue: 1.0e-7, phenolphthalein: 0.9e-7 }, "Red through green to violet, pH 1–11"],
  ].map(([id, name, formula, M, cas, ind, appearance]) => chem(id, name, formula, M, cas, "indicator", { comp: {}, indicator: ind, forms: { drops: { dropMl: 0.05 } }, appearance, ghs: ["flammable"], hazard: "Alcoholic solution, flammable.", storage: "Dropper bottle." })),
];

export const CHEMICALS = list;

export const CHEMICAL_CATEGORIES = {
  acid: "Acids", base: "Bases", salt: "Salts", indicator: "Indicators", organic: "Organic compounds", oxidiser: "Oxidising agents",
  reducer: "Reducing agents", metal: "Metals", catalyst: "Catalysts", reagent: "Test reagents", buffer: "Buffers", gas: "Gases", solvent: "Solvents",
};

export const GHS = {
  corrosive: "Corrosive", irritant: "Irritant", flammable: "Flammable", oxidiser: "Oxidiser", toxic: "Acutely toxic",
  harmful: "Harmful", health: "Serious health hazard", environment: "Hazardous to the aquatic environment", gas: "Compressed gas",
};
