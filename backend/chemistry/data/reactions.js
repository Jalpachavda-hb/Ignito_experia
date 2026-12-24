/**
 * Reactions that are not aqueous equilibria: redox, displacement, organic, thermal, combustion.
 * (Acid-base, precipitation, complexation and CO2 evolution come out of the equilibrium solver.)
 *
 * Pools:  "X" tableau component total | "m:X" molecule | "s:X" reaction solid |
 *         "c:X" undissolved solid chemical | "g:X" gas | "H2O" water.
 * A proton consumed is reactant H; an OH- consumed is written as product H (OH- + H+ = H2O).
 *
 * rate: { fast: true }  -> runs to the limiting reagent when mixed.
 *       { k, Ea, orders, area, catalyst } -> rate (mol/L/s) = k(T) * prod [pool]^order, k at 25 deg C.
 *       `area: pool` makes it a surface reaction: mol/s = k(T) * (n_solid)^(2/3) * prod [pool]^order.
 *       `dry: true`  -> first-order thermal decomposition of a solid, 1/s.
 * accuracy: "calculated" | "approximate" (educational rate constant) | "qualitative".
 */
export const REACTION_TYPES = {
  neutralization: "Neutralisation", "acid-base": "Acid–base", precipitation: "Precipitation", redox: "Oxidation–reduction", displacement: "Displacement",
  "double-displacement": "Double displacement", complexation: "Complex formation", decomposition: "Decomposition", "thermal-decomposition": "Thermal decomposition",
  combination: "Combination", "gas-evolution": "Gas evolution", equilibrium: "Chemical equilibrium", buffer: "Buffer action", solubility: "Solubility equilibrium",
  electrochemical: "Electrochemical", organic: "Organic functional-group test", esterification: "Esterification", hydrolysis: "Hydrolysis", combustion: "Combustion", catalytic: "Catalytic",
};

const rx = (id, name, type, equation, net, reactants, products, rate, extra = {}) => ({
  id, name, type, equation, net, reactants, products, rate, conditions: {}, accuracy: "calculated", refs: ["CRC"], ...extra,
});

