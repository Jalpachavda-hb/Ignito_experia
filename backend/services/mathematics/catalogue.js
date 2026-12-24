/** The Mathematics Virtual Laboratory card of the main vLab catalogue. Runs in the browser (Three.js/WebGL): no containers and no tokens. */
export const MATHEMATICS_LAB_ID = "mathematics-virtual-lab";

export const mathematicsCatalogLabs = () => [
  {
    id: MATHEMATICS_LAB_ID,
    labCode: MATHEMATICS_LAB_ID,
    title: "Mathematics Virtual Laboratory",
    category: "Mathematics",
    categoryId: null,
    categoryName: null,
    description:
      "Interactive 3D mathematics laboratory: Linear Algebra (vector spaces, transformations, rank, eigenvectors, linear systems, differential equations), Probability & Statistics (distributions, CLT, estimation, hypothesis testing, correlation, regression) and Queuing Theory (ten models simulated with real stochastic arrivals and service).",
    durationMinutes: null,
    complexity: "Intermediate",
    kind: "mathematics-virtual",
    status: "active",
    runtimeType: "browser",
  },
];

/** True when the database already has a browser-based mathematics lab row (then the built-in card is not added). */
export const isMathematicsVirtualRow = (l) => {
  const id = String(l.labCode || l.id || "").toLowerCase();
  const title = String(l.title || "").toLowerCase();
  return id === MATHEMATICS_LAB_ID || String(l.kind || "").toLowerCase() === "mathematics-virtual" || (String(l.runtimeType || "").toLowerCase() === "browser" && /\bmath(ematics)?\b/.test(title));
};
