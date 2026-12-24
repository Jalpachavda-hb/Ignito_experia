/** Laboratory equipment. `profile` (container interior, cm) drives both 3D geometry and fill height. */

/** Inner radius (cm) at height (cm) as a polyline [[height, radius], ...] from the inside bottom. */
export const VESSELS = {
  testTube: { name: "Test tube (20 mL)", capacityMl: 20, wall: 0.1, profile: [[0, 0.05], [0.1, 0.35], [0.3, 0.6], [0.6, 0.76], [0.85, 0.8], [15, 0.8]], maxHeatC: 500, group: "glassware", graduations: null },
  beaker100: { name: "Beaker (100 mL)", capacityMl: 100, wall: 0.15, profile: [[0, 2.3], [7, 2.3]], maxHeatC: 400, group: "glassware", graduations: [20, 40, 60, 80, 100], spout: true },
  beaker250: { name: "Beaker (250 mL)", capacityMl: 250, wall: 0.17, profile: [[0, 3.3], [9.5, 3.3]], maxHeatC: 400, group: "glassware", graduations: [50, 100, 150, 200, 250], spout: true },
  flask: { name: "Conical flask (250 mL)", capacityMl: 250, wall: 0.17, profile: [[0, 4.0], [0.4, 4.1], [9, 1.7], [10, 1.55], [13.5, 1.55]], maxHeatC: 400, group: "glassware", graduations: [50, 100, 150, 200], rim: true },
  volumetric100: { name: "Volumetric flask (100 mL)", capacityMl: 100, wall: 0.14, profile: [[0, 1.6314], [0.5, 2.4471], [1.8, 2.855], [3, 2.7191], [4.4, 1.813], [5.4, 0.9], [6, 0.65], [16, 0.65]], maxHeatC: 60, group: "glassware", mark: 100 },
  roundFlask: { name: "Round-bottom flask (250 mL)", capacityMl: 250, wall: 0.18, profile: [[0, 0.1], [0.3, 1.45], [1, 2.55], [2, 3.4], [3, 3.85], [4, 3.98], [5, 3.85], [6, 3.4], [7, 2.5], [7.7, 1.5], [8.4, 1.25], [13, 1.25]], maxHeatC: 400, group: "glassware", rim: true, needsRing: true },
  cylinder: { name: "Measuring cylinder (100 mL)", capacityMl: 100, wall: 0.14, profile: [[0, 1.35], [20, 1.35]], maxHeatC: 60, group: "measuring", graduations: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100], foot: true },
  burette: { name: "Burette (50 mL)", capacityMl: 50, wall: 0.1, profile: [[0, 0.52], [62, 0.52]], maxHeatC: 40, group: "measuring", graduations: [0, 10, 20, 30, 40, 50], inverted: true },
  sepFunnel: { name: "Separating funnel (250 mL)", capacityMl: 250, wall: 0.17, profile: [[0, 0.3], [2, 1.0], [6, 3.0], [9, 3.75], [12, 3.4], [14, 2.0], [15, 1.2], [17, 1.2]], maxHeatC: 60, group: "glassware", stand: true },
  watchGlass: { name: "Watch glass", capacityMl: 8, wall: 0.12, profile: [[0, 0.3], [0.1, 1.4], [0.3, 2.4], [0.7, 3.6]], maxHeatC: 250, group: "glassware" },
  crucible: { name: "Porcelain crucible", capacityMl: 25, wall: 0.2, profile: [[0, 1.0], [0.6, 1.35], [3.5, 1.9]], maxHeatC: 1100, group: "heating", opaque: true },
  condReceiver: { name: "Receiving flask (100 mL)", capacityMl: 100, wall: 0.15, profile: [[0, 2.8], [0.3, 2.95], [6.8, 1.25], [7.4, 1.1], [9.5, 1.1]], maxHeatC: 100, group: "glassware", rim: true },
};

/** Volume (mL) below a height, integrating the profile as stacked truncated cones. */
export function volumeAtHeight(type, h) {
  const p = VESSELS[type].profile;
  let v = 0;
  for (let i = 1; i < p.length; i++) {
    const [h0, r0] = p[i - 1], [h1, r1] = p[i];
    if (h <= h0) break;
    const top = Math.min(h, h1);
    const rt = r0 + ((r1 - r0) * (top - h0)) / (h1 - h0);
    v += (Math.PI * (top - h0) * (r0 * r0 + r0 * rt + rt * rt)) / 3;
  }
  return v;
}

/** Liquid height (cm) for a volume: the inverse of volumeAtHeight, so fill level is exact. */
export function heightForVolume(type, ml) {
  const p = VESSELS[type].profile;
  if (ml <= 0) return 0;
  let lo = 0, hi = p[p.length - 1][0];
  if (volumeAtHeight(type, hi) <= ml) return hi;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (volumeAtHeight(type, m) < ml) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

export const radiusAtHeight = (type, h) => {
  const p = VESSELS[type].profile;
  for (let i = 1; i < p.length; i++) if (h <= p[i][0]) return p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * (h - p[i - 1][0])) / (p[i][0] - p[i - 1][0]);
  return p[p.length - 1][1];
};

