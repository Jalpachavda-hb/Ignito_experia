/** Rate-law analysis of measured data. */
const R = 8.314462618;

/** Ordinary least squares on [x, y][]. */
export function linearFit(points) {
  const n = points.length;
  if (n < 2) return null;
  const mx = points.reduce((s, p) => s + p[0], 0) / n, my = points.reduce((s, p) => s + p[1], 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of points) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  if (!sxx) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx, r2: syy ? (sxy * sxy) / (sxx * syy) : 1, n };
}
/** Integrated-law fits of [t, c] data. The best straight line identifies the order. */
export function fitOrder(points) {
  const p = points.filter(([, c]) => c > 0);
  const make = (order, f, sign) => { const fit = linearFit(p.map(([t, c]) => [t, f(c)])); return fit && { order, k: sign * fit.slope, fit }; };
  const fits = [make(0, (c) => c, -1), make(1, Math.log, -1), make(2, (c) => 1 / c, 1)].filter(Boolean);
  return { fits, best: fits.length ? fits.reduce((a, b) => (b.fit.r2 > a.fit.r2 ? b : a)) : null };
}
export const arrheniusK = (k25, EaKJ, tempC, refC = 25) => k25 * Math.exp(((-EaKJ * 1000) / R) * (1 / (tempC + 273.15) - 1 / (refC + 273.15)));
/** Activation energy (kJ/mol) from [tempC, k][]. */
export function activationEnergy(points) {
  const f = linearFit(points.map(([t, k]) => [1 / (t + 273.15), Math.log(k)]));
  return f && { Ea: (-f.slope * R) / 1000, lnA: f.intercept, r2: f.r2 };
}
export const halfLife = (k) => Math.LN2 / k;
