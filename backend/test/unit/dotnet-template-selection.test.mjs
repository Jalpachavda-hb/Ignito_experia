/**
 * .NET starter template selection: Console and MVC each use their own S3 archive, decided by the
 * session's subtype everywhere (session start, bootstrap, restore, file listing).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { getStarterAssetKey } from "../../services/containerClient.js";
import { dotnetStarterKey, normalizeDotnetSubtype } from "../../services/dotnetProjectSwitch.js";

const MVC = "lab-assets/dotnet/mvc/latest.tar.gz";
const CONSOLE = "lab-assets/dotnet/console-snippet/latest.tar.gz";

test("the subtype picks the archive", () => {
  assert.equal(getStarterAssetKey({ labId: "dotnet-lab", dotnetSubtype: "mvc" }), MVC);
  assert.equal(getStarterAssetKey({ labId: "dotnet-lab", dotnetSubtype: "console" }), CONSOLE);
  assert.equal(getStarterAssetKey({ labId: "dotnet-lab", Subtype: "mvc" }), MVC, "MySQL column name");
});

test("a stale stored key never wins over the subtype (the Console lab showed MVC files)", () => {
  assert.equal(getStarterAssetKey({ labId: "dotnet-lab", dotnetSubtype: "console", starterAssetKey: MVC }), CONSOLE);
  assert.equal(getStarterAssetKey({ labId: "dotnet-lab", dotnetSubtype: "mvc", starterAssetKey: CONSOLE }), MVC);
});

test("other labs keep their own templates and stored keys", () => {
  assert.equal(getStarterAssetKey({ labId: "mobile-app-lab" }), "lab-assets/android/starter/latest.tar.gz");
  assert.equal(getStarterAssetKey({ labId: "data-science-lab" }), "lab-assets/datascience/notebook/latest.tar.gz");
  assert.equal(getStarterAssetKey({ labId: "x-lab", starterAssetKey: "custom/key.tar.gz" }), "custom/key.tar.gz");
  assert.equal(getStarterAssetKey({ labId: "python-lab" }), null);
});

test("subtype names are normalised", () => {
  assert.equal(normalizeDotnetSubtype("MVC"), "mvc");
  assert.equal(normalizeDotnetSubtype("console-snippet"), "console");
  assert.equal(normalizeDotnetSubtype(""), null);
  assert.equal(dotnetStarterKey("mvc"), MVC);
  assert.equal(dotnetStarterKey("console"), CONSOLE);
});
