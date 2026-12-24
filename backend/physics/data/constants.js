/** CODATA 2022 fundamental physical constants in SI units. */
export const PHYSICAL_CONSTANTS = [
  { symbol: "g", name: "Standard Gravity", value: 9.80665, unit: "m/s²", uncertainty: 0, source: "CGPM (exact)", category: "Mechanics" },
  { symbol: "G", name: "Newtonian Constant of Gravitation", value: 6.6743e-11, unit: "m³/(kg·s²)", uncertainty: 1.5e-15, source: "CODATA 2022", category: "Mechanics" },
  { symbol: "c", name: "Speed of Light in Vacuum", value: 299792458, unit: "m/s", uncertainty: 0, source: "SI 2019 (exact)", category: "Universal" },
  { symbol: "h", name: "Planck Constant", value: 6.62607015e-34, unit: "J·s", uncertainty: 0, source: "SI 2019 (exact)", category: "Modern Physics" },
  { symbol: "hbar", name: "Reduced Planck Constant", value: 1.054571817e-34, unit: "J·s", uncertainty: 0, source: "SI 2019 (exact)", category: "Modern Physics" },
  { symbol: "e", name: "Elementary Charge", value: 1.602176634e-19, unit: "C", uncertainty: 0, source: "SI 2019 (exact)", category: "Electromagnetism" },
  { symbol: "m_e", name: "Electron Mass", value: 9.1093837139e-31, unit: "kg", uncertainty: 2.8e-40, source: "CODATA 2022", category: "Modern Physics" },
  { symbol: "m_p", name: "Proton Mass", value: 1.67262192595e-27, unit: "kg", uncertainty: 5.2e-37, source: "CODATA 2022", category: "Modern Physics" },
  { symbol: "m_n", name: "Neutron Mass", value: 1.67492750056e-27, unit: "kg", uncertainty: 8.5e-37, source: "CODATA 2022", category: "Modern Physics" },
  { symbol: "u", name: "Atomic Mass Unit", value: 1.66053906892e-27, unit: "kg", uncertainty: 5.2e-37, source: "CODATA 2022", category: "Modern Physics" },
  { symbol: "epsilon_0", name: "Vacuum Electric Permittivity", value: 8.8541878188e-12, unit: "F/m", uncertainty: 1.4e-21, source: "CODATA 2022", category: "Electromagnetism" },
  { symbol: "mu_0", name: "Vacuum Magnetic Permeability", value: 1.25663706127e-6, unit: "H/m", uncertainty: 2.0e-16, source: "CODATA 2022", category: "Electromagnetism" },
  { symbol: "k_e", name: "Coulomb Constant", value: 8.9875517923e9, unit: "N·m²/C²", uncertainty: 1.4, source: "CODATA 2022", category: "Electromagnetism" },
  { symbol: "k_B", name: "Boltzmann Constant", value: 1.380649e-23, unit: "J/K", uncertainty: 0, source: "SI 2019 (exact)", category: "Thermodynamics" },
  { symbol: "N_A", name: "Avogadro Constant", value: 6.02214076e23, unit: "1/mol", uncertainty: 0, source: "SI 2019 (exact)", category: "Thermodynamics" },
  { symbol: "R", name: "Molar Gas Constant", value: 8.314462618, unit: "J/(mol·K)", uncertainty: 0, source: "SI 2019 (exact)", category: "Thermodynamics" },
  { symbol: "sigma", name: "Stefan-Boltzmann Constant", value: 5.670374419e-8, unit: "W/(m²·K⁴)", uncertainty: 0, source: "SI 2019 (exact)", category: "Thermodynamics" },
  { symbol: "b_wien", name: "Wien Displacement Constant", value: 2.897771955e-3, unit: "m·K", uncertainty: 0, source: "CODATA 2022", category: "Modern Physics" },
  { symbol: "R_inf", name: "Rydberg Constant", value: 10973731.568157, unit: "1/m", uncertainty: 1.2e-5, source: "CODATA 2022", category: "Modern Physics" },
  { symbol: "a_0", name: "Bohr Radius", value: 5.29177210544e-11, unit: "m", uncertainty: 8.2e-21, source: "CODATA 2022", category: "Modern Physics" },
  { symbol: "rho_water", name: "Density of Water (20°C)", value: 998.2, unit: "kg/m³", uncertainty: 0.1, source: "NIST", category: "Fluid Mechanics" },
  { symbol: "v_sound", name: "Speed of Sound in Air (20°C)", value: 343.2, unit: "m/s", uncertainty: 0.2, source: "CRC Handbook", category: "Waves & Sound" },
];

export const CONSTANTS_BY_SYMBOL = Object.fromEntries(PHYSICAL_CONSTANTS.map((c) => [c.symbol, c.value]));
