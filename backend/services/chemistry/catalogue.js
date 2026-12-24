/** The Chemistry Lab card of the lab catalogue. It runs in the browser: no container and no tokens. */
export const CHEMISTRY_LAB_ID = "chemistry-virtual-lab";
export const chemistryCatalogLabs = () => [{
  id: CHEMISTRY_LAB_ID,
  labCode: CHEMISTRY_LAB_ID,
  title: "Chemistry Virtual Laboratory",
  category: "Chemistry",
  categoryId: null,
  categoryName: null,
  description: "A 3D chemistry laboratory with an interactive periodic table, a chemical inventory and guided experiments with calculated results.",
  durationMinutes: null,
  complexity: "Beginner",
  kind: "chemistry-virtual",
  status: "active",
  runtimeType: "browser",
}];
