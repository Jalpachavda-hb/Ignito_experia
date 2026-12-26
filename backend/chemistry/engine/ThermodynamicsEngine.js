/** Calorimetry and free-energy relations. */
const R = 8.314462618;
/** Heat taken up by the solution, kJ (specific heat of water by default). */
export const calorimeterHeat = (massG, deltaT, c = 4.18) => (massG * c * deltaT) / 1000;
/** Reaction enthalpy, kJ/mol, from the solution's temperature change. */
export const reactionEnthalpy = (massG, deltaT, mol, c = 4.18) => -calorimeterHeat(massG, deltaT, c) / mol;
export const gibbsFromK = (K, tempC = 25) => (-R * (tempC + 273.15) * Math.log(K)) / 1000;
export const gibbsFromE = (n, E) => (-n * 96485.33212 * E) / 1000;
export const entropy = (dH, dG, tempC = 25) => ((dH - dG) * 1000) / (tempC + 273.15);
/** Standard enthalpy (kJ/mol) from K at two temperatures. */
export const vantHoffEnthalpy = (K1, t1, K2, t2) => (-R * Math.log(K2 / K1)) / (1 / (t2 + 273.15) - 1 / (t1 + 273.15)) / 1000;
