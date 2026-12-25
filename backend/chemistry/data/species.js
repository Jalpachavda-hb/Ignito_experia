/**
 * Aqueous thermodynamic database (25 deg C, ideal activities, molar scale).
 *
 * Everything is expressed on a small set of components. A species or solid is a product of
 * component powers: [species] = 10^logK * prod [component]^a. `H` is the proton, water is the
 * reference (0), so OH- = {H:-1}. dH is the enthalpy (kJ/mol) of forming the species from the
 * components and drives both the van 't Hoff correction and the heat balance.
 * Sources: Harris App. F/G/I, CRC Handbook, Vogel (see references.js).
 */
const C = (label, charge, M, lambda, name) => ({ label, charge, M, lambda, name });
/** lambda = limiting molar conductivity, S cm2/mol. */
export const COMPONENTS = {
  H: C("H⁺", 1, 1.008, 349.8, "hydrogen ion"),
  Li: C("Li⁺", 1, 6.94, 38.7, "lithium"),
  Na: C("Na⁺", 1, 22.99, 50.1, "sodium"),
  K: C("K⁺", 1, 39.098, 73.5, "potassium"),
  Mg: C("Mg²⁺", 2, 24.305, 106.1, "magnesium"),
  Ca: C("Ca²⁺", 2, 40.078, 119, "calcium"),
  Sr: C("Sr²⁺", 2, 87.62, 118.9, "strontium"),
  Ba: C("Ba²⁺", 2, 137.33, 127.3, "barium"),
  Al: C("Al³⁺", 3, 26.982, 189, "aluminium"),
  Cr3: C("Cr³⁺", 3, 51.996, 201, "chromium(III)"),
  Mn2: C("Mn²⁺", 2, 54.938, 107, "manganese(II)"),
  Fe2: C("Fe²⁺", 2, 55.845, 108, "iron(II)"),
  Fe3: C("Fe³⁺", 3, 55.845, 204, "iron(III)"),
  Co: C("Co²⁺", 2, 58.933, 110, "cobalt(II)"),
  Ni: C("Ni²⁺", 2, 58.693, 108, "nickel(II)"),
  Cu: C("Cu²⁺", 2, 63.546, 107.2, "copper(II)"),
  Zn: C("Zn²⁺", 2, 65.38, 105.6, "zinc"),
  Ag: C("Ag⁺", 1, 107.87, 61.9, "silver"),
  Pb: C("Pb²⁺", 2, 207.2, 142, "lead(II)"),
  Cl: C("Cl⁻", -1, 35.45, 76.3, "chloride"),
  Br: C("Br⁻", -1, 79.904, 78.1, "bromide"),
  I: C("I⁻", -1, 126.9, 76.8, "iodide"),
  NO3: C("NO₃⁻", -1, 62.004, 71.4, "nitrate"),
  SO4: C("SO₄²⁻", -2, 96.06, 160, "sulfate"),
  CO3: C("CO₃²⁻", -2, 60.008, 138.6, "carbonate"),
  PO4: C("PO₄³⁻", -3, 94.971, 207, "phosphate"),
  Ac: C("CH₃COO⁻", -1, 59.044, 40.9, "acetate"),
  Cit: C("C₆H₅O₇³⁻", -3, 189.1, 210, "citrate"),
  Ox: C("C₂O₄²⁻", -2, 88.018, 148.2, "oxalate"),
  Bz: C("C₆H₅COO⁻", -1, 121.115, 32.4, "benzoate"),
  Sal: C("HOC₆H₄COO⁻", -1, 137.11, 36, "salicylate"),
  PhO: C("C₆H₅O⁻", -1, 93.1, 30, "phenolate"),
  SCN: C("SCN⁻", -1, 58.08, 66, "thiocyanate"),
  S2O3: C("S₂O₃²⁻", -2, 112.12, 174.8, "thiosulfate"),
  MnO4: C("MnO₄⁻", -1, 118.934, 61.3, "permanganate"),
  CrO4: C("CrO₄²⁻", -2, 115.99, 170, "chromate"),
  FeCN: C("[Fe(CN)₆]⁴⁻", -4, 211.95, 442, "hexacyanoferrate(II)"),
  NH3: C("NH₃", 0, 17.031, 0, "ammonia"),
  I2: C("I₂", 0, 253.8, 0, "iodine"),
  DMG: C("H₂DMG", 0, 116.12, 0, "dimethylglyoxime"),
};

