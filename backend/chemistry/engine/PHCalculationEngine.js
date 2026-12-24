/** pH of mixtures from the full equilibrium solution, plus the textbook approximations for comparison. */
export const PKW = 13.997;

/** pH of a solution given { chemicalId: mol/L }. */
export function solutionPh(concentrations, ds, tempC = 25) {
  const totals = {};
  for (const [id, c] of Object.entries(concentrations)) {
    const chem = ds.chemicalById[id];
    for (const k in chem.comp) totals[k] = (totals[k] || 0) + chem.comp[k] * c;
  }
  return ds.solve(totals, tempC).pH;
}
/** Exact root of x^2/(c-x) = Ka. */
export const weakAcidPh = (c, pKa) => { const K = 10 ** -pKa; return -Math.log10((-K + Math.sqrt(K * K + 4 * K * c)) / 2); };
export const weakBasePh = (c, pKb) => PKW - weakAcidPh(c, pKb);
export const hendersonHasselbalch = (pKa, base, acid) => pKa + Math.log10(base / acid);
/** Ka of a weak acid from the measured pH of a solution of known concentration. */
export const kaFromPh = (c, pH) => { const h = 10 ** -pH; return (h * h) / (c - h); };