export const REACTIONS = [
  // ---- homogeneous redox ----
  rx("mno4-fe2", "Permanganate oxidises iron(II)", "redox", "2KMnO₄ + 10FeSO₄ + 8H₂SO₄ → K₂SO₄ + 2MnSO₄ + 5Fe₂(SO₄)₃ + 8H₂O", "MnO₄⁻ + 5Fe²⁺ + 8H⁺ → Mn²⁺ + 5Fe³⁺ + 4H₂O",
    { MnO4: 1, Fe2: 5, H: 8 }, { Mn2: 1, Fe3: 5, H2O: 4 }, { fast: true }, { conditions: { pHmax: 2.5 }, observation: "Purple permanganate is decolourised; pale yellow iron(III) forms.", refs: ["VOGEL_Q"] }),
  rx("mno4-ox", "Permanganate oxidises oxalate", "redox", "2KMnO₄ + 5H₂C₂O₄ + 3H₂SO₄ → K₂SO₄ + 2MnSO₄ + 10CO₂ + 8H₂O", "2MnO₄⁻ + 5C₂O₄²⁻ + 16H⁺ → 2Mn²⁺ + 10CO₂ + 8H₂O",
    { MnO4: 2, Ox: 5, H: 16 }, { Mn2: 2, "g:CO2": 10, H2O: 8 }, { k: 0.02, Ea: 75, orders: { MnO4: 1, Ox: 1 }, autocatalyst: { pool: "Mn2", k: 400 } },
    { conditions: { pHmax: 2.5, warm: "Slow below about 60 °C" }, accuracy: "approximate", observation: "Slow at first, then fast as Mn²⁺ catalyses the reaction; purple colour fades and CO₂ bubbles form.", refs: ["VOGEL_Q"] }),
  rx("mno4-h2o2", "Permanganate oxidises hydrogen peroxide", "redox", "2KMnO₄ + 5H₂O₂ + 3H₂SO₄ → K₂SO₄ + 2MnSO₄ + 5O₂ + 8H₂O", "2MnO₄⁻ + 5H₂O₂ + 6H⁺ → 2Mn²⁺ + 5O₂ + 8H₂O",
    { MnO4: 2, "m:H2O2": 5, H: 6 }, { Mn2: 2, "g:O2": 5, H2O: 8 }, { fast: true }, { conditions: { pHmax: 2.5 }, observation: "Purple colour disappears with vigorous oxygen evolution.", refs: ["VOGEL_Q"] }),
  rx("mno4-i", "Permanganate oxidises iodide", "redox", "2KMnO₄ + 10KI + 8H₂SO₄ → 6K₂SO₄ + 2MnSO₄ + 5I₂ + 8H₂O", "2MnO₄⁻ + 10I⁻ + 16H⁺ → 2Mn²⁺ + 5I₂ + 8H₂O",
    { MnO4: 2, I: 10, H: 16 }, { Mn2: 2, I2: 5, H2O: 8 }, { fast: true }, { conditions: { pHmax: 2.5 }, observation: "Purple changes to brown iodine.", refs: ["VOGEL_I"] }),
  rx("cr2o7-fe2", "Dichromate oxidises iron(II)", "redox", "K₂Cr₂O₇ + 6FeSO₄ + 7H₂SO₄ → K₂SO₄ + Cr₂(SO₄)₃ + 3Fe₂(SO₄)₃ + 7H₂O", "Cr₂O₇²⁻ + 6Fe²⁺ + 14H⁺ → 2Cr³⁺ + 6Fe³⁺ + 7H₂O",
    { CrO4: 1, Fe2: 3, H: 8 }, { Cr3: 1, Fe3: 3, H2O: 4 }, { fast: true }, { conditions: { pHmax: 2 }, observation: "Orange dichromate turns green (Cr³⁺).", refs: ["VOGEL_Q"], note: "Component form: Cr(VI) is counted as CrO₄²⁻." }),
  rx("cr2o7-i", "Dichromate oxidises iodide", "redox", "K₂Cr₂O₇ + 6KI + 7H₂SO₄ → 4K₂SO₄ + Cr₂(SO₄)₃ + 3I₂ + 7H₂O", "Cr₂O₇²⁻ + 6I⁻ + 14H⁺ → 2Cr³⁺ + 3I₂ + 7H₂O",
    { CrO4: 2, I: 6, H: 16 }, { Cr3: 2, I2: 3, H2O: 8 }, { fast: true }, { conditions: { pHmax: 2 }, observation: "Brown iodine is liberated.", refs: ["VOGEL_Q"] }),
  rx("fe3-i", "Iron(III) oxidises iodide", "redox", "2FeCl₃ + 2KI → 2FeCl₂ + I₂ + 2KCl", "2Fe³⁺ + 2I⁻ → 2Fe²⁺ + I₂",
    { Fe3: 2, I: 2 }, { Fe2: 2, I2: 1 }, { fast: true }, { conditions: { pHmax: 4 }, observation: "Yellow solution turns brown as iodine forms.", refs: ["VOGEL_I"] }),
  rx("cu2-i", "Copper(II) oxidises iodide", "redox", "2CuSO₄ + 4KI → 2CuI + I₂ + 2K₂SO₄", "2Cu²⁺ + 4I⁻ → 2CuI(s) + I₂",
    { Cu: 2, I: 4 }, { "s:CuI": 2, I2: 1 }, { fast: true }, { conditions: { pHmax: 7 }, observation: "Off-white copper(I) iodide precipitates in a brown iodine solution.", refs: ["VOGEL_Q"] }),
  rx("i2-s2o3", "Iodine oxidises thiosulfate", "redox", "I₂ + 2Na₂S₂O₃ → 2NaI + Na₂S₄O₆", "I₂ + 2S₂O₃²⁻ → 2I⁻ + S₄O₆²⁻",
    { I2: 1, S2O3: 2 }, { I: 2, "m:S4O6": 1 }, { fast: true }, { conditions: { pHmin: 2.5, pHmax: 9 }, observation: "Brown (or blue-black with starch) colour disappears sharply at the end point.", refs: ["VOGEL_Q"] }),

  // ---- metal displacement and metal + acid ----
  rx("zn-cu", "Zinc displaces copper", "displacement", "Zn + CuSO₄ → ZnSO₄ + Cu", "Zn + Cu²⁺ → Zn²⁺ + Cu", { "s:Zn": 1, Cu: 1 }, { Zn: 1, "s:Cu": 1 }, { k: 0.0035, Ea: 25, area: "s:Zn", orders: { Cu: 1 } },
    { dH: -217, accuracy: "approximate", observation: "Blue colour fades and red-brown copper coats the zinc; the mixture warms." }),
  rx("fe-cu", "Iron displaces copper", "displacement", "Fe + CuSO₄ → FeSO₄ + Cu", "Fe + Cu²⁺ → Fe²⁺ + Cu", { "s:Fe": 1, Cu: 1 }, { Fe2: 1, "s:Cu": 1 }, { k: 0.0025, Ea: 25, area: "s:Fe", orders: { Cu: 1 } },
    { dH: -154, accuracy: "approximate", observation: "Blue colour fades to pale green; copper deposits on the iron." }),
  rx("mg-cu", "Magnesium displaces copper", "displacement", "Mg + CuSO₄ → MgSO₄ + Cu", "Mg + Cu²⁺ → Mg²⁺ + Cu", { "s:Mg": 1, Cu: 1 }, { Mg: 1, "s:Cu": 1 }, { k: 0.006, Ea: 25, area: "s:Mg", orders: { Cu: 1 } },
    { dH: -531, accuracy: "approximate", observation: "Fast, strongly exothermic; copper deposits." }),
  rx("cu-ag", "Copper displaces silver", "displacement", "Cu + 2AgNO₃ → Cu(NO₃)₂ + 2Ag", "Cu + 2Ag⁺ → Cu²⁺ + 2Ag", { "s:Cu": 1, Ag: 2 }, { Cu: 1, "s:Ag": 2 }, { k: 0.0025, Ea: 25, area: "s:Cu", orders: { Ag: 1 } },
    { dH: -146, accuracy: "approximate", observation: "Silver crystals grow on the copper while the solution turns blue." }),
  rx("zn-ag", "Zinc displaces silver", "displacement", "Zn + 2AgNO₃ → Zn(NO₃)₂ + 2Ag", "Zn + 2Ag⁺ → Zn²⁺ + 2Ag", { "s:Zn": 1, Ag: 2 }, { Zn: 1, "s:Ag": 2 }, { k: 0.004, Ea: 25, area: "s:Zn", orders: { Ag: 1 } }, { dH: -365, accuracy: "approximate", observation: "Dark silver deposits on the zinc." }),
  rx("zn-pb", "Zinc displaces lead", "displacement", "Zn + Pb(NO₃)₂ → Zn(NO₃)₂ + Pb", "Zn + Pb²⁺ → Zn²⁺ + Pb", { "s:Zn": 1, Pb: 1 }, { Zn: 1, "s:Pb": 1 }, { k: 0.002, Ea: 25, area: "s:Zn", orders: { Pb: 1 } }, { dH: -152, accuracy: "approximate", observation: "Grey lead crystals grow on the zinc." }),
  rx("mg-h", "Magnesium with acid", "gas-evolution", "Mg + 2HCl → MgCl₂ + H₂", "Mg + 2H⁺ → Mg²⁺ + H₂", { "s:Mg": 1, H: 2 }, { Mg: 1, "g:H2": 1 }, { k: 0.004, Ea: 30, area: "s:Mg", orders: { "free:H": 1 } }, { dH: -467, accuracy: "approximate", observation: "Rapid effervescence of hydrogen; the ribbon dissolves and the mixture warms." }),
  rx("zn-h", "Zinc with acid", "gas-evolution", "Zn + 2HCl → ZnCl₂ + H₂", "Zn + 2H⁺ → Zn²⁺ + H₂", { "s:Zn": 1, H: 2 }, { Zn: 1, "g:H2": 1 }, { k: 0.0006, Ea: 45, area: "s:Zn", orders: { "free:H": 1 } }, { dH: -154, accuracy: "approximate", observation: "Steady effervescence of hydrogen." }),
  rx("fe-h", "Iron with acid", "gas-evolution", "Fe + 2HCl → FeCl₂ + H₂", "Fe + 2H⁺ → Fe²⁺ + H₂", { "s:Fe": 1, H: 2 }, { Fe2: 1, "g:H2": 1 }, { k: 0.0002, Ea: 50, area: "s:Fe", orders: { "free:H": 1 } }, { dH: -89, accuracy: "approximate", observation: "Slow effervescence; pale green solution." }),

  // ---- kinetics ----
  rx("h2o2-i", "Peroxide oxidises iodide (iodine clock)", "redox", "H₂O₂ + 2KI + H₂SO₄ → I₂ + K₂SO₄ + 2H₂O", "H₂O₂ + 2I⁻ + 2H⁺ → I₂ + 2H₂O", { "m:H2O2": 1, I: 2, H: 2 }, { I2: 1, H2O: 2 }, { k: 0.0115, Ea: 56, orders: { "m:H2O2": 1, "free:I": 1 } },
    { conditions: { pHmax: 5.5 }, observation: "Iodine colour develops gradually.", refs: ["ATKINS"], rateLaw: "rate = k[H₂O₂][I⁻]" }),
  rx("h2o2-mno2", "Catalytic decomposition of hydrogen peroxide", "catalytic", "2H₂O₂ → 2H₂O + O₂ (MnO₂)", "2H₂O₂ → 2H₂O + O₂", { "m:H2O2": 2 }, { "g:O2": 1, H2O: 2 }, { k: 0.05, Ea: 58, orders: { "m:H2O2": 1 }, catalyst: { pool: "s:MnO2", per: 0.001 } },
    { dH: -196, accuracy: "approximate", observation: "Vigorous oxygen bubbles; the black catalyst is not consumed.", rateLaw: "rate = k[H₂O₂] per mmol MnO₂" }),
  rx("s2o3-h", "Thiosulfate decomposes in acid", "decomposition", "Na₂S₂O₃ + 2HCl → 2NaCl + S + SO₂ + H₂O", "S₂O₃²⁻ + 2H⁺ → S(s) + SO₂ + H₂O", { S2O3: 1, H: 2 }, { "s:S": 1, "m:SO2": 1, H2O: 1 }, { k: 0.004, Ea: 50, orders: { S2O3: 1, "free:H": 1 } },
    { conditions: { pHmax: 3 }, accuracy: "approximate", observation: "The clear solution slowly turns cloudy and pale yellow with colloidal sulfur.", rateLaw: "rate = k[S₂O₃²⁻][H⁺]" }),
  rx("cv-oh", "Crystal violet fading", "hydrolysis", "CV⁺ + OH⁻ → CVOH", "CV⁺ + OH⁻ → CVOH", { "m:CV": 1 }, { "m:CVOH": 1, H: 1, H2O: -1 }, { k: 0.15, Ea: 62, orders: { "m:CV": 1, "free:OH": 1 } },
    { conditions: { pHmin: 9 }, accuracy: "approximate", observation: "The violet colour fades at a rate first order in dye.", rateLaw: "rate = k[CV⁺][OH⁻]" }),
  rx("etoac-oh", "Saponification of ethyl acetate", "hydrolysis", "CH₃COOC₂H₅ + NaOH → CH₃COONa + C₂H₅OH", "CH₃COOC₂H₅ + OH⁻ → CH₃COO⁻ + C₂H₅OH", { "m:EtOAc": 1 }, { Ac: 1, H: 1, "m:EtOH": 1, H2O: -1 }, { k: 0.112, Ea: 47.3, orders: { "m:EtOAc": 1, "free:OH": 1 } },
    { conditions: { pHmin: 9 }, dH: -54, observation: "No colour change; pH and conductivity fall as hydroxide is replaced by acetate.", refs: ["ATKINS", "CRC"], rateLaw: "rate = k[ester][OH⁻]" }),
  rx("esterification", "Fischer esterification", "esterification", "CH₃COOH + C₂H₅OH ⇌ CH₃COOC₂H₅ + H₂O", "CH₃COOH + C₂H₅OH ⇌ CH₃COOC₂H₅ + H₂O", { Ac: 1, H: 1, "m:EtOH": 1 }, { "m:EtOAc": 1, H2O: 1 },
    { k: 8e-6, Ea: 59, orders: { "sp:HAc": 1, "m:EtOH": 1 }, catalystConc: "SO4", reverse: { K: 4.0, orders: { "m:EtOAc": 1, H2O: 1 } } },
    { conditions: { catalyst: "concentrated H₂SO₄" }, dH: -4, accuracy: "approximate", observation: "A fruity ester odour develops; the reaction stops at equilibrium (K ≈ 4).", refs: ["VOGEL_O", "ATKINS"], rateLaw: "rate = k[cat]([acid][alcohol] − [ester][water]/K)" }),

  // ---- organic tests ----
  rx("benedict-glc", "Benedict's test", "organic", "C₆H₁₂O₆ + 2Cu²⁺ + 5OH⁻ → C₆H₁₁O₇⁻ + Cu₂O + 3H₂O", "RCHO + 2Cu²⁺ + 5OH⁻ → RCOO⁻ + Cu₂O + 3H₂O", { "m:Glc": 1, "m:CuCit": 2 }, { "m:Gluconate": 1, "s:Cu2O": 1, Cit: 2, H: 5, H2O: -2 }, { k: 0.02, Ea: 90, orders: { "m:Glc": 1, "m:CuCit": 1 }, Tref: 80 },
    { conditions: { Tmin: 55 }, accuracy: "qualitative", observation: "Blue solution turns green, then a brick-red Cu₂O precipitate forms on heating.", refs: ["VOGEL_O"] }),
  rx("tollens-glc", "Tollens' silver-mirror test", "organic", "C₆H₁₂O₆ + 2[Ag(NH₃)₂]⁺ + 3OH⁻ → C₆H₁₁O₇⁻ + 2Ag + 4NH₃ + 2H₂O", "RCHO + 2[Ag(NH₃)₂]⁺ + 3OH⁻ → RCOO⁻ + 2Ag + 4NH₃ + 2H₂O", { "m:Glc": 1, "m:AgTol": 2 }, { "m:Gluconate": 1, "s:AgMirror": 2, NH3: 4, H: 3, H2O: -1 }, { k: 0.03, Ea: 60, orders: { "m:Glc": 1, "m:AgTol": 1 }, Tref: 60 },
    { conditions: { Tmin: 40, pHmin: 9 }, accuracy: "qualitative", observation: "A silver mirror forms on the glass on gentle warming.", refs: ["VOGEL_O"] }),
  rx("iodoform-acetone", "Iodoform test (methyl ketone)", "organic", "CH₃COCH₃ + 3I₂ + 4NaOH → CHI₃ + CH₃COONa + 3NaI + 3H₂O", "CH₃COCH₃ + 3I₂ + 4OH⁻ → CHI₃ + CH₃COO⁻ + 3I⁻ + 3H₂O", { "m:Me2CO": 1, I2: 3 }, { "s:CHI3": 1, Ac: 1, I: 3, H: 4, H2O: -1 }, { k: 2, Ea: 45, orders: { "m:Me2CO": 1, I2: 1 } },
    { conditions: { pHmin: 9 }, accuracy: "qualitative", observation: "Brown iodine colour fades and a pale yellow iodoform precipitate with an antiseptic smell appears.", refs: ["VOGEL_O"] }),
  rx("iodoform-ethanol", "Iodoform test (ethanol)", "organic", "C₂H₅OH + 4I₂ + 6NaOH → CHI₃ + HCOONa + 5NaI + 5H₂O", "C₂H₅OH + 4I₂ + 6OH⁻ → CHI₃ + HCOO⁻ + 5I⁻ + 5H₂O", { "m:EtOH": 1, I2: 4 }, { "s:CHI3": 1, "m:Formate": 1, I: 5, H: 6, H2O: -1 }, { k: 0.02, Ea: 60, orders: { "m:EtOH": 1, I2: 1 } },
    { conditions: { pHmin: 9 }, accuracy: "qualitative", observation: "Yellow iodoform appears slowly, faster on warming.", refs: ["VOGEL_O"] }),
  rx("dnp-acetone", "2,4-DNP test (carbonyl)", "organic", "CH₃COCH₃ + H₂N–NH–C₆H₃(NO₂)₂ → (CH₃)₂C=N–NH–C₆H₃(NO₂)₂ + H₂O", "R₂C=O + H₂NNHAr → R₂C=NNHAr + H₂O", { "m:Me2CO": 1, "m:DNP": 1 }, { "s:Hydrazone": 1, H2O: 1 }, { k: 8, Ea: 45, orders: { "m:Me2CO": 1, "m:DNP": 1 } },
    { conditions: { pHmax: 5 }, accuracy: "qualitative", observation: "Orange-yellow hydrazone precipitate.", refs: ["VOGEL_O"] }),
  rx("br2-alkene", "Bromine addition to an alkene", "organic", "C₆H₁₀ + Br₂ → C₆H₁₀Br₂", "C₆H₁₀ + Br₂ → C₆H₁₀Br₂", { "m:C6H10": 1, "m:Br2": 1 }, { "m:C6H10Br2": 1 }, { fast: true }, { accuracy: "qualitative", observation: "Orange-brown bromine water is decolourised.", refs: ["VOGEL_O"] }),

  // ---- dry heating ----
  rx("cuso4-dehydration", "Dehydration of copper(II) sulfate", "thermal-decomposition", "CuSO₄·5H₂O → CuSO₄ + 5H₂O", "CuSO₄·5H₂O(s) → CuSO₄(s) + 5H₂O(g)", { "c:cuso4": 1 }, { "s:CuSO4anh": 1, "g:H2O": 5 }, { dry: true, k: 0.01, Ea: 90, Tref: 150 }, { conditions: { Tmin: 95, dry: true }, accuracy: "approximate", observation: "Blue crystals crumble to a white powder." }),
  rx("nahco3-decomp", "Thermal decomposition of sodium hydrogencarbonate", "thermal-decomposition", "2NaHCO₃ → Na₂CO₃ + H₂O + CO₂", "2HCO₃⁻ → CO₃²⁻ + H₂O + CO₂", { "c:nahco3": 2 }, { "c:na2co3": 1, "g:CO2": 1, "g:H2O": 1 }, { dry: true, k: 0.012, Ea: 100, Tref: 150 }, { conditions: { Tmin: 80, dry: true }, accuracy: "approximate", observation: "The white solid loses mass; the gas turns limewater milky." }),
  rx("cuco3-decomp", "Thermal decomposition of copper(II) carbonate", "thermal-decomposition", "CuCO₃ → CuO + CO₂", "CuCO₃(s) → CuO(s) + CO₂(g)", { "c:cuco3": 1 }, { "s:CuO": 1, "g:CO2": 1 }, { dry: true, k: 0.02, Ea: 120, Tref: 290 }, { conditions: { Tmin: 200, dry: true }, accuracy: "approximate", observation: "Green powder turns black." }),
  rx("caco3-decomp", "Thermal decomposition of calcium carbonate", "thermal-decomposition", "CaCO₃ → CaO + CO₂", "CaCO₃(s) ⇌ CaO(s) + CO₂(g)", { "c:caco3": 1 }, { "s:CaO": 1, "g:CO2": 1 }, { dry: true, k: 0.01, Ea: 180, Tref: 900 }, { conditions: { Tmin: 825, dry: true }, accuracy: "approximate", observation: "No change on a hot plate; needs a strong burner flame (> 825 °C)." }),
  rx("kmno4-decomp", "Thermal decomposition of potassium permanganate", "thermal-decomposition", "2KMnO₄ → K₂MnO₄ + MnO₂ + O₂", "2KMnO₄(s) → K₂MnO₄(s) + MnO₂(s) + O₂(g)", { "c:kmno4": 2 }, { "s:K2MnO4": 1, "s:MnO2": 1, "g:O2": 1 }, { dry: true, k: 0.02, Ea: 140, Tref: 260 }, { conditions: { Tmin: 230, dry: true }, accuracy: "approximate", observation: "Crystals crackle and darken; the gas relights a glowing splint." }),

  // ---- combustion / combination ----
  rx("mg-o2", "Burning magnesium", "combination", "2Mg + O₂ → 2MgO", "2Mg(s) + O₂(g) → 2MgO(s)", { "s:Mg": 2 }, { "s:MgO": 2 }, { dry: true, k: 0.25, Ea: 0, Tref: 25 }, { conditions: { dry: true, ignited: true }, dH: -1203, accuracy: "qualitative", observation: "Dazzling white flame; white magnesium oxide ash.", flame: "#ffffff" }),
  rx("etoh-o2", "Combustion of ethanol", "combustion", "C₂H₅OH + 3O₂ → 2CO₂ + 3H₂O", "C₂H₅OH + 3O₂ → 2CO₂ + 3H₂O", { "m:EtOH": 1 }, { "g:CO2": 2, "g:H2O": 3 }, { burn: true, molPerSecond: 0.0012 }, { conditions: { ignited: true, minFraction: 0.5 }, dH: -1367, accuracy: "approximate", observation: "Pale blue, almost invisible flame.", flame: "#5b8cff" }),
];