/** bands = Gaussian absorption bands [lambda max / nm, molar absorptivity / L mol-1 cm-1, sigma / nm]. */
const S = (a, logK, dH, label, extra = {}) => ({ a, logK, dH, label, ...extra });
export const SPECIES = {
  OH: S({ H: -1 }, -13.997, 55.8, "OH⁻", { lambda: 198 }),
  NH4: S({ NH3: 1, H: 1 }, 9.25, -52.2, "NH₄⁺", { lambda: 73.5 }),
  HSO4: S({ SO4: 1, H: 1 }, 1.99, 22, "HSO₄⁻", { lambda: 52 }),
  HCO3: S({ CO3: 1, H: 1 }, 10.33, -14.7, "HCO₃⁻", { lambda: 44.5 }),
  H2CO3: S({ CO3: 1, H: 2 }, 16.68, -23.8, "H₂CO₃"),
  HPO4: S({ PO4: 1, H: 1 }, 12.35, -14.6, "HPO₄²⁻", { lambda: 114 }),
  H2PO4: S({ PO4: 1, H: 2 }, 19.55, -18.8, "H₂PO₄⁻", { lambda: 33 }),
  H3PO4: S({ PO4: 1, H: 3 }, 21.7, -10.8, "H₃PO₄"),
  HAc: S({ Ac: 1, H: 1 }, 4.756, 0.4, "CH₃COOH"),
  HCit: S({ Cit: 1, H: 1 }, 6.4, 3.3, "HCit²⁻", { lambda: 100 }),
  H2Cit: S({ Cit: 1, H: 2 }, 11.16, 0.9, "H₂Cit⁻", { lambda: 30 }),
  H3Cit: S({ Cit: 1, H: 3 }, 14.29, -3.2, "H₃Cit"),
  HOx: S({ Ox: 1, H: 1 }, 4.27, 7, "HC₂O₄⁻", { lambda: 40 }),
  H2Ox: S({ Ox: 1, H: 2 }, 5.52, 10, "H₂C₂O₄"),
  HBz: S({ Bz: 1, H: 1 }, 4.2, -0.4, "C₆H₅COOH"),
  HSal: S({ Sal: 1, H: 1 }, 2.97, -3, "HOC₆H₄COOH"),
  PhOH: S({ PhO: 1, H: 1 }, 9.99, -23, "C₆H₅OH"),
  HCrO4: S({ CrO4: 1, H: 1 }, 6.51, 2.9, "HCrO₄⁻", { lambda: 50, bands: [[350, 1550, 35], [440, 250, 35]] }),
  Cr2O7: S({ CrO4: 2, H: 2 }, 14.64, -14, "Cr₂O₇²⁻", { lambda: 118, bands: [[350, 3100, 35], [440, 480, 38]] }),
  CuNH31: S({ Cu: 1, NH3: 1 }, 3.99, -23, "[Cu(NH₃)]²⁺", { lambda: 100, bands: [[745, 20, 95]] }),
  CuNH32: S({ Cu: 1, NH3: 2 }, 7.33, -46, "[Cu(NH₃)₂]²⁺", { lambda: 100, bands: [[680, 34, 85]] }),
  CuNH33: S({ Cu: 1, NH3: 3 }, 10.06, -69, "[Cu(NH₃)₃]²⁺", { lambda: 100, bands: [[645, 45, 75]] }),
  CuNH34: S({ Cu: 1, NH3: 4 }, 12.03, -92, "[Cu(NH₃)₄]²⁺", { lambda: 100, bands: [[600, 55, 66]] }),
  AgNH31: S({ Ag: 1, NH3: 1 }, 3.31, -20, "[Ag(NH₃)]⁺", { lambda: 55 }),
  AgNH32: S({ Ag: 1, NH3: 2 }, 7.23, -56, "[Ag(NH₃)₂]⁺", { lambda: 55 }),
  AgCl2: S({ Ag: 1, Cl: 2 }, 5.25, -16, "[AgCl₂]⁻", { lambda: 50 }),
  NiNH32: S({ Ni: 1, NH3: 2 }, 4.79, -32, "[Ni(NH₃)₂]²⁺", { lambda: 100, bands: [[375, 5.5, 30], [650, 3.5, 55]] }),
  NiNH34: S({ Ni: 1, NH3: 4 }, 7.47, -65, "[Ni(NH₃)₄]²⁺", { lambda: 100, bands: [[365, 6, 30], [610, 4.5, 50]] }),
  NiNH36: S({ Ni: 1, NH3: 6 }, 8.01, -100, "[Ni(NH₃)₆]²⁺", { lambda: 100, bands: [[357, 6.5, 30], [575, 5, 46]] }),
  ZnNH32: S({ Zn: 1, NH3: 2 }, 4.43, -30, "[Zn(NH₃)₂]²⁺", { lambda: 100 }),
  ZnNH34: S({ Zn: 1, NH3: 4 }, 8.7, -62, "[Zn(NH₃)₄]²⁺", { lambda: 100 }),
  CuOH: S({ Cu: 1, H: -1 }, -7.9, 42, "[Cu(OH)]⁺", { lambda: 50, bands: [[790, 14, 105]] }),
  ZnOH: S({ Zn: 1, H: -1 }, -9.0, 56, "[Zn(OH)]⁺", { lambda: 50 }),
  PbOH: S({ Pb: 1, H: -1 }, -7.7, 50, "[Pb(OH)]⁺", { lambda: 50 }),
  ZnOH4: S({ Zn: 1, H: -4 }, -40.5, 175, "[Zn(OH)₄]²⁻", { lambda: 100 }),
  AlOH: S({ Al: 1, H: -1 }, -4.97, 49, "[Al(OH)]²⁺", { lambda: 100 }),
  AlOH4: S({ Al: 1, H: -4 }, -23.0, 178, "[Al(OH)₄]⁻", { lambda: 50 }),
  PbOH3: S({ Pb: 1, H: -3 }, -28.1, 120, "[Pb(OH)₃]⁻", { lambda: 50 }),
  FeOH: S({ Fe3: 1, H: -1 }, -2.19, 43, "[Fe(OH)]²⁺", { lambda: 100, bands: [[300, 1900, 48]] }),
  FeSCN: S({ Fe3: 1, SCN: 1 }, 2.14, -6.3, "[Fe(SCN)]²⁺", { lambda: 100, bands: [[447, 3650, 44], [505, 2400, 45]] }),
  FeSCN2: S({ Fe3: 1, SCN: 2 }, 3.36, -10, "[Fe(SCN)₂]⁺", { lambda: 50, bands: [[460, 7000, 46], [515, 4500, 45]] }),
  FeSal: S({ Fe3: 1, Sal: 1, H: -1 }, 3.0, 10, "[Fe(salicylate)]⁺", { lambda: 50, bands: [[530, 1550, 62]] }),
  FePhO: S({ Fe3: 1, PhO: 1 }, 8.1, -10, "[Fe(OC₆H₅)]²⁺", { lambda: 100, bands: [[560, 1000, 65]] }),
  CoCl4: S({ Co: 1, Cl: 4 }, -3.2, 50, "[CoCl₄]²⁻", { lambda: 100, effective: true, bands: [[690, 560, 26], [625, 300, 30]] }),
  I3: S({ I2: 1, I: 1 }, 2.85, -17, "I₃⁻", { lambda: 41, bands: [[353, 26000, 36], [400, 5500, 45]] }),
};

