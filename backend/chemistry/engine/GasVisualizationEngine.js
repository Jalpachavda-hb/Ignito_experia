/** Bubble rate from gas actually released this second, plus vapour when boiling or steaming. */
import { GASES } from "../data/species.js";
import { gasVolumeMl } from "./ObservationEngine.js";

export function gasView(v) {
  const rateMl = Object.values(v.gasRate).reduce((s, n) => s + gasVolumeMl(n), 0);
  return {
    gases: Object.keys(v.gasRate).filter((g) => v.gasRate[g] > 1e-8).map((g) => ({ id: g, label: GASES[g].label, test: GASES[g].test })),
    rateMl, bubbles: rateMl > 0.002 ? Math.min(90, Math.ceil(4 + 14 * Math.sqrt(rateMl))) : 0,
    boiling: v.boiling, steam: v.boiling ? 1 : Math.max(0, Math.min(0.6, (v.tempC - 60) / 60)), burning: v.ignited,
  };
}
