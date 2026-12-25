/**
 * Flame-test emission and colour science. Line positions are NIST Atomic Spectra Database values
 * (air wavelengths); molecular bands (CaOH, SrOH, BaOH, CuCl) are given as band centres with
 * widths. The perceived colour is computed from the spectrum with the CIE 1931 2° observer
 * (multi-lobe Gaussian fit of Wyman, Sloan & Shirley, JCGT 2013) and converted to sRGB.
 */
export type Line = { nm: number; rel: number; width?: number; source: string; transition?: string }
export type FlameSalt = { id: string; element: string; salt: string; colourName: string; lines: Line[]; note?: string }

export const FLAME_SALTS: FlameSalt[] = [
  { id: 'Li', element: 'Lithium', salt: 'LiCl', colourName: 'Crimson red', lines: [{ nm: 670.8, rel: 1, source: 'Li', transition: '2p ²P → 2s ²S' }, { nm: 610.4, rel: 0.06, source: 'Li', transition: '3d ²D → 2p ²P' }] },
  { id: 'Na', element: 'Sodium', salt: 'NaCl', colourName: 'Intense yellow-orange', lines: [{ nm: 589.0, rel: 1, source: 'Na', transition: '3p ²P₃/₂ → 3s ²S₁/₂ (D₂)' }, { nm: 589.6, rel: 0.5, source: 'Na', transition: '3p ²P₁/₂ → 3s ²S₁/₂ (D₁)' }], note: 'Sodium is so bright that traces of it mask other colours.' },
  { id: 'K', element: 'Potassium', salt: 'KCl', colourName: 'Lilac', lines: [{ nm: 766.5, rel: 1, source: 'K', transition: '4p ²P₃/₂ → 4s ²S₁/₂' }, { nm: 769.9, rel: 0.5, source: 'K', transition: '4p ²P₁/₂ → 4s ²S₁/₂' }, { nm: 404.4, rel: 0.1, source: 'K', transition: '5p ²P → 4s ²S' }, { nm: 404.7, rel: 0.05, source: 'K', transition: '5p ²P → 4s ²S' }], note: 'The strong red lines lie where the eye is barely sensitive, so the faint violet lines matter: the flame looks lilac.' },
  { id: 'Ca', element: 'Calcium', salt: 'CaCl₂', colourName: 'Orange-red (brick red)', lines: [{ nm: 622, rel: 1, width: 9, source: 'CaOH band' }, { nm: 554, rel: 0.45, width: 6, source: 'CaOH band' }, { nm: 422.7, rel: 0.25, source: 'Ca', transition: '4s4p ¹P₁ → 4s² ¹S₀' }] },
  { id: 'Sr', element: 'Strontium', salt: 'SrCl₂', colourName: 'Crimson / scarlet', lines: [{ nm: 682, rel: 1, width: 10, source: 'SrOH band' }, { nm: 646, rel: 0.7, width: 8, source: 'SrOH band' }, { nm: 606, rel: 0.45, width: 7, source: 'SrOH band' }, { nm: 460.7, rel: 0.06, source: 'Sr', transition: '5s5p ¹P₁ → 5s² ¹S₀' }] },
  { id: 'Ba', element: 'Barium', salt: 'BaCl₂', colourName: 'Pale apple green', lines: [{ nm: 553.5, rel: 1, source: 'Ba', transition: '6s6p ¹P₁ → 6s² ¹S₀' }, { nm: 524, rel: 0.8, width: 6, source: 'BaOH band' }, { nm: 513, rel: 0.55, width: 6, source: 'BaOH band' }, { nm: 487, rel: 0.2, width: 6, source: 'BaOH band' }] },
  { id: 'Cu', element: 'Copper', salt: 'CuCl₂', colourName: 'Blue-green', lines: [{ nm: 526, rel: 1, width: 6, source: 'CuCl band' }, { nm: 538, rel: 0.6, width: 5, source: 'CuCl band' }, { nm: 488, rel: 0.6, width: 6, source: 'CuCl band' }, { nm: 435, rel: 0.55, width: 6, source: 'CuCl band' }, { nm: 521.8, rel: 0.5, source: 'Cu', transition: '3d¹⁰4d ²D₅/₂ → 3d¹⁰4p ²P₃/₂' }, { nm: 510.6, rel: 0.45, source: 'Cu', transition: '3d¹⁰4p ²P₃/₂ → 3d⁹4s² ²D₅/₂' }] },
]

/** Background burner emission (CH* 431 nm, C₂ Swan bands 516 / 563 nm): the faint blue of a clean flame. */
export const BURNER_LINES: Line[] = [{ nm: 431, rel: 0.5, width: 4, source: 'CH*' }, { nm: 516.5, rel: 0.25, width: 4, source: 'C₂' }, { nm: 473.7, rel: 0.15, width: 4, source: 'C₂' }]

const lobe = (x: number, mu: number, s1: number, s2: number) => { const t = (x - mu) / (x < mu ? s1 : s2); return Math.exp(-0.5 * t * t) }
export function cie(nm: number): [number, number, number] {
  const x = 1.056 * lobe(nm, 599.8, 37.9, 31.0) + 0.362 * lobe(nm, 442.0, 16.0, 26.7) - 0.065 * lobe(nm, 501.1, 20.4, 26.2)
  const y = 0.821 * lobe(nm, 568.8, 46.9, 40.5) + 0.286 * lobe(nm, 530.9, 16.3, 31.1)
  const z = 1.217 * lobe(nm, 437.0, 11.8, 36.0) + 0.681 * lobe(nm, 459.0, 26.0, 13.8)
  return [x, y, z]
}

/** Integrates the spectrum (lines broadened to Gaussians) against the CIE functions → XYZ. */
export function spectrumXYZ(lines: Line[]): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0]
  for (let nm = 380; nm <= 780; nm += 0.5) {
    let p = 0
    for (const l of lines) { const w = l.width ?? 0.8; p += l.rel * Math.exp(-0.5 * ((nm - l.nm) / w) ** 2) / w }
    if (p < 1e-9) continue
    const c = cie(nm)
    out[0] += p * c[0]; out[1] += p * c[1]; out[2] += p * c[2]
  }
  return out
}

const gamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
/** XYZ → displayable sRGB hex, normalised to full brightness; out-of-gamut colours are desaturated. */
export function xyzToHex([X, Y, Z]: [number, number, number]): string {
  let r = 3.2406 * X - 1.5372 * Y - 0.4986 * Z
  let g = -0.9689 * X + 1.8758 * Y + 0.0415 * Z
  let b = 0.0557 * X - 0.204 * Y + 1.057 * Z
  const m = Math.min(r, g, b)
  if (m < 0) { r -= m; g -= m; b -= m }
  const mx = Math.max(r, g, b) || 1
  return `#${[r, g, b].map((v) => Math.round(255 * gamma(Math.max(0, v / mx))).toString(16).padStart(2, '0')).join('')}`
}
export const flameColour = (lines: Line[]) => xyzToHex(spectrumXYZ(lines))
/** Relative luminous brightness (CIE Y) of a spectrum. */
export const luminance = (lines: Line[]) => spectrumXYZ(lines)[1]
export const photonEnergyEv = (nm: number) => 1239.84198 / nm