/** Bands of the free components. Components without an entry are colourless in water. */
export const COMPONENT_BANDS = {
  Cu: [[810, 12, 105]],
  Ni: [[394, 5.2, 24], [720, 2.2, 58]],
  Co: [[511, 4.8, 33]],
  Cr3: [[408, 15.6, 32], [575, 13.4, 42]],
  Fe2: [[960, 1.1, 150], [400, 0.35, 45]],
  Fe3: [[300, 500, 42]],
  Mn2: [[402, 0.03, 20]],
  MnO4: [[525, 1230, 8], [546, 1150, 8], [507, 700, 9], [527, 1050, 34], [310, 1800, 26]],
  CrO4: [[372, 4830, 30]],
  FeCN: [[322, 320, 30]],
  I2: [[460, 750, 46]],
};

/**
 * Solids and the CO2 gas phase. nu = component stoichiometry, logKsp = log10 of the component
 * product at saturation (hydroxides are written with H: logKsp = n*pKw - pKsp).
 * dH = enthalpy of forming the phase from the components (kJ/mol).
 */
const P = (nu, logKsp, dH, label, name, color, extra = {}) => ({ nu, logKsp, dH, label, name, color, rho: 4, settle: 0.02, ...extra });
const GEL = { texture: "gelatinous", settle: 0.006 };
const CRY = { texture: "crystalline", settle: 0.03 };
const KW = 13.997;
export const PHASES = {
  AgCl: P({ Ag: 1, Cl: 1 }, -9.74, -65.5, "AgCl", "silver chloride", "#f4f4f2", { rho: 5.56, texture: "curdy" }),
  AgBr: P({ Ag: 1, Br: 1 }, -12.28, -84.4, "AgBr", "silver bromide", "#f3edcf", { rho: 6.47, texture: "curdy" }),
  AgI: P({ Ag: 1, I: 1 }, -16.08, -110.6, "AgI", "silver iodide", "#efe58f", { rho: 5.68, texture: "curdy" }),
  AgSCN: P({ Ag: 1, SCN: 1 }, -11.97, -90, "AgSCN", "silver thiocyanate", "#f5f5f3"),
  Ag2CO3: P({ Ag: 2, CO3: 1 }, -11.09, -40, "Ag₂CO₃", "silver carbonate", "#efe9b8", { rho: 6.08 }),
  Ag2CrO4: P({ Ag: 2, CrO4: 1 }, -11.95, -61, "Ag₂CrO₄", "silver chromate", "#a63a24", { rho: 5.63 }),
  Ag2SO4: P({ Ag: 2, SO4: 1 }, -4.92, -17, "Ag₂SO₄", "silver sulfate", "#f7f7f5", { rho: 5.45 }),
  Ag3PO4: P({ Ag: 3, PO4: 1 }, -16.05, -50, "Ag₃PO₄", "silver phosphate", "#e8d44d", { rho: 6.37 }),
  Ag2O: P({ Ag: 1, H: -1 }, KW - 7.71, 30, "½Ag₂O", "silver oxide", "#5a4334", { rho: 7.14 }),
  PbCl2: P({ Pb: 1, Cl: 2 }, -4.77, -23.4, "PbCl₂", "lead(II) chloride", "#fafafa", { rho: 5.85, ...CRY }),
  PbBr2: P({ Pb: 1, Br: 2 }, -5.18, -36, "PbBr₂", "lead(II) bromide", "#f7f7f5", { rho: 6.66, ...CRY }),
  PbI2: P({ Pb: 1, I: 2 }, -8.1, -62, "PbI₂", "lead(II) iodide", "#f5c518", { rho: 6.16, ...CRY }),
  PbSO4: P({ Pb: 1, SO4: 1 }, -7.6, -12, "PbSO₄", "lead(II) sulfate", "#f7f7f7", { rho: 6.29, settle: 0.03 }),
  PbCO3: P({ Pb: 1, CO3: 1 }, -13.13, -22, "PbCO₃", "lead(II) carbonate", "#f7f7f7", { rho: 6.58 }),
  PbCrO4: P({ Pb: 1, CrO4: 1 }, -12.55, -44, "PbCrO₄", "lead(II) chromate", "#f2b705", { rho: 6.12 }),
  PbOH2: P({ Pb: 1, H: -2 }, 2 * KW - 14.84, 55, "Pb(OH)₂", "lead(II) hydroxide", "#f5f5f5", { rho: 7.6, ...GEL }),
  BaSO4: P({ Ba: 1, SO4: 1 }, -9.97, -26, "BaSO₄", "barium sulfate", "#fbfbfb", { rho: 4.49, settle: 0.012 }),
  BaCO3: P({ Ba: 1, CO3: 1 }, -8.59, -3, "BaCO₃", "barium carbonate", "#f8f8f6", { rho: 4.29 }),
  BaCrO4: P({ Ba: 1, CrO4: 1 }, -9.93, -28, "BaCrO₄", "barium chromate", "#f0d44a", { rho: 4.5 }),
  SrSO4: P({ Sr: 1, SO4: 1 }, -6.46, 2, "SrSO₄", "strontium sulfate", "#fafafa", { rho: 3.96 }),
  SrCO3: P({ Sr: 1, CO3: 1 }, -9.25, 3, "SrCO₃", "strontium carbonate", "#f9f9f9", { rho: 3.5 }),
  CaCO3: P({ Ca: 1, CO3: 1 }, -8.47, 13, "CaCO₃", "calcium carbonate", "#f8f8f5", { rho: 2.71 }),
  CaSO4: P({ Ca: 1, SO4: 1 }, -4.5, 1, "CaSO₄·2H₂O", "calcium sulfate dihydrate", "#f7f7f5", { rho: 2.32, ...CRY }),
  CaOH2: P({ Ca: 1, H: -2 }, 2 * KW - 5.3, 129, "Ca(OH)₂", "calcium hydroxide", "#f6f6f4", { rho: 2.21, settle: 0.008 }),
  CaOx: P({ Ca: 1, Ox: 1 }, -8.63, -21, "CaC₂O₄", "calcium oxalate", "#f9f9f9", { rho: 2.2 }),
  Ca3PO42: P({ Ca: 3, PO4: 2 }, -32.68, 64, "Ca₃(PO₄)₂", "calcium phosphate", "#f6f6f4", { rho: 3.14, ...GEL }),
  MgCO3: P({ Mg: 1, CO3: 1 }, -5.17, 25, "MgCO₃", "magnesium carbonate", "#fafafa", { rho: 2.96 }),
  MgOH2: P({ Mg: 1, H: -2 }, 2 * KW - 11.25, 114, "Mg(OH)₂", "magnesium hydroxide", "#f7f7f7", { rho: 2.34, ...GEL }),
  MgNH4PO4: P({ Mg: 1, NH3: 1, H: 1, PO4: 1 }, -12.6 - 9.25, -70, "MgNH₄PO₄", "magnesium ammonium phosphate", "#fafafa", { rho: 1.71, ...CRY }),
  AlOH3: P({ Al: 1, H: -3 }, 3 * KW - 33.5, 110, "Al(OH)₃", "aluminium hydroxide", "#f4f6f7", { rho: 2.42, ...GEL }),
  CrOH3: P({ Cr3: 1, H: -3 }, 3 * KW - 30.2, 115, "Cr(OH)₃", "chromium(III) hydroxide", "#7f9a86", { rho: 3.11, ...GEL }),
  MnOH2: P({ Mn2: 1, H: -2 }, 2 * KW - 12.7, 95, "Mn(OH)₂", "manganese(II) hydroxide", "#eee3d3", { rho: 3.26, ...GEL }),
  MnCO3: P({ Mn2: 1, CO3: 1 }, -10.65, 5, "MnCO₃", "manganese(II) carbonate", "#f0dede", { rho: 3.7 }),
  FeOH2: P({ Fe2: 1, H: -2 }, 2 * KW - 16.31, 90, "Fe(OH)₂", "iron(II) hydroxide", "#7d9a7e", { rho: 3.4, ...GEL }),
  FeCO3: P({ Fe2: 1, CO3: 1 }, -10.5, 10, "FeCO₃", "iron(II) carbonate", "#dcd9cc", { rho: 3.9 }),
  FeOH3: P({ Fe3: 1, H: -3 }, 3 * KW - 37.5, 84, "Fe(OH)₃", "iron(III) hydroxide", "#9c4a1a", { rho: 3.8, ...GEL }),
  FePO4: P({ Fe3: 1, PO4: 1 }, -15.0, 60, "FePO₄·2H₂O", "iron(III) phosphate", "#efe8cf", { rho: 2.87 }),
  Prussian: P({ Fe3: 4, FeCN: 3 }, -40.5, -100, "Fe₄[Fe(CN)₆]₃", "Prussian blue", "#123a8c", { rho: 1.8, settle: 0.006 }),
  Cu2FeCN: P({ Cu: 2, FeCN: 1 }, -15.89, -50, "Cu₂[Fe(CN)₆]", "copper(II) hexacyanoferrate(II)", "#8a3b22", { rho: 2, ...GEL }),
  CoOH2: P({ Co: 1, H: -2 }, 2 * KW - 14.23, 90, "Co(OH)₂", "cobalt(II) hydroxide", "#d98aa0", { rho: 3.6, ...GEL }),
  CoCO3: P({ Co: 1, CO3: 1 }, -10, 5, "CoCO₃", "cobalt(II) carbonate", "#d6809b", { rho: 4.13 }),
  NiOH2: P({ Ni: 1, H: -2 }, 2 * KW - 15.26, 90, "Ni(OH)₂", "nickel(II) hydroxide", "#9fd3a5", { rho: 4.1, ...GEL }),
  NiCO3: P({ Ni: 1, CO3: 1 }, -6.85, 5, "NiCO₃", "nickel(II) carbonate", "#a9d8a6", { rho: 4.39 }),
  NiDMG: P({ Ni: 1, DMG: 2, H: -2 }, -2.1, 10, "Ni(HDMG)₂", "nickel dimethylglyoximate", "#d6284b", { rho: 1.7, settle: 0.006 }),
  CuOH2: P({ Cu: 1, H: -2 }, 2 * KW - 19.32, 58, "Cu(OH)₂", "copper(II) hydroxide", "#7fc4dd", { rho: 3.37, ...GEL }),
  CuCO3: P({ Cu: 1, CO3: 1 }, -9.86, 5, "CuCO₃", "copper(II) carbonate (basic carbonate in practice)", "#66b9a0", { rho: 4 }),
  ZnOH2: P({ Zn: 1, H: -2 }, 2 * KW - 16.5, 88, "Zn(OH)₂", "zinc hydroxide", "#f5f6f6", { rho: 3.05, ...GEL }),
  ZnCO3: P({ Zn: 1, CO3: 1 }, -9.94, 16, "ZnCO₃", "zinc carbonate", "#f7f7f6", { rho: 4.4 }),
  // Gas phase: CO2 leaves the solution when dissolved H2CO3 exceeds Henry's-law saturation (1 atm).
  CO2g: P({ CO3: 1, H: 2 }, -16.68 - 1.47, -4.4, "CO₂", "carbon dioxide", null, { gas: true }),
};

