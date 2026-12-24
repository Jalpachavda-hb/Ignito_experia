/** Turns a vessel's calculated state into what the renderer draws. No chemistry is decided here. */
import { VESSELS, heightForVolume, radiusAtHeight } from "../data/equipment.js";
import { volumes } from "./ChemicalMixingEngine.js";
import { appearance } from "./ObservationEngine.js";

/** Fill level, meniscus, colour and opacity of the liquid. Heights and radii are in cm. */
export function liquidView(v, ds) {
  const vol = volumes(v);
  if (vol.totalMl < 0.01) return { empty: true, height: 0, radius: 0, layers: [], fraction: 0, volumeMl: 0, colorName: "none" };
  const color = appearance(v, ds);
  const top = heightForVolume(v.type, vol.totalMl);
  // Colourless liquids stay clear: only a faint tint so the surface can be seen.
  const aqueous = { kind: "aqueous", color: color.colorless ? "#e3f1fa" : color.hex, opacity: color.colorless ? 0.26 : Math.min(0.94, 0.35 + 0.6 * color.strength) };
  const organic = { kind: "organic", color: "#f3e6bb", opacity: 0.4 };
  const layers = [];
  if (vol.layerMl > 0.02 && vol.aqMl > 0.02) {
    const organicOnTop = vol.layerDensity < 1;
    const split = heightForVolume(v.type, organicOnTop ? vol.aqMl : vol.layerMl);
    layers.push({ ...(organicOnTop ? aqueous : organic), from: 0, to: split }, { ...(organicOnTop ? organic : aqueous), from: split, to: top });
  } else layers.push({ ...(vol.aqMl >= vol.layerMl ? aqueous : organic), from: 0, to: top });
  const radius = radiusAtHeight(v.type, top);
  return { empty: false, height: top, radius, meniscus: Math.min(0.18, 0.04 + 0.12 / Math.max(radius, 0.4)), layers, colorName: color.name, volumeMl: vol.totalMl, fraction: vol.totalMl / v.capacityMl };
}

/** Outline [radius, height] of the liquid column between two heights, following the glass. */
export function columnProfile(type, a, b, inset = 0.04) {
  const at = (h) => [Math.max(0.01, radiusAtHeight(type, h) - inset), h];
  return [at(a), ...VESSELS[type].profile.filter(([h]) => h > a + 1e-3 && h < b - 1e-3).map(([h]) => at(h)), at(b)];
}
