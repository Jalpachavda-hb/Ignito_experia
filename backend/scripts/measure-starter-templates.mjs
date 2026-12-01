// READ-ONLY measurement of the S3 starter templates (no session, no student data, no writes).
// For each template: download time, archive size, file count, largest file, and the size the
// session item's `files` attribute would reach if every text body were cached (DynamoDB 400 KB).
//
// Usage (needs AWS credentials with s3:GetObject on TEST_CASES_BUCKET):
//   node scripts/measure-starter-templates.mjs
import { fetchStarterFilesFromS3, clearStarterCache } from "../services/fileRepository.js";

const TEMPLATES = [
  { name: ".NET Console", session: { labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "console" } },
  { name: ".NET MVC", session: { labId: "dotnet-lab", labType: "dotnet", dotnetSubtype: "mvc" } },
  { name: "Android", session: { labId: "mobile-app-lab", labType: "android" } },
  { name: "Data Science", session: { labId: "data-science-lab", labType: "datascience" } },
];
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

for (const t of TEMPLATES) {
  clearStarterCache();
  const t0 = Date.now();
  try {
    const files = await fetchStarterFilesFromS3({ ...t.session });
    const ms = Date.now() - t0;
    const total = files.reduce((s, f) => s + (f.size || 0), 0);
    const largest = files.reduce((m, f) => ((f.size || 0) > (m?.size || 0) ? f : m), null);
    const withBodies = Buffer.byteLength(JSON.stringify(files));
    const withoutBodies = Buffer.byteLength(JSON.stringify(files.map(({ content, ...r }) => r)));
    console.log(
      `${t.name.padEnd(13)} files=${String(files.length).padStart(4)}  unpacked=${kb(total).padStart(10)}  ` +
        `largest=${largest ? `${largest.path} (${kb(largest.size)})` : "-"}  ` +
        `files-attr(all bodies)=${kb(withBodies)}  files-attr(tree only)=${kb(withoutBodies)}  download+parse=${ms} ms`,
    );
  } catch (err) {
    console.log(`${t.name.padEnd(13)} FAILED: ${err.code || ""} ${err.message}`);
  }
}
process.exit(0);