/** pH indicators: colour comes from the spectra of the acid and base forms. */
export const INDICATORS = {
  phenolphthalein: { label: "Phenolphthalein", pKa: [9.4], forms: [[], [[553, 27000, 24], [517, 11000, 36]]], range: [8.2, 10.0], colors: ["colourless", "pink"] },
  methylOrange: { label: "Methyl orange", pKa: [3.7], forms: [[[508, 45000, 38]], [[464, 26900, 42]]], range: [3.1, 4.4], colors: ["red", "yellow-orange"] },
  methylRed: { label: "Methyl red", pKa: [5.0], forms: [[[523, 39000, 34]], [[428, 21000, 40]]], range: [4.4, 6.2], colors: ["red", "yellow"] },
  bromothymolBlue: { label: "Bromothymol blue", pKa: [7.1], forms: [[[433, 17000, 40]], [[615, 36000, 40]]], range: [6.0, 7.6], colors: ["yellow", "blue"] },
  thymolBlue: { label: "Thymol blue", pKa: [1.65, 8.9], forms: [[[544, 40000, 36]], [[430, 14000, 40]], [[596, 34000, 40]]], range: [1.2, 9.6], colors: ["red", "yellow", "blue"] },
};

/**
 * Non-electrolyte molecules and reagents handled outside the ionic tableau.
 * antoine: log10(P/kPa) = A - B/(t + C), t in deg C. solubility in g/100 mL water (absent = miscible).
 */
