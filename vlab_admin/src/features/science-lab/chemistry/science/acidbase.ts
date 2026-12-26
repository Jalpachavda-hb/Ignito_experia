/**
 * Acid–base titration: exact pH from the charge balance (monoprotic acids/bases, 25 °C, ideal
 * dilute solution, additive volumes).
 */
export const KW = 1e-14

export type Species = { id: string; name: string; formula: string; kind: 'acid' | 'base'; strong: boolean; pKa?: number }
/** pKa of the acid, or of the conjugate acid for a base (NH4+ 9.25). */
export const SPECIES: Record<string, Species> = {
  HCl: { id: 'HCl', name: 'Hydrochloric acid', formula: 'HCl', kind: 'acid', strong: true },
  CH3COOH: { id: 'CH3COOH', name: 'Acetic (ethanoic) acid', formula: 'CH3COOH', kind: 'acid', strong: false, pKa: 4.76 },
  NaOH: { id: 'NaOH', name: 'Sodium hydroxide', formula: 'NaOH', kind: 'base', strong: true },
  NH3: { id: 'NH3', name: 'Ammonia', formula: 'NH3', kind: 'base', strong: false, pKa: 9.25 },
}

export const PAIRS = [
  { id: 'HCl-NaOH', analyte: 'HCl', titrant: 'NaOH', label: 'HCl (flask) with NaOH (burette): strong acid / strong base' },
  { id: 'CH3COOH-NaOH', analyte: 'CH3COOH', titrant: 'NaOH', label: 'CH₃COOH with NaOH: weak acid / strong base' },
  { id: 'NH3-HCl', analyte: 'NH3', titrant: 'HCl', label: 'NH₃ with HCl: weak base / strong acid' },
  { id: 'NaOH-HCl', analyte: 'NaOH', titrant: 'HCl', label: 'NaOH with HCl: strong base / strong acid' },
] as const

export type Indicator = { id: string; name: string; pKa: number; range: [number, number]; acid: string; base: string; acidAlpha: number; baseAlpha: number }
export const INDICATORS: Indicator[] = [
  { id: 'phenolphthalein', name: 'Phenolphthalein', pKa: 9.3, range: [8.2, 10.0], acid: '#ffffff', base: '#e8338b', acidAlpha: 0, baseAlpha: 0.75 },
  { id: 'methyl-orange', name: 'Methyl orange', pKa: 3.47, range: [3.1, 4.4], acid: '#e0302c', base: '#f2c12e', acidAlpha: 0.7, baseAlpha: 0.65 },
  { id: 'methyl-red', name: 'Methyl red', pKa: 5.1, range: [4.4, 6.2], acid: '#d8263a', base: '#f3d23a', acidAlpha: 0.7, baseAlpha: 0.65 },
  { id: 'bromothymol-blue', name: 'Bromothymol blue', pKa: 7.1, range: [6.0, 7.6], acid: '#e3d22b', base: '#2453c9', acidAlpha: 0.65, baseAlpha: 0.7 },
  { id: 'none', name: 'No indicator', pKa: 7, range: [7, 7], acid: '#ffffff', base: '#ffffff', acidAlpha: 0, baseAlpha: 0 },
]

/** Total amounts (mol) of each species in the flask after adding `vt` mL of titrant. */
function mixture(analyte: Species, ca: number, va: number, titrant: Species, ct: number, vt: number) {
  const V = (va + vt) / 1000 // L
  const amounts: { sp: Species; c: number }[] = [{ sp: analyte, c: (ca * va) / 1000 / V }, { sp: titrant, c: (ct * vt) / 1000 / V }]
  return { V, amounts }
}

/** Net charge function f([H+]) = positive − negative; decreasing in [H+]⁻¹ … solved by bisection on pH. */
function chargeImbalance(h: number, amounts: { sp: Species; c: number }[]): number {
  let pos = h, neg = KW / h
  for (const { sp, c } of amounts) {
    if (c <= 0) continue
    if (sp.kind === 'acid') {
      // HA ⇌ H+ + A−  (strong: fully dissociated). Counter-ion contributes to negative charge.
      neg += sp.strong ? c : (c * 10 ** -sp.pKa!) / (10 ** -sp.pKa! + h)
    } else {
      // Strong base MOH: M+ spectator. Weak base B + H+ ⇌ BH+ (pKa of BH+).
      pos += sp.strong ? c : (c * h) / (h + 10 ** -sp.pKa!)
    }
  }
  return pos - neg
}

export function solvePH(amounts: { sp: Species; c: number }[]): number {
  let lo = -1.5, hi = 15.5
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2
    // At low pH (large [H+]) the imbalance is positive; it falls as pH rises.
    if (chargeImbalance(10 ** -mid, amounts) > 0) lo = mid; else hi = mid
  }
  return (lo + hi) / 2
}

export function titrationPH(analyteId: string, ca: number, va: number, titrantId: string, ct: number, vt: number): number {
  const { amounts } = mixture(SPECIES[analyteId], ca, va, SPECIES[titrantId], ct, vt)
  return solvePH(amounts)
}

export const equivalenceVolume = (ca: number, va: number, ct: number) => (ca * va) / ct

export function titrationCurve(analyteId: string, ca: number, va: number, titrantId: string, ct: number, vMax: number, steps = 400): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i <= steps; i++) { const v = (vMax * i) / steps; out.push([v, titrationPH(analyteId, ca, va, titrantId, ct, v)]) }
  return out
}

/** Fraction of indicator in the base form, In⁻/(HIn + In⁻). */
export const basicFraction = (ind: Indicator, pH: number) => 1 / (1 + 10 ** (ind.pKa - pH))

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
/** Solution colour (rgb hex) and opacity for the indicator at a given pH. */
export function indicatorColor(ind: Indicator, pH: number): { color: string; alpha: number } {
  const f = basicFraction(ind, pH)
  const a = hex(ind.acid), b = hex(ind.base)
  const wa = (1 - f) * ind.acidAlpha, wb = f * ind.baseAlpha
  const w = wa + wb
  if (w < 1e-3) return { color: '#dbeafe', alpha: 0.28 }
  const c = a.map((x, i) => Math.round((x * wa + b[i] * wb) / w))
  return { color: `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`, alpha: 0.28 + 0.6 * Math.min(1, w) }
}
