/** Measurements on ball-and-stick models. */
import { MOLECULE_MODELS, ATOM_STYLE } from "../data/molecules.js";

export { MOLECULE_MODELS, ATOM_STYLE };
export const MODEL_DISCLAIMER = "Ball-and-stick models show atom positions and bonds. Atom sizes are not to scale, and the model does not show the electron density.";

const pos = (m, i) => m.atoms[i].slice(1, 4);
const sub = (a, b) => a.map((x, i) => x - b[i]);
export const bondLength = (m, [a, b]) => Math.hypot(...sub(pos(m, a), pos(m, b)));
export function bondAngle(m, a, apex, b) {
  const u = sub(pos(m, a), pos(m, apex)), v = sub(pos(m, b), pos(m, apex));
  const cos = u.reduce((s, x, i) => s + x * v[i], 0) / (Math.hypot(...u) * Math.hypot(...v));
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}
export function describeAtom(m, i) {
  const bonds = m.bonds.filter((b) => b[0] === i || b[1] === i);
  const partners = bonds.map((b) => (b[0] === i ? b[1] : b[0]));
  const angles = [];
  for (let x = 0; x < partners.length; x++) for (let y = x + 1; y < partners.length; y++) angles.push(bondAngle(m, partners[x], i, partners[y]));
  return { element: m.atoms[i][0], neighbours: partners.map((p) => m.atoms[p][0]), bondLengths: bonds.map((b) => bondLength(m, b)), angles };
}
export const describeBond = (m, i) => {
  const b = m.bonds[i];
  return { between: `${m.atoms[b[0]][0]}–${m.atoms[b[1]][0]}`, order: b[2], kind: ["Ionic contact", "Single bond", "Double bond", "Triple bond"][b[2]], length: bondLength(m, b) };
};
