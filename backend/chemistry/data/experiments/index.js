import fundamentals from "./fundamentals.js";
import analytical from "./analytical.js";
import physical from "./physical.js";
import inorganic from "./inorganic.js";
import organic from "./organic.js";
import instrumental from "./instrumental.js";

export const EXPERIMENT_CATEGORIES = {
  fundamental: { name: "Fundamental Chemistry", description: "Atoms, solutions, pH and heat of reaction." },
  analytical: { name: "Analytical Chemistry", description: "Titrations, buffers, solubility and ion analysis." },
  physical: { name: "Physical Chemistry", description: "Rates, equilibrium, cells and energy." },
  inorganic: { name: "Inorganic Chemistry", description: "Flame colours, complexes and redox chemistry." },
  organic: { name: "Organic Chemistry", description: "Tests, synthesis and purification." },
  instrumental: { name: "Instrumental Analysis", description: "Spectrophotometer, pH meter and conductivity." },
};
export const EXPERIMENTS = [...fundamentals, ...analytical, ...physical, ...inorganic, ...organic, ...instrumental].sort((a, b) => a.number - b.number);
