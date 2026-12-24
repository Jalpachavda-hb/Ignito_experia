import test, { mock } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import { canonicalLabType, getAllowedExtensions, resolveLabType } from "../../lib/labTypeMapper.js";
import { getExpectedReadySeconds, WARM_POOL_CAPABLE_LAB_TYPES } from "../../config/labStartup.js";
import { validateFile } from "../../utils/validation.js";
import { enrichLabWithCatalog, filterAndSortLabs, getCatalogInfra } from "../../services/labCatalog.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalogPath = path.join(__dirname, "..", "..", "catalog", "labs.json");
const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf-8"));
const catalogLabs = Array.isArray(catalog.labs) ? catalog.labs : Object.values(catalog.labs || {});

const NON_WARM_LAB_TYPES = new Set(["datascience", "testing", "dotnet", "android", "android-emulator"]);

test("catalog/labs.json contains all 47 labs (44 container, 3 aws-console)", () => {
  assert.equal(catalogLabs.length, 47);

  const containerLabs = catalogLabs.filter((entry) => entry.kind !== "aws-console");
  const awsLabs = catalogLabs.filter((entry) => entry.kind === "aws-console");
  assert.equal(containerLabs.length, 44);
  assert.equal(awsLabs.length, 3);
});

test("every container lab maps cleanly to backend type, extensions, startup estimate, and warm pool", () => {
  for (const entry of catalogLabs) {
    if (entry.kind === "aws-console") continue;

    const labId = entry.id;
    const labType = canonicalLabType(labId);
    assert.ok(labType, `${labId} should map to a canonical labType`);
    assert.equal(labType, entry.labType, `${labId} canonicalLabType should match catalog labType`);
    assert.equal(resolveLabType({ labId }), labType);

    const exts = getAllowedExtensions(labId);
    assert.ok(Array.isArray(exts) && exts.length > 0, `${labId} should have allowed extensions`);

    const readySeconds = getExpectedReadySeconds(labType);
    assert.ok(Number.isFinite(readySeconds) && readySeconds > 0, `${labId} ready seconds must be > 0`);

    if (!NON_WARM_LAB_TYPES.has(labType)) {
      assert.equal(
        WARM_POOL_CAPABLE_LAB_TYPES.has(labType),
        true,
        `${labId} (${labType}) should be in WARM_POOL_CAPABLE_LAB_TYPES`
      );
    }
  }
});

test("getCatalogInfra returns taskDefinitionFamily and sessionEnv for android and dotnet labs", () => {
  for (const [id, expectedEnv] of [
    ["mobile-app-lab", "LAB_BOOTSTRAP_URL"],
    ["android-emulator-lab", "LAB_BOOTSTRAP_URL"],
    ["dotnet-lab", "LAB_BOOTSTRAP_CONSOLE_URL"],
  ]) {
    const entry = catalogLabs.find((l) => l.id === id);
    const infra = getCatalogInfra(id);
    assert.equal(infra.taskDefinitionFamily, entry.infra.taskDefinitionFamily);
    assert.ok(infra.sessionEnv.includes(expectedEnv), `${id} sessionEnv should include ${expectedEnv}`);
  }
});

test("validateFile enforces per-lab extensions without substring collisions and supports DevOps files", () => {
  assert.equal(validateFile("/workspace/main.c", "#include <stdio.h>\nint main(){return 0;}", "c-lab").valid, true);
  assert.equal(validateFile("/workspace/Makefile", "all:\n\tgcc main.c", "c-lab").valid, true);
  assert.equal(validateFile("/workspace/Main.java", "public class Main {}", "c-lab").valid, false);
  assert.equal(validateFile("/workspace/App.csproj", "<Project />", "c-lab").valid, false);

  assert.equal(validateFile("/workspace/Program.cs", "class Program {}", "csharp-lab").valid, true);
  assert.equal(validateFile("/workspace/Views/Index.cshtml", "<h1>Hi</h1>", "csharp-lab").valid, false);
  assert.equal(validateFile("/workspace/Views/Index.cshtml", "<h1>Hi</h1>", "dotnet-lab").valid, true);

  assert.equal(validateFile("/workspace/analysis.py", "print(1)", "data-analytics-lab").valid, true);
  assert.equal(validateFile("/workspace/data.parquet", "", "data-analytics-lab").valid, false);

  assert.equal(validateFile("/workspace/Dockerfile", "FROM alpine", "docker-lab").valid, true);
  assert.equal(validateFile("/workspace/Dockerfile.dev", "FROM alpine", "docker-lab").valid, true);
  assert.equal(validateFile("/workspace/.dockerignore", "node_modules", "docker-lab").valid, true);
  assert.equal(validateFile("/workspace/Jenkinsfile", "pipeline {}", "jenkins-lab").valid, true);
  assert.equal(validateFile("/workspace/main.tf", "resource \"null_resource\" \"a\" {}", "terraform-lab").valid, true);
  assert.equal(validateFile("/workspace/.env", "APP_ENV=local", "php-laravel-lab").valid, true);
  assert.equal(validateFile("/workspace/lib/main.dart", "void main() {}", "flutter-lab").valid, true);
  assert.equal(validateFile("/workspace/stats.R", "x <- c(1,2,3)", "r-programming-lab").valid, true);
  assert.equal(validateFile("/workspace/stats.py", "x = 1", "r-programming-lab").valid, false);
  assert.equal(validateFile("/workspace/script.m", "disp(1);", "matlab-lab").valid, true);
});