/** Pairs that must not be mixed, or whose chemistry is outside the validated model. */
export const INCOMPATIBILITIES = [
  { id: "mno4-organic", level: "unsupported", a: ["MnO4"], b: ["m:EtOH", "m:Me2CO", "m:Glc", "m:EtOAc", "m:C6H10", "PhO", "Sal", "Bz", "m:Suc", "Cit"], message: "Permanganate oxidation of organic compounds depends strongly on conditions and is outside the validated model. No product is predicted." },
  { id: "cr6-organic", level: "unsupported", a: ["CrO4"], b: ["m:EtOH", "m:Me2CO", "m:Glc", "m:C6H10", "PhO"], message: "Chromium(VI) oxidation of organic compounds is outside the validated model. No product is predicted." },
  { id: "hno3-organic", level: "blocked", a: ["NO3"], needAcid: 2, b: ["m:EtOH", "m:Me2CO", "m:PhH", "m:PhMe", "m:C6H10", "PhO", "m:EtOAc", "Ac"], message: "Concentrated nitric acid with organic compounds can react violently. This combination is blocked." },
  { id: "h2so4-organic", level: "blocked", a: ["SO4"], needAcid: 6, b: ["m:Me2CO", "m:C6H10", "m:Glc", "m:PhH", "m:PhMe", "m:Suc"], message: "Concentrated sulfuric acid with this organic compound is hazardous and is blocked." },
  { id: "mno4-conc-acid", level: "blocked", a: ["MnO4"], needAcid: 4, b: ["SO4", "Cl"], message: "Permanganate with concentrated acid forms explosive or toxic products (Mn₂O₇, Cl₂). This combination is blocked." },
  { id: "hno3-metal", level: "unsupported", a: ["NO3"], needAcid: 0.5, b: ["s:Cu", "s:Zn", "s:Fe", "s:Mg", "s:Ag"], message: "Nitric acid acts as an oxidising acid and gives nitrogen oxides whose ratio depends on conditions. This is outside the validated model." },
  { id: "tollens-acid", level: "unsupported", a: ["m:AgTol"], needAcid: 0.001, b: ["Cl", "SO4", "NO3"], message: "Acid destroys Tollens' reagent. This decomposition is not modelled; prepare a fresh mixture." },
  { id: "tollens-halide", level: "unsupported", a: ["m:AgTol"], b: ["Cl", "Br", "I"], message: "Halides precipitate silver from Tollens' reagent; the prepared reagent is only modelled for the aldehyde test." },
  { id: "benedict-other", level: "unsupported", a: ["m:CuCit"], b: ["NH3", "FeCN", "I", "s:Zn", "s:Fe", "s:Mg"], message: "Benedict's reagent is only modelled for the reducing-sugar test." },
  { id: "benedict-acid", level: "unsupported", a: ["m:CuCit"], needAcid: 0.001, b: ["Cl", "SO4", "NO3"], message: "Acid destroys Benedict's reagent; this is not modelled." },
  { id: "scn-acid", level: "blocked", a: ["SCN", "FeCN"], needAcid: 3, b: ["Cl", "SO4", "NO3"], message: "Thiocyanate or hexacyanoferrate with concentrated acid can release toxic gas. This combination is blocked." },
  { id: "br2-other", level: "unsupported", a: ["m:Br2"], b: ["I", "Fe2", "S2O3", "NH3", "PhO", "m:Me2CO", "s:Zn", "s:Mg", "s:Fe", "s:Cu"], message: "Bromine water is only modelled for the unsaturation test." },
  { id: "h2o2-other", level: "unsupported", a: ["m:H2O2"], b: ["Fe2", "Fe3", "CrO4", "S2O3", "m:Me2CO", "m:EtOH", "Cu", "Co", "FeCN"], message: "This hydrogen peroxide reaction is outside the validated model." },
  { id: "fe3-s2o3", level: "unsupported", a: ["Fe3"], b: ["S2O3"], message: "The iron(III)–thiosulfate reaction passes through an unstable violet complex and is outside the validated model." },
  { id: "ag-s2o3", level: "unsupported", a: ["Ag"], b: ["S2O3"], message: "Silver thiosulfate chemistry is outside the validated model." },
  { id: "fe3-metal", level: "unsupported", a: ["Fe3"], b: ["s:Fe", "s:Zn", "s:Cu", "s:Mg"], message: "Reduction of iron(III) by a metal is outside the validated model." },
  { id: "cr6-s2o3", level: "unsupported", a: ["CrO4", "MnO4"], b: ["S2O3", "SCN", "FeCN", "Br"], message: "This oxidation has several products and is outside the validated model." },
  { id: "mno4-mn2", level: "unsupported", a: ["MnO4"], b: ["Mn2"], needBase: true, message: "Comproportionation of permanganate and manganese(II) outside acid is not modelled." },
  { id: "ag-fe2", level: "unsupported", a: ["Ag"], b: ["Fe2", "FeCN"], message: "This silver(I) reaction is outside the validated model." },
];
