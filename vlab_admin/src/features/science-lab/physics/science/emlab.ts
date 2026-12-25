/** University electricity and magnetism laboratory models. SI units. */
export const MU_0 = 4e-7 * Math.PI
export const EPS_0 = 8.8541878128e-12

/** Horizontal component of the Earth's field (T), approximate values from the WMM model. */
export const LOCATIONS = {
  ahmedabad: { name: 'Ahmedabad', BH: 3.62e-5 },
  delhi: { name: 'New Delhi', BH: 3.37e-5 },
  chennai: { name: 'Chennai', BH: 4.02e-5 },
  london: { name: 'London', BH: 1.94e-5 },
  equator: { name: 'Equator (Singapore)', BH: 4.08e-5 },
} as const
export type LocationId = keyof typeof LOCATIONS

/* ───── Tangent galvanometer and coil axis ───── */
/** Field at the centre of a flat circular coil: B = μ₀nI/(2r). */
export const coilCentreB = (n: number, I: number, r: number) => (MU_0 * n * I) / (2 * r)
/** Field on the axis at distance x: B = μ₀nIr² / (2(r² + x²)^{3/2}). */
export const coilAxisB = (n: number, I: number, r: number, x: number) => (MU_0 * n * I * r * r) / (2 * (r * r + x * x) ** 1.5)
/** The compass needle sets along the resultant of B (east–west) and B_H (north): tan θ = B/B_H. */
export const deflection = (B: number, BH: number) => (Math.atan2(B, BH) * 180) / Math.PI
/** Reduction factor K = 2rB_H/(μ₀n), so that I = K tan θ. */
export const reductionFactor = (n: number, r: number, BH: number) => (2 * r * BH) / (MU_0 * n)

/* ───── Deflection magnetometer (bar magnet of moment M, half-length l) ───── */
/** Tan A (end-on) position: B = μ₀/4π · 2Md / (d² − l²)². */
export const tanAField = (M: number, d: number, l: number) => (MU_0 / (4 * Math.PI)) * (2 * M * d) / (d * d - l * l) ** 2
/** Tan B (broadside-on) position: B = μ₀/4π · M / (d² + l²)^{3/2}. */
export const tanBField = (M: number, d: number, l: number) => (MU_0 / (4 * Math.PI)) * M / (d * d + l * l) ** 1.5

/* ───── Van de Graaff generator ───── */
export const sphereV = (Q: number, R: number) => Q / (4 * Math.PI * EPS_0 * R)
export const sphereC = (R: number) => 4 * Math.PI * EPS_0 * R
/** Breakdown voltage of a sphere-to-sphere air gap (Paschen-based fit for 1 atm, gaps of mm to cm): V ≈ 30 kV/cm · g + 1.35 kV. */
export const sparkVoltage = (gapM: number) => 3.0e6 * gapM + 1350
/** Corona onset on the dome: surface field V/R reaches about 3 MV/m (Peek, smooth sphere). */
export const coronaVoltage = (R: number) => 3.0e6 * R

/* ───── Temperature coefficient of resistance ───── */
export const WIRES = {
  copper: { name: 'Copper', alpha: 0.00393 },
  aluminium: { name: 'Aluminium', alpha: 0.00403 },
  platinum: { name: 'Platinum', alpha: 0.00385 },
  nickel: { name: 'Nickel', alpha: 0.0059 },
  nichrome: { name: 'Nichrome', alpha: 0.0004 },
  manganin: { name: 'Manganin', alpha: 0.000002 },
} as const
export type WireId = keyof typeof WIRES
/** R(T) = R₀(1 + αT) with R₀ at 0 °C. */
export const resAt = (R0: number, alpha: number, T: number) => R0 * (1 + alpha * T)

/* ───── Complex numbers and AC nodal analysis (Anderson's bridge) ───── */
export type Cx = [number, number]
export const cx = (re: number, im = 0): Cx => [re, im]
export const cadd = (a: Cx, b: Cx): Cx => [a[0] + b[0], a[1] + b[1]]
export const csub = (a: Cx, b: Cx): Cx => [a[0] - b[0], a[1] - b[1]]
export const cmul = (a: Cx, b: Cx): Cx => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]
export const cdiv = (a: Cx, b: Cx): Cx => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d] }
export const cabs = (a: Cx) => Math.hypot(a[0], a[1])
/** Solves the complex linear system A x = b (Gaussian elimination with partial pivoting). */
export function csolve(A: Cx[][], b: Cx[]): Cx[] {
  const n = b.length
  const M = A.map((r, i) => [...r.map((c) => [c[0], c[1]] as Cx), [b[i][0], b[i][1]] as Cx])
  for (let k = 0; k < n; k++) {
    let p = k
    for (let i = k + 1; i < n; i++) if (cabs(M[i][k]) > cabs(M[p][k])) p = i
    ;[M[k], M[p]] = [M[p], M[k]]
    for (let i = k + 1; i < n; i++) {
      const f = cdiv(M[i][k], M[k][k])
      for (let j = k; j <= n; j++) M[i][j] = csub(M[i][j], cmul(f, M[k][j]))
    }
  }
  const x: Cx[] = Array(n).fill(0).map(() => cx(0))
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n]
    for (let j = i + 1; j < n; j++) s = csub(s, cmul(M[i][j], x[j]))
    x[i] = cdiv(s, M[i][i])
  }
  return x
}
/**
 * Anderson's bridge. The supply E is across A–C. Arms: A–B is the unknown coil (L₁, R₁ + r₁), B–C is R₃,
 * C–D is R₄ and D–A is R₂. A capacitor C joins C and E, a resistor r joins D and E, and the detector
 * (resistance Rd) joins B and E. Returns the detector current from full nodal analysis.
 */
