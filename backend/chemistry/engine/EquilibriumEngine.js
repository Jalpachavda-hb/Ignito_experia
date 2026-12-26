/**
 * Solves aqueous speciation, precipitation and CO2 evolution simultaneously.
 *
 * With x_j = ln[component j] the mass balances are the gradient of the convex function
 *   G(x) = sum_i c_i(x) - sum_j T_j x_j            (tableau method)
 * and every solid adds the linear constraint nu.x <= ln Ksp, whose Lagrange multiplier is the
 * amount precipitated (mol/L). The problem is a convex program, solved with a log-barrier Newton
 * method: it converges from any start and needs no reaction-specific guesses.
 */
const LN10 = Math.LN10;
const R = 8.314462618;
const T0 = 298.15;
const TINY = 1e-14;

export const vantHoff = (logK25, dHkJ, tempC) =>
  logK25 - ((dHkJ || 0) * 1000) / (LN10 * R) * (1 / (tempC + 273.15) - 1 / T0);

/** ln of the saturation product of a phase at a temperature. */
export const lnKspAt = (phase, tempC) =>
  phase.lnKspAt ? phase.lnKspAt(tempC) : LN10 * vantHoff(phase.logKsp, -(phase.dH || 0), tempC);

/** Gaussian elimination with partial pivoting; A and b are overwritten. */
function solveLinear(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (p !== c) { [A[p], A[c]] = [A[c], A[p]]; [b[p], b[c]] = [b[c], b[p]]; }
    const d = A[c][c];
    if (!(Math.abs(d) > 1e-300)) return null;
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / d;
      if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * b[k];
    b[r] = s / A[r][r];
  }
  return b;
}

/**
 * @param {Record<string, number>} totals component totals in mol/L (H may be negative)
 * @param {number} tempC
 * @param {{species: object, phases: object}} db
 */