/** Stations hold one vessel. ua = heat-transfer coefficient (W/K) to a vessel standing on it. */
export const STATIONS = {
  hotplate: { name: "Hot plate with magnetic stirrer", min: 25, max: 350, ramp: 4, cool: 1.2, ua: 1.2, stir: true, accepts: ["beaker100", "beaker250", "flask", "roundFlask", "crucible", "watchGlass"] },
  mantle: { name: "Digital heating mantle", min: 25, max: 250, ramp: 3, cool: 1, ua: 1.6, accepts: ["roundFlask"] },
  waterbath: { name: "Water bath", min: 25, max: 100, ramp: 2, cool: 0.4, ua: 3.2, accepts: ["beaker100", "beaker250", "flask", "testTube", "roundFlask"] },
  burner: { name: "Bunsen burner on tripod", min: 25, max: 1000, ramp: 120, cool: 60, ua: 0.3, flame: true, accepts: ["beaker100", "beaker250", "crucible", "testTube", "flask"] },
  icebath: { name: "Ice bath", fixed: 0, ua: 2.5, accepts: ["beaker100", "beaker250", "flask", "testTube", "roundFlask"] },
  burette: { name: "Burette stand", accepts: ["burette"] },
  titration: { name: "Under the burette", accepts: ["flask", "beaker100", "beaker250"], stir: true },
  balance: { name: "Digital balance", accepts: ["beaker100", "beaker250", "crucible", "watchGlass", "flask", "testTube"] },
  spectro: { name: "Spectrophotometer sample holder", accepts: ["testTube", "beaker100", "beaker250", "flask", "volumetric100"] },
  distillation: { name: "Distillation head and condenser", accepts: ["roundFlask"] },
  receiver: { name: "Distillate receiver", accepts: ["condReceiver", "cylinder", "flask", "beaker100"] },
};

const item = (id, name, group, description, use) => ({ id, name, group, description, use });
export const EQUIPMENT = [
  ...Object.entries(VESSELS).map(([id, v]) => ({ id, name: v.name, group: v.group, capacityMl: v.capacityMl, description: v.opaque ? "Heat-resistant porcelain container." : "Borosilicate glass container.", use: "container" })),
  ...Object.entries(STATIONS).filter(([id]) => !["titration", "receiver"].includes(id)).map(([id, s]) => ({ id: id === "burette" ? "buretteStand" : id, name: s.name, group: s.ua ? "heating" : "measuring", description: s.max ? `Range ${s.min}–${s.max} °C.` : "Holds one container.", use: "station" })),
  item("testTubeRack", "Test tube rack", "support", "Holds test tubes upright.", "support"),
  item("reagentBottle", "Reagent bottle", "glassware", "Labelled stock bottle on the shelf.", "source"),
  item("dropper", "Dropper", "measuring", "Delivers 0.05 mL drops.", "tool"),
  item("pipette", "Graduated pipette", "measuring", "Delivers a set volume between containers.", "tool"),
  item("funnel", "Filter funnel and paper", "glassware", "Separates a solid from a liquid.", "tool"),
  item("condenser", "Liebig condenser", "glassware", "Water-cooled condenser for distillation.", "support"),
  item("thermometer", "Digital thermometer and probe", "measuring", "Reads the liquid temperature, ±0.1 °C.", "instrument"),
  item("phMeter", "pH meter", "measuring", "Glass electrode; can be calibrated with buffers.", "instrument"),
  item("conductivityMeter", "Conductivity meter", "measuring", "Reads conductivity in mS/cm.", "instrument"),
  item("spectrophotometer", "UV-visible spectrophotometer", "measuring", "Absorbance at 350–800 nm in a 1 cm cuvette.", "instrument"),
  item("meltingApparatus", "Melting point apparatus", "measuring", "Heats a capillary sample and records its melting range.", "instrument"),
  item("electrochemicalCell", "Electrochemical cell with voltmeter", "measuring", "Two half-cells, electrodes and a salt bridge.", "instrument"),
  item("flameStation", "Flame-test loop and burner", "heating", "Nichrome loop for flame colours.", "instrument"),
  item("stopwatch", "Stopwatch", "measuring", "Simulation time.", "instrument"),
  item("stirBar", "Magnetic stir bar", "tools", "PTFE-coated follower for the stirrer.", "tool"),
  item("glassRod", "Glass stirring rod", "tools", "Manual stirring.", "tool"),
  item("spatula", "Spatula", "tools", "Transfers weighed solids.", "tool"),
  item("clampStand", "Clamp stand", "support", "Holds burettes and flasks.", "support"),
  item("tripod", "Tripod and wire gauze", "support", "Supports a beaker over the burner.", "support"),
  item("gasCollector", "Gas collection syringe", "measuring", "Shows the volume of gas evolved at 25 °C and 1 atm.", "instrument"),
  item("safetyKit", "Goggles, gloves and fume hood", "safety", "Must be put on before starting an experiment.", "safety"),
];
