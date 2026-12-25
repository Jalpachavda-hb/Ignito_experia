/** Modern physics: photoelectric effect, hydrogen-like spectra, radioactivity and nuclear energy, matter waves. */
export const H = 6.62607015e-34
export const C = 299792458
export const E_CHARGE = 1.602176634e-19
export const M_E = 9.1093837015e-31
export const HC_EV_NM = 1239.84198
export const U_MEV = 931.49410242

/* ───────── Photoelectric effect ───────── */
export const METALS = [
  { id: 'Cs', name: 'Caesium', phi: 2.14 }, { id: 'K', name: 'Potassium', phi: 2.29 }, { id: 'Na', name: 'Sodium', phi: 2.36 },
  { id: 'Ca', name: 'Calcium', phi: 2.87 }, { id: 'Zn', name: 'Zinc', phi: 4.33 }, { id: 'Cu', name: 'Copper', phi: 4.65 }, { id: 'Pt', name: 'Platinum', phi: 5.65 },
] as const
export const photonEv = (nm: number) => HC_EV_NM / nm
export const thresholdNm = (phi: number) => HC_EV_NM / phi
/**
 * Photocurrent model: photon flux ∝ intensity / photon energy; electrons emitted with kinetic
 * energies spread uniformly in [0, KEmax] (a stated simplification). A retarding potential V < 0
 * passes only electrons with KE > e|V|; V ≥ 0 collects all (saturation).
 */
export function photo(nm: number, intensityPct: number, phi: number, V: number, qe = 0.1) {
  const E = photonEv(nm)
  const KEmax = E - phi
  const flux = (intensityPct / 100) * (1 / E) // relative photons per second (1 mW scale)
  if (KEmax <= 0) return { E, KEmax: 0, stopping: 0, current: 0, emitted: false, flux }
  const sat = qe * flux * 1e3 // µA (arbitrary but proportional)
  const frac = V >= 0 ? 1 : Math.max(0, (KEmax + V) / KEmax)
  return { E, KEmax, stopping: KEmax, current: sat * frac, emitted: true, flux }
}

/* ───────── Hydrogen-like atoms ───────── */
export const RYDBERG_EV = 13.605693
export const levelEv = (n: number, Z = 1) => (-RYDBERG_EV * Z * Z) / (n * n)
/** Reduced-mass corrected emission wavelength (nm, vacuum) for ni → nf. */
export function transitionNm(ni: number, nf: number, Z = 1, reduced = 0.99945568) {
  const dE = (levelEv(ni, Z) - levelEv(nf, Z)) * reduced
  return HC_EV_NM / dE
}
export const SERIES = [{ nf: 1, name: 'Lyman', region: 'ultraviolet' }, { nf: 2, name: 'Balmer', region: 'visible' }, { nf: 3, name: 'Paschen', region: 'infrared' }, { nf: 4, name: 'Brackett', region: 'infrared' }, { nf: 5, name: 'Pfund', region: 'infrared' }]
export const bohrRadiusPm = (n: number, Z = 1) => (52.9177 * n * n) / Z

/* ───────── Radioactivity ───────── */
export const ISOTOPES = [
  { id: 'Tc99m', name: 'Technetium-99m', halfLife: 6.0067, unit: 'h', mode: 'γ (isomeric transition)', daughter: 'Tc-99', use: 'Medical imaging' },
  { id: 'I131', name: 'Iodine-131', halfLife: 8.0252, unit: 'd', mode: 'β⁻', daughter: 'Xe-131', use: 'Thyroid treatment' },
  { id: 'Rn222', name: 'Radon-222', halfLife: 3.8235, unit: 'd', mode: 'α', daughter: 'Po-218', use: 'Natural background' },
  { id: 'Co60', name: 'Cobalt-60', halfLife: 5.2714, unit: 'y', mode: 'β⁻ then γ', daughter: 'Ni-60', use: 'Radiotherapy, sterilising' },
  { id: 'Sr90', name: 'Strontium-90', halfLife: 28.79, unit: 'y', mode: 'β⁻', daughter: 'Y-90', use: 'Thickness gauges' },
  { id: 'C14', name: 'Carbon-14', halfLife: 5730, unit: 'y', mode: 'β⁻', daughter: 'N-14', use: 'Radiocarbon dating' },
  { id: 'U238', name: 'Uranium-238', halfLife: 4.468e9, unit: 'y', mode: 'α', daughter: 'Th-234', use: 'Dating rocks' },
] as const
export const decayConstant = (halfLife: number) => Math.LN2 / halfLife
/** Mass (u, atomic masses from AME2020) for nuclear Q-values. */
export const MASS_U = { n: 1.00866491595, H1: 1.00782503223, H2: 2.01410177812, H3: 3.0160492779, He4: 4.00260325413, U235: 235.0439299, Ba141: 140.914411, Kr92: 91.926156 }
/** Q = (Σm_initial − Σm_final) × 931.494 MeV/u. */
export const qValue = (initial: number[], final: number[]) => (initial.reduce((a, b) => a + b, 0) - final.reduce((a, b) => a + b, 0)) * U_MEV
export const FISSION_Q = qValue([MASS_U.U235, MASS_U.n], [MASS_U.Ba141, MASS_U.Kr92, 3 * MASS_U.n])
export const FUSION_Q = qValue([MASS_U.H2, MASS_U.H3], [MASS_U.He4, MASS_U.n])

/* ───────── Matter waves ───────── */
/** Relativistically correct de Broglie wavelength (nm) of an electron accelerated through V volts. */
export function electronLambdaNm(V: number) {
  const eV = E_CHARGE * V
  const p = Math.sqrt(2 * M_E * eV * (1 + eV / (2 * M_E * C * C)))
  return (H / p) * 1e9
}
/** Double-slit intensity on a screen at distance L (m) for slit separation d and width a (same units as λ). */
export function doubleSlit(y: number, lambda: number, d: number, a: number, L: number) {
  const s = y / Math.hypot(y, L)
  const beta = (Math.PI * a * s) / lambda
  const env = beta === 0 ? 1 : (Math.sin(beta) / beta) ** 2
  return Math.cos((Math.PI * d * s) / lambda) ** 2 * env
}
/** Particle in a 1-D box: Eₙ = n²h²/(8mL²) (eV), ψₙ(x) = √(2/L) sin(nπx/L). */
export const boxEnergyEv = (n: number, Lnm: number, m = M_E) => (n * n * H * H) / (8 * m * (Lnm * 1e-9) ** 2) / E_CHARGE
export const boxPsi = (n: number, x: number, L: number) => Math.sqrt(2 / L) * Math.sin((n * Math.PI * x) / L)