const M = (label, name, mass, extra = {}) => ({ label, name, M: mass, ...extra });
export const MOLECULES = {
  EtOH: M("C₂H₅OH", "ethanol", 46.07, { density: 0.789, organic: true, antoine: [7.24677, 1598.673, 226.726], dHvap: 38.6 }),
  Me2CO: M("CH₃COCH₃", "acetone", 58.08, { density: 0.784, organic: true, antoine: [6.24204, 1210.595, 229.664], dHvap: 29.1 }),
  EtOAc: M("CH₃COOC₂H₅", "ethyl acetate", 88.11, { density: 0.902, organic: true, antoine: [6.1395, 1211.9, 216.0], dHvap: 31.9, solubility: 8.3 }),
  PhH: M("C₆H₆", "benzene", 78.11, { density: 0.876, organic: true, antoine: [6.01907, 1204.682, 220.069], dHvap: 30.7, solubility: 0.18 }),
  PhMe: M("C₆H₅CH₃", "toluene", 92.14, { density: 0.867, organic: true, antoine: [6.08436, 1347.62, 219.787], dHvap: 33.2, solubility: 0.052 }),
  C6H10: M("C₆H₁₀", "cyclohexene", 82.14, { density: 0.811, organic: true, antoine: [5.99703, 1221.899, 223.172], dHvap: 30.5, solubility: 0.02 }),
  C6H10Br2: M("C₆H₁₀Br₂", "trans-1,2-dibromocyclohexane", 241.95, { density: 1.78, organic: true, solubility: 0.01 }),
  Glc: M("C₆H₁₂O₆", "glucose", 180.16, { organic: true }),
  Gluconate: M("C₆H₁₁O₇⁻", "gluconate", 195.15, { charge: -1, lambda: 25 }),
  Suc: M("C₁₂H₂₂O₁₁", "sucrose", 342.3, { organic: true }),
  Urea: M("CO(NH₂)₂", "urea", 60.06, { organic: true }),
  H2O2: M("H₂O₂", "hydrogen peroxide", 34.01),
  Br2: M("Br₂", "bromine", 159.81, { bands: [[392, 175, 46]] }),
  S4O6: M("S₄O₆²⁻", "tetrathionate", 224.24, { charge: -2, lambda: 180 }),
  SO2: M("SO₂(aq)", "sulfur dioxide (dissolved)", 64.06),
  Starch: M("starch", "starch (per glucose unit)", 162.14),
  CuCit: M("[Cu(cit)]⁻", "copper(II) citrate complex (Benedict's reagent)", 252.6, { charge: -1, lambda: 40, bands: [[700, 52, 85]] }),
  AgTol: M("[Ag(NH₃)₂]⁺", "diamminesilver(I) (Tollens' reagent)", 141.93, { charge: 1, lambda: 55 }),
  DNP: M("2,4-DNPH", "2,4-dinitrophenylhydrazine", 198.14, { bands: [[352, 14000, 36]] }),
  Formate: M("HCOO⁻", "formate", 45.02, { charge: -1, lambda: 54.6 }),
  CV: M("CV⁺", "crystal violet cation", 372.5, { charge: 1, lambda: 30, bands: [[590, 87000, 26], [545, 35000, 26]] }),
  CVOH: M("CVOH", "crystal violet carbinol", 389.5),
};

