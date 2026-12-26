/** Fluid statics and dynamics. SI units unless stated. */
export const P_ATM = 101325
export const FLUIDS = {
  water: { name: 'Water', rho: 998, eta: 1.0e-3, gamma: 0.0728, colour: '#7dd3fc' },
  seawater: { name: 'Sea water', rho: 1025, eta: 1.08e-3, gamma: 0.0735, colour: '#38bdf8' },
  oil: { name: 'Vegetable oil', rho: 920, eta: 0.065, gamma: 0.032, colour: '#fde047' },
  glycerol: { name: 'Glycerol', rho: 1260, eta: 1.41, gamma: 0.0634, colour: '#fef9c3' },
  mercury: { name: 'Mercury', rho: 13534, eta: 1.53e-3, gamma: 0.485, colour: '#a1a1aa' },
} as const
export type FluidId = keyof typeof FLUIDS

export const hydrostatic = (rho: number, g: number, h: number, P0 = P_ATM) => P0 + rho * g * h
/** Floating / sinking: submerged fraction (capped at 1), buoyant force, apparent weight. */
export function buoyancy(objRho: number, V: number, fluidRho: number, g: number) {
  const frac = Math.min(1, objRho / fluidRho)
  const Fb = fluidRho * V * frac * g
  const W = objRho * V * g
  return { frac, Fb, W, apparent: W - fluidRho * V * g, floats: objRho < fluidRho }
}
/** Isothermal barometric formula (T = 288.15 K): P = P₀ e^(−Mgh/RT). */
export const barometric = (h: number, T = 288.15) => P_ATM * Math.exp((-0.0289644 * 9.80665 * h) / (8.314462618 * T))
/** Standard atmosphere (troposphere lapse 6.5 K/km) for comparison. */
export const isa = (h: number) => P_ATM * (1 - (0.0065 * h) / 288.15) ** 5.25588
export const hydraulic = (F1: number, A1: number, A2: number) => ({ F2: (F1 * A2) / A1, P: F1 / A1, travelRatio: A1 / A2 })

/** Venturi: continuity v₂ = v₁A₁/A₂; Bernoulli ΔP = ½ρ(v₂² − v₁²). */
export function venturi(v1: number, ratio: number, rho = 998) {
  const v2 = v1 * ratio
  const dP = 0.5 * rho * (v2 * v2 - v1 * v1)
  return { v2, dP, dh: dP / (rho * 9.81) }
}
/** Stokes terminal velocity of a sphere, with the Reynolds number to show when Stokes' law is valid. */
export function stokes(r: number, rhoS: number, fluid: FluidId, g = 9.81) {
  const f = FLUIDS[fluid]
  const vt = (2 * r * r * (rhoS - f.rho) * g) / (9 * f.eta)
  const Re = (f.rho * Math.abs(vt) * 2 * r) / f.eta
  return { vt, Re, valid: Re < 1, drag: 6 * Math.PI * f.eta * r * vt, tau: (2 * r * r * rhoS) / (9 * f.eta) }
}
/** Jurin's law for capillary rise h = 2γ cos θ / (ρ g r). */
export const capillaryRise = (gamma: number, thetaDeg: number, rho: number, r: number, g = 9.81) => (2 * gamma * Math.cos((thetaDeg * Math.PI) / 180)) / (rho * g * r)