test("enrichLabWithCatalog and filterAndSortLabs include new catalog labs and hide retired ones", () => {
  const rawLabs = [
    { id: "ai-lab", title: "Artificial Intelligence Lab", complexity: "advanced", runtimeType: "ide" },
    { id: "docker-lab", title: "Docker & Containerization Lab", complexity: "beginner", runtimeType: "ide" },
    { id: "retired-lab", title: "Legacy Lab", catalogStatus: "retired" },
  ];
  const enriched = rawLabs.map((l) => ({
    ...enrichLabWithCatalog(l),
    ...(l.catalogStatus ? { catalogStatus: l.catalogStatus } : {}),
  }));
  const filtered = filterAndSortLabs(enriched);
  assert.equal(filtered.length, 2);
  assert.equal(filtered[0].id, "docker-lab");
  assert.equal(filtered[1].id, "ai-lab");
  assert.equal(filtered[1].category, "AI & Machine Learning");
});

test("kali-lab and redhat-lab catalog enrichment enforces terminal ui and runtimeType", () => {
  for (const id of ["kali-lab", "redhat-lab"]) {
    const enriched = enrichLabWithCatalog({
      id,
      title: id,
      complexity: "beginner",
      runtimeType: "ide",
      runtime: { type: "ide", port: 8080, path: "/" },
    });
    assert.equal(enriched.ui?.type, "terminal");
    assert.equal(enriched.runtimeType, "terminal");
    assert.equal(enriched.runtime?.type, "terminal");
  }
});

test("data-science-lab catalog enrichment enforces ide ui, port 8080, and python data extensions", () => {
  const enriched = enrichLabWithCatalog({
    id: "data-science-lab",
    title: "Data Science-I",
    complexity: "intermediate",
    runtimeType: "jupyter",
    containerApiEnabled: false,
    containerApiPort: 8888,
    runtime: { type: "jupyter", port: 8888, path: "/notebooks/lab.ipynb", containerApi: { enabled: false, port: 8888 } },
  });
  assert.equal(enriched.ui?.type, "ide");
  assert.equal(enriched.runtimeType, "ide");
  assert.equal(enriched.runtime?.type, "ide");
  assert.equal(enriched.runtime?.port, 8080);
  assert.equal(enriched.runtime?.containerApi?.enabled, true);
  assert.equal(enriched.runtime?.containerApi?.port, 8080);
  const exts = getAllowedExtensions("data-science-lab");
  assert.ok(exts.includes("py") && exts.includes("csv"));
});

test("database labs catalog enrichment enforces ide ui, port 8080, and sql extensions", () => {
  for (const id of ["mysql-lab", "postgres-lab", "oracle-lab", "dbms-lab"]) {
    const enriched = enrichLabWithCatalog({
      id,
      title: id,
      complexity: "intermediate",
      runtimeType: "terminal",
      containerApiEnabled: false,
      containerApiPort: 8080,
      runtime: { type: "terminal", port: 8080, path: "/", containerApi: { enabled: false, port: 8080 } },
    });
    assert.equal(enriched.ui?.type, "ide");
    assert.equal(enriched.runtimeType, "ide");
    assert.equal(enriched.runtime?.type, "ide");
    assert.equal(enriched.runtime?.port, 8080);
    assert.equal(enriched.runtime?.containerApi?.enabled, true);
    const exts = getAllowedExtensions(id);
    assert.ok(exts.includes("sql"));
  }
});

test("labTools getSessionApiBaseUrl allows runtime type 'web' and getLabRuntime enforces catalog ide for database labs", async () => {
  let stubbedLab = {
    id: "react-lab",
    runtime: { type: "web", port: 8080, containerApi: { enabled: false, port: 8080 } },
  };
  mock.module("../../config/labs.js", {
    exports: {
      LAB_PORTS: {},
      getLabById: async () => stubbedLab,
    },
  });
  const { getSessionApiBaseUrl, getLabRuntime } = await import("../../lib/labTools.js");
  const url = await getSessionApiBaseUrl({
    labId: "react-lab",
    status: "running",
    publicIp: "127.0.0.1",
  });
  assert.equal(url, "http://127.0.0.1:8080");

  for (const id of ["mysql-lab", "postgres-lab", "oracle-lab"]) {
    stubbedLab = {
      id,
      runtimeType: "terminal",
      runtime: { type: "terminal", port: 8080, containerApi: { enabled: false, port: 8080 } },
    };
    const rt = await getLabRuntime(id);
    assert.equal(rt.type, "ide");
    assert.equal(rt.port, 8080);
    assert.equal(rt.containerApi.enabled, true);
  }
});