/** Solids that are only made or consumed by kinetic reactions (not equilibrium phases). */
const RS = (label, name, mass, color, rho, settle, extra = {}) => ({ label, name, M: mass, color, rho, settle, ...extra });
export const REACTION_SOLIDS = {
  S: RS("S", "colloidal sulfur", 32.06, "#f3ecb0", 2.07, 0.001, { scatter: 12 }),
  Cu2O: RS("Cu₂O", "copper(I) oxide", 143.09, "#b5371c", 6, 0.01),
  CuI: RS("CuI", "copper(I) iodide", 190.45, "#efe6d6", 5.67, 0.012),
  CuO: RS("CuO", "copper(II) oxide", 79.55, "#1f1c1a", 6.31, 0.03),
  CHI3: RS("CHI₃", "iodoform", 393.73, "#f2d63c", 4.0, 0.01),
  Hydrazone: RS("DNP-hydrazone", "acetone 2,4-dinitrophenylhydrazone", 238.2, "#ee9a1a", 1.4, 0.008),
  AgMirror: RS("Ag", "silver mirror", 107.87, "#c9ced3", 10.49, 0.05, { mirror: true }),
  Ag: RS("Ag", "silver", 107.87, "#b9bec4", 10.49, 0.06, { metal: true }),
  Cu: RS("Cu", "copper", 63.546, "#b5623a", 8.96, 0.08, { metal: true }),
  Pb: RS("Pb", "lead", 207.2, "#6d7278", 11.34, 0.08, { metal: true }),
  Zn: RS("Zn", "zinc", 65.38, "#a7adb2", 7.14, 0.2, { metal: true }),
  Fe: RS("Fe", "iron", 55.845, "#5f6468", 7.874, 0.2, { metal: true }),
  Mg: RS("Mg", "magnesium", 24.305, "#c4c8cb", 1.738, 0.2, { metal: true }),
  MnO2: RS("MnO₂", "manganese(IV) oxide", 86.94, "#241d1a", 5.03, 0.03),
  MgO: RS("MgO", "magnesium oxide", 40.304, "#fbfbfb", 3.58, 0.02),
  CaO: RS("CaO", "calcium oxide", 56.08, "#f3f2ee", 3.34, 0.02),
  CuSO4anh: RS("CuSO₄", "anhydrous copper(II) sulfate", 159.6, "#eef0ee", 3.6, 0.05),
  K2MnO4: RS("K₂MnO₄", "potassium manganate(VI)", 197.13, "#1c4a34", 2.78, 0.03),
};

