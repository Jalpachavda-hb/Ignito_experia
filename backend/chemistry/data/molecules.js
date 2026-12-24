/**
 * Ball-and-stick geometry (angstrom) of isolated molecules, built from experimental bond lengths and
 * angles (CRC Handbook, "Structure of Free Molecules"). Atoms: [element, x, y, z].
 * Bonds: [from, to, order]; order 0 marks an ionic contact.
 */
const rad = (d) => (d * Math.PI) / 180;
/** Two bonds of length r at an angle, apex at the origin, opening downwards. */
const bent = (r, deg) => [1, -1].map((s) => [s * r * Math.sin(rad(deg / 2)), -r * Math.cos(rad(deg / 2)), 0]);
const T = 1 / Math.sqrt(3);
const tetra = (r) => [[T, T, T], [-T, -T, T], [-T, T, -T], [T, -T, -T]].map((p) => p.map((x) => x * r));
/** Trigonal pyramid with bond length r and H-X-H angle deg. */
const pyramid = (r, deg) => {
  const s = (2 / Math.sqrt(3)) * Math.sin(rad(deg / 2));
  const h = Math.sqrt(1 - s * s);
  return [0, 120, 240].map((a) => [r * s * Math.cos(rad(a)), -r * h, r * s * Math.sin(rad(a))]);
};
const H = (points) => points.map((p) => ["H", ...p]);
const m = (id, name, geometry, atoms, bonds, facts) => ({ id, name, geometry, atoms, bonds, ...facts });

const rockSalt = () => {
  const a = 2.82, atoms = [], bonds = [];
  const index = (x, y, z) => x * 9 + y * 3 + z;
  for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) for (let z = 0; z < 3; z++) {
    atoms.push([(x + y + z) % 2 ? "Cl" : "Na", (x - 1) * a, (y - 1) * a, (z - 1) * a]);
    if (x) bonds.push([index(x - 1, y, z), index(x, y, z), 0]);
    if (y) bonds.push([index(x, y - 1, z), index(x, y, z), 0]);
    if (z) bonds.push([index(x, y, z - 1), index(x, y, z), 0]);
  }
  return { atoms, bonds };
};
const salt = rockSalt();

