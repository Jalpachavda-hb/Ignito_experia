/** Suspended particles, turbidity and sediment depth from the calculated amount of solid. */
import { volumes, solids } from "./ChemicalMixingEngine.js";
import { heightForVolume } from "../data/equipment.js";

/** Loosely packed sediment occupies several times the crystal volume; gels far more. */
const PACKING = { gelatinous: 14, curdy: 6, powder: 3, crystalline: 2, metal: 1.6 };

export function precipitateView(v, ds) {
  const L = Math.max(volumes(v).aqMl, 0.2) / 1000;
  const list = solids(v, ds).map((s) => {
    const settledMl = (s.grams / s.rho) * (PACKING[s.texture] || 3) * (1 - s.suspended);
    const gPerL = (s.grams * s.suspended * (s.scatter || 1)) / L;
    return { id: s.id, name: s.name, label: s.label, color: s.color, texture: s.texture, mirror: Boolean(s.mirror), grams: s.grams, settledMl, turbidity: 1 - Math.exp(-0.55 * gPerL), particles: Math.min(160, Math.round(42 * Math.sqrt(gPerL))), suspended: s.suspended };
  });
  const settled = list.reduce((s, x) => s + (x.mirror ? 0 : x.settledMl), 0);
  return {
    list, turbidity: 1 - list.reduce((t, x) => t * (1 - x.turbidity), 1),
    sedimentHeight: settled > 1e-4 ? heightForVolume(v.type, Math.min(settled, v.capacityMl * 0.8)) : 0,
    mirror: list.some((x) => x.mirror && x.grams > 0.002),
  };
}