export const GASES = {
  CO2: { label: "CO₂", name: "carbon dioxide", M: 44.01, test: "turns limewater milky" },
  H2: { label: "H₂", name: "hydrogen", M: 2.016, test: "burns with a squeaky pop" },
  O2: { label: "O₂", name: "oxygen", M: 32.0, test: "relights a glowing splint" },
  NH3: { label: "NH₃", name: "ammonia", M: 17.03, test: "turns moist red litmus blue" },
};

/** Visible flame emission. Only ions with a characteristic flame are listed. */
export const FLAME = {
  Li: { color: "#e0183c", name: "crimson red", lines: [670.8] },
  Na: { color: "#ffb300", name: "intense yellow", lines: [589.0, 589.6] },
  K: { color: "#b79be8", name: "lilac", lines: [766.5, 769.9, 404.4] },
  Ca: { color: "#f0562b", name: "orange-red (brick red)", lines: [622.0, 553.5] },
  Sr: { color: "#e8123a", name: "scarlet red", lines: [605.0, 460.7] },
  Ba: { color: "#a6d84a", name: "apple green", lines: [524.2, 513.7] },
  Cu: { color: "#2fbf9b", name: "blue-green", lines: [510.5, 521.8] },
};

/** Standard electrode potentials (V, 25 deg C). */
const E = (metal, ion, component, n, E0, mass, color) => ({ metal, ion, component, n, E0, M: mass, color });
export const ELECTRODES = {
  Mg: E("Mg", "Mg²⁺", "Mg", 2, -2.372, 24.305, "#c9cdd0"),
  Al: E("Al", "Al³⁺", "Al", 3, -1.662, 26.982, "#d3d7da"),
  Zn: E("Zn", "Zn²⁺", "Zn", 2, -0.7618, 65.38, "#a9b0b5"),
  Fe: E("Fe", "Fe²⁺", "Fe2", 2, -0.447, 55.845, "#6f7478"),
  Ni: E("Ni", "Ni²⁺", "Ni", 2, -0.257, 58.693, "#b8b5aa"),
  Pb: E("Pb", "Pb²⁺", "Pb", 2, -0.1262, 207.2, "#777d84"),
  Cu: E("Cu", "Cu²⁺", "Cu", 2, 0.3419, 63.546, "#b5673c"),
  Ag: E("Ag", "Ag⁺", "Ag", 1, 0.7996, 107.87, "#cfd3d6"),
};
