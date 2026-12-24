/** The Physics Virtual Laboratory card of the main vLab catalogue. Runs in the browser via Three.js/WebGL: no containers and no tokens. */
export const PHYSICS_LAB_ID = "physics-virtual-lab";

export const physicsCatalogLabs = () => [
  {
    id: PHYSICS_LAB_ID,
    labCode: PHYSICS_LAB_ID,
    title: "Physics Virtual Laboratory",
    category: "Physics",
    categoryId: null,
    categoryName: null,
    description:
      "University-level interactive 3D physics laboratory covering Mechanics, Electricity, Magnetism, Optics, Waves & Sound, Thermodynamics, Modern Physics, and Electronics with real-time simulations, measurement instruments, and live graphs.",
    durationMinutes: null,
    complexity: "Intermediate",
    kind: "physics-virtual",
    status: "active",
    runtimeType: "browser",
  },
];