export function solveEquilibrium(totals, tempC, db) {
  const present = new Set(["H"]);
  for (const [k, v] of Object.entries(totals)) if (k !== "H" && v > TINY) present.add(k);
  const inSystem = (a) => { for (const k in a) if (!present.has(k)) return false; return true; };

  const speciesList = Object.entries(db.species).filter(([, s]) => inSystem(s.a));
  const phaseList = Object.entries(db.phases).filter(([, p]) => inSystem(p.nu));

  // Components that take part in no species or phase are spectators and need no solving.
  const coupled = new Set(["H"]);
  for (const [, s] of speciesList) for (const k in s.a) coupled.add(k);
  for (const [, p] of phaseList) for (const k in p.nu) coupled.add(k);
  const names = [...coupled];
  const n = names.length;
  const idx = Object.fromEntries(names.map((k, i) => [k, i]));
  const T = names.map((k) => totals[k] || 0);

  const vec = (a) => { const v = new Float64Array(n); for (const k in a) v[idx[k]] = a[k]; return v; };
  const dot = (a, b) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * b[i]; return s; };
  const sp = speciesList.map(([id, s]) => ({ id, a: vec(s.a), lnK: LN10 * vantHoff(s.logK, s.dH, tempC) }));
  for (const k of names) sp.push({ id: null, a: vec({ [k]: 1 }), lnK: 0 });
  const ph = phaseList.map(([id, p]) => ({ id, nu: vec(p.nu), lnKsp: lnKspAt(p, tempC) }));

  // Start near neutral pH and lower the ions until every phase is undersaturated (feasible).
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = names[i] === "H" ? -7 * LN10 : Math.log(Math.max(T[i], 1e-20)) - 2;
  for (let g = 0; g < 400; g++) {
    let ok = true;
    for (const p of ph) {
      if (p.lnKsp - dot(p.nu, x) > 0.5) continue;
      ok = false;
      for (let i = 0; i < n; i++) if (p.nu[i] > 0 && names[i] !== "H") x[i] -= 1.5;
    }
    if (ok) break;
  }

  const value = (y, mu) => {
    let f = 0;
    for (const s of sp) { const e = s.lnK + dot(s.a, y); if (e > 60) return Infinity; f += Math.exp(e); }
    for (let i = 0; i < n; i++) f -= T[i] * y[i];
    for (const p of ph) { const sl = p.lnKsp - dot(p.nu, y); if (!(sl > 0)) return Infinity; f -= mu * Math.log(sl); }
    return f;
  };

  const newton = (mu, maxIter, tol) => {
    for (let it = 0; it < maxIter; it++) {
      const g = new Float64Array(n);
      const H = Array.from({ length: n }, () => new Float64Array(n));
      for (const s of sp) {
        const c = Math.exp(s.lnK + dot(s.a, x));
        for (let i = 0; i < n; i++) {
          if (!s.a[i]) continue;
          g[i] += s.a[i] * c;
          for (let j = 0; j < n; j++) if (s.a[j]) H[i][j] += s.a[i] * s.a[j] * c;
        }
      }
      for (let i = 0; i < n; i++) g[i] -= T[i];
      for (const p of ph) {
        const m = mu / (p.lnKsp - dot(p.nu, x));
        const m2 = (m * m) / mu;
        for (let i = 0; i < n; i++) {
          if (!p.nu[i]) continue;
          g[i] += p.nu[i] * m;
          for (let j = 0; j < n; j++) if (p.nu[j]) H[i][j] += p.nu[i] * p.nu[j] * m2;
        }
      }
      // Diagonal scaling resolves trace components (1e-12 M) as well as major ones.
      const d = new Float64Array(n);
      for (let i = 0; i < n; i++) d[i] = 1 / Math.sqrt(H[i][i] || 1e-300);
      const A = H.map((row, i) => { const r = new Float64Array(n); for (let j = 0; j < n; j++) r[j] = row[j] * d[i] * d[j]; r[i] += 1e-13; return r; });
      const step = solveLinear(A, Float64Array.from(g, (v, i) => -v * d[i]));
      if (!step) return false;
      let max = 0, slope = 0;
      for (let i = 0; i < n; i++) { step[i] *= d[i]; max = Math.max(max, Math.abs(step[i])); slope += step[i] * g[i]; }
      if (!Number.isFinite(max)) return false;
      if (max < tol) return true;
      let t = Math.min(1, 4 / max);
      for (const p of ph) { const ds = dot(p.nu, step); if (ds > 0) t = Math.min(t, 0.95 * (p.lnKsp - dot(p.nu, x)) / ds); }
      const f0 = value(x, mu);
      const y = new Float64Array(n);
      let accepted = false;
      for (let k = 0; k < 40; k++) {
        for (let i = 0; i < n; i++) y[i] = x[i] + t * step[i];
        if (value(y, mu) <= f0 + 1e-4 * t * slope + 1e-15 * Math.abs(f0)) { accepted = true; break; }
        t *= 0.5;
      }
      if (!accepted) return max < 1e-4;
      x.set(y);
    }
    return false;
  };

  /**
   * Exact finish. The barrier only identifies which phases are present; mu/slack is too close to
   * rounding error to give amounts. Newton on the KKT system with the active phases as equalities
   * then yields concentrations and amounts to machine precision.
   */
  const polish = (active, amounts) => {
    for (let round = 0; round < 12; round++) {
      const m = active.length;
      const nm = Float64Array.from(active, (p) => amounts.get(p.id) || 0);
      let ok = false;
      for (let it = 0; it < 40; it++) {
        const g = new Float64Array(n);
        const K = Array.from({ length: n + m }, () => new Float64Array(n + m));
        for (const s of sp) {
          const c = Math.exp(s.lnK + dot(s.a, x));
          for (let i = 0; i < n; i++) {
            if (!s.a[i]) continue;
            g[i] += s.a[i] * c;
            for (let j = 0; j < n; j++) if (s.a[j]) K[i][j] += s.a[i] * s.a[j] * c;
          }
        }
        const d = new Float64Array(n);
        for (let i = 0; i < n; i++) d[i] = 1 / Math.sqrt(K[i][i] || 1e-300);
        const rhs = new Float64Array(n + m);
        for (let i = 0; i < n; i++) {
          let r = T[i] - g[i];
          for (let k = 0; k < m; k++) r -= active[k].nu[i] * nm[k];
          rhs[i] = r * d[i];
          for (let j = 0; j < n; j++) K[i][j] *= d[i] * d[j];
        }
        for (let k = 0; k < m; k++) {
          for (let i = 0; i < n; i++) { K[i][n + k] = active[k].nu[i] * d[i]; K[n + k][i] = active[k].nu[i] * d[i]; }
          rhs[n + k] = active[k].lnKsp - dot(active[k].nu, x);
        }
        const step = solveLinear(K, rhs);
        if (!step) return null;
        let max = 0;
        for (let i = 0; i < n; i++) { step[i] *= d[i]; max = Math.max(max, Math.abs(step[i])); }
        if (!Number.isFinite(max)) return null;
        const t = Math.min(1, 2 / max);
        for (let i = 0; i < n; i++) x[i] += t * step[i];
        for (let k = 0; k < m; k++) nm[k] += t * step[n + k];
        if (max < 1e-10) { ok = true; break; }
      }
      if (!ok) return null;
      const dropped = active.filter((_, k) => nm[k] < 0);
      active.forEach((p, k) => amounts.set(p.id, nm[k]));
      if (dropped.length) {
        const worst = dropped.reduce((a, b) => (amounts.get(a.id) < amounts.get(b.id) ? a : b));
        active = active.filter((p) => p !== worst);
        amounts.delete(worst.id);
        continue;
      }
      const missing = ph.filter((p) => !active.includes(p) && dot(p.nu, x) - p.lnKsp > 1e-7);
      if (!missing.length) return amounts;
      active = [...active, missing[0]];
    }
    return null;
  };

  let converged = true;
  let amounts = new Map();
  if (!ph.length) converged = newton(0, 200, 1e-10);
  else {
    let mu = 1e-2;
    for (; ; mu *= 0.08) {
      converged = newton(mu, 60, 1e-4);
      if (mu < 1e-10) break;
    }
    const estimate = new Map(ph.map((p) => [p.id, mu / Math.max(p.lnKsp - dot(p.nu, x), 1e-300)]));
    const active = ph.filter((p) => estimate.get(p.id) > 1e-8);
    const saved = Float64Array.from(x);
    const exact = polish(active, new Map(active.map((p) => [p.id, estimate.get(p.id)])));
    if (exact) { amounts = exact; converged = true; }
    else { x.set(saved); amounts = estimate; converged = false; }
  }

  const free = {}, species = {}, phases = {};
  for (const k in totals) if (k !== "H" && totals[k] > 0 && !(k in idx)) free[k] = totals[k];
  names.forEach((k, i) => { free[k] = Math.exp(x[i]); });
  for (const s of sp) if (s.id) species[s.id] = Math.exp(s.lnK + dot(s.a, x));
  for (const [id, amount] of amounts) if (amount > 1e-9) phases[id] = amount;
  return { free, species, phases, pH: -x[idx.H] / LN10, converged };
}

/** Ion product, Ksp and saturation index log10(Q/Ksp) of every phase whose ions are present. */
export function saturation(free, tempC, phases) {
  const out = {};
  for (const [id, p] of Object.entries(phases)) {
    if (!Object.keys(p.nu).every((k) => free[k] > 0)) continue;
    const lnQ = Object.entries(p.nu).reduce((s, [k, v]) => s + v * Math.log(free[k]), 0);
    const lnK = lnKspAt(p, tempC);
    out[id] = { Q: Math.exp(lnQ), Ksp: Math.exp(lnK), SI: (lnQ - lnK) / LN10 };
  }
  return out;
}