const MODELS = [
  m("H2O", "Water", "Bent", [["O", 0, 0, 0], ...H(bent(0.9575, 104.51))], [[0, 1, 1], [0, 2, 1]], { formula: "H₂O", angles: "H–O–H 104.5°", lonePairs: 2, hybridisation: "sp³", dipole: 1.85, note: "Two lone pairs compress the angle below 109.5° and make the molecule polar." }),
  m("H2", "Hydrogen", "Linear", [["H", -0.3707, 0, 0], ["H", 0.3707, 0, 0]], [[0, 1, 1]], { formula: "H₂", angles: "Linear", lonePairs: 0, hybridisation: "1s–1s overlap", dipole: 0, note: "The shortest covalent bond, 0.741 Å." }),
  m("O2", "Oxygen", "Linear", [["O", -0.6035, 0, 0], ["O", 0.6035, 0, 0]], [[0, 1, 2]], { formula: "O₂", angles: "Linear", lonePairs: 4, hybridisation: "sp²", dipole: 0, note: "O₂ has two unpaired electrons and is paramagnetic. The drawn double bond does not show this." }),
  m("CO2", "Carbon dioxide", "Linear", [["C", 0, 0, 0], ["O", 1.16, 0, 0], ["O", -1.16, 0, 0]], [[0, 1, 2], [0, 2, 2]], { formula: "CO₂", angles: "O=C=O 180°", lonePairs: 4, hybridisation: "sp", dipole: 0, note: "The two polar bonds cancel, so the molecule has no dipole." }),
  m("CH4", "Methane", "Tetrahedral", [["C", 0, 0, 0], ...H(tetra(1.087))], [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]], { formula: "CH₄", angles: "H–C–H 109.5°", lonePairs: 0, hybridisation: "sp³", dipole: 0, note: "Four equal bonds at the tetrahedral angle." }),
  m("NH3", "Ammonia", "Trigonal pyramidal", [["N", 0, 0, 0], ...H(pyramid(1.012, 106.7))], [[0, 1, 1], [0, 2, 1], [0, 3, 1]], { formula: "NH₃", angles: "H–N–H 106.7°", lonePairs: 1, hybridisation: "sp³", dipole: 1.47, note: "The lone pair accepts protons and binds metal ions." }),
  m("HCl", "Hydrogen chloride", "Linear", [["Cl", 0.05, 0, 0], ["H", -1.2246, 0, 0]], [[0, 1, 1]], { formula: "HCl", angles: "Linear", lonePairs: 3, hybridisation: "not needed", dipole: 1.11, note: "Ionises completely in water." }),
  m("NaCl", "Sodium chloride (crystal lattice)", "Rock-salt lattice", salt.atoms, salt.bonds, { formula: "NaCl", angles: "90° between neighbours", lonePairs: null, hybridisation: "ionic", dipole: null, ionic: true, note: "Solid NaCl has no molecules: inside the crystal each ion has six neighbours at 2.82 Å. The lines show contacts, not covalent bonds." }),
  m("C2H5OH", "Ethanol", "Tetrahedral carbons, bent oxygen",
    [["C", -1.168, -0.395, 0], ["C", 0, 0.557, 0], ["O", 1.19, -0.222, 0], ["H", 1.94, 0.376, 0], ["H", -2.119, 0.142, 0], ["H", -1.122, -1.031, 0.887], ["H", -1.122, -1.031, -0.887], ["H", 0.045, 1.199, 0.887], ["H", 0.045, 1.199, -0.887]],
    [[0, 1, 1], [1, 2, 1], [2, 3, 1], [0, 4, 1], [0, 5, 1], [0, 6, 1], [1, 7, 1], [1, 8, 1]], { formula: "C₂H₅OH", angles: "C–O–H about 108°", lonePairs: 2, hybridisation: "sp³", dipole: 1.69, note: "The –OH group hydrogen-bonds with water, so ethanol is fully miscible." }),
  m("CH3COOH", "Acetic acid", "Planar carboxyl group",
    [["C", -1.392, 0.124, 0], ["C", 0.087, 0.144, 0], ["O", 0.757, 1.151, 0], ["O", 0.638, -1.082, 0], ["H", 1.602, -0.96, 0], ["H", -1.76, 1.147, 0], ["H", -1.764, -0.398, 0.882], ["H", -1.764, -0.398, -0.882]],
    [[0, 1, 1], [1, 2, 2], [1, 3, 1], [3, 4, 1], [0, 5, 1], [0, 6, 1], [0, 7, 1]], { formula: "CH₃COOH", angles: "O–C=O about 122°", lonePairs: 4, hybridisation: "sp² at the carboxyl carbon", dipole: 1.7, note: "Only the O–H proton is acidic (pKa 4.76)." }),
  m("H2SO4", "Sulfuric acid", "Tetrahedral at sulfur",
    [["S", 0, 0, 0], ["O", 0, 0.78, 1.193], ["O", 0, 0.78, -1.193], ["O", 1.22, -0.99, 0], ["O", -1.22, -0.99, 0], ["H", 1.98, -0.4, 0.12], ["H", -1.98, -0.4, -0.12]],
    [[0, 1, 2], [0, 2, 2], [0, 3, 1], [0, 4, 1], [3, 5, 1], [4, 6, 1]], { formula: "H₂SO₄", angles: "O=S=O about 114°, HO–S–OH about 102°", lonePairs: 8, hybridisation: "sp³-like", dipole: 2.72, note: "The S=O drawing is a formal convention; these bonds are short and strongly polar." }),
];
export const MOLECULE_MODELS = Object.fromEntries(MODELS.map((x) => [x.id, x]));

/** Display colour and covalent radius (angstrom). */
export const ATOM_STYLE = {
  H: { color: "#f2f2f2", radius: 0.31 }, C: { color: "#444a50", radius: 0.76 }, N: { color: "#3558d6", radius: 0.71 }, O: { color: "#d8322f", radius: 0.66 },
  S: { color: "#e2b714", radius: 1.05 }, Cl: { color: "#2fa84f", radius: 1.02 }, Na: { color: "#8b5cd6", radius: 1.02 },
};