export function andersonDetector(o: { L1: number; R1: number; r1: number; R2: number; R3: number; R4: number; C: number; r: number; f: number; E?: number; Rd?: number }) {
  const w = 2 * Math.PI * o.f, E = o.E ?? 1, Rd = o.Rd ?? 50
  // Unknown nodes: A (driven at E), B, D, E'; C is ground. A voltage source is replaced by its Norton equivalent through 0.01 Ω.
  const Rs = 0.01
  const Y = (z: Cx) => cdiv(cx(1), z)
  const yAB = Y([o.R1 + o.r1, w * o.L1]), yBC = Y(cx(o.R3)), yCD = Y(cx(o.R4)), yDA = Y(cx(o.R2))
  const yCE = Y([0, -1 / (w * o.C)]), yDE = Y(cx(o.r)), yBE = Y(cx(Rd)), yS = Y(cx(Rs))
  // order: A, B, D, E
  const A: Cx[][] = [
    [cadd(cadd(yAB, yDA), yS), csub(cx(0), yAB), csub(cx(0), yDA), cx(0)],
    [csub(cx(0), yAB), cadd(cadd(yAB, yBC), yBE), cx(0), csub(cx(0), yBE)],
    [csub(cx(0), yDA), cx(0), cadd(cadd(yDA, yCD), yDE), csub(cx(0), yDE)],
    [cx(0), csub(cx(0), yBE), csub(cx(0), yDE), cadd(cadd(yBE, yDE), yCE)],
  ]
  const b: Cx[] = [cmul(yS, cx(E)), cx(0), cx(0), cx(0)]
  const [, VB, , VE] = csolve(A, b)
  const Id = cdiv(csub(VB, VE), cx(Rd))
  return { Id, IdAbs: cabs(Id), VdAbs: cabs(csub(VB, VE)) }
}
/** Balance conditions: R₁ = R₂R₃/R₄ − r₁ and L₁ = C·(R₃/R₄)·[r(R₄ + R₂) + R₂R₄]. */
export const andersonBalance = (o: { R2: number; R3: number; R4: number; C: number; r: number; r1: number }) => ({
  R1: (o.R2 * o.R3) / o.R4 - o.r1,
  L1: o.C * (o.R3 / o.R4) * (o.r * (o.R4 + o.R2) + o.R2 * o.R4),
})

/* ───── Quincke's method ───── */
/** Volume susceptibility (SI) of paramagnetic salt solutions: molar susceptibility × molarity, plus the water background. */
export const QUINCKE_LIQUIDS = {
  mncl2: { name: 'MnCl₂ solution', chiMolar: 1.83e-7, rho0: 998, rhoPerM: 105, defaultM: 1.0 },
  fecl3: { name: 'FeCl₃ solution', chiMolar: 1.69e-7, rho0: 998, rhoPerM: 130, defaultM: 1.0 },
  cuso4: { name: 'CuSO₄ solution', chiMolar: 1.95e-8, rho0: 998, rhoPerM: 150, defaultM: 1.0 },
  water: { name: 'Pure water (diamagnetic)', chiMolar: 0, rho0: 998, rhoPerM: 0, defaultM: 0 },
} as const
export type QuinckeId = keyof typeof QUINCKE_LIQUIDS
const CHI_WATER = -9.04e-6
/** Volume susceptibility χ = χ_water + χ_molar(m³/mol) × concentration (mol/m³). */
export const quinckeChi = (id: QuinckeId, molar: number) => CHI_WATER + QUINCKE_LIQUIDS[id].chiMolar * molar * 1000
export const quinckeRho = (id: QuinckeId, molar: number) => QUINCKE_LIQUIDS[id].rho0 + QUINCKE_LIQUIDS[id].rhoPerM * molar
/** Rise of the meniscus between the poles: h = (χ − χ_air) B² / (2μ₀ρg). */
export const quinckeRise = (chi: number, B: number, rho: number, g = 9.81, chiAir = 3.7e-7) => ((chi - chiAir) * B * B) / (2 * MU_0 * rho * g)
/** Electromagnet field in the gap: B = μ₀NI/g with soft saturation near 1.8 T. */
export const electromagnetB = (N: number, I: number, gap: number, Bsat = 1.8) => Bsat * Math.tanh((MU_0 * N * I) / gap / Bsat)
