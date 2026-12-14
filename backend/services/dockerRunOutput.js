/**
 * Formats helpful validation output for Docker & Containerization Lab runs.
 *
 * `hadolint` prints nothing to stdout when a Dockerfile has zero issues (exit code 0).
 * Showing "(Program finished with no output)" gives students no feedback on what was
 * checked, so when a Dockerfile / Compose check succeeds with empty output we attach a
 * clear validation confirmation and parsed image/instruction summary.
 */

const isDockerfilePath = (filePath) => {
  const base = String(filePath || "").split("/").pop().toLowerCase();
  return base === "dockerfile" || base.startsWith("dockerfile.") || base.endsWith(".dockerfile");
};

const isComposeYamlPath = (filePath) => {
  const lower = String(filePath || "").toLowerCase();
  return lower.endsWith(".yml") || lower.endsWith(".yaml");
};

const joinContinuationLines = (text) => {
  const rawLines = String(text || "").split(/\r?\n/);
  const logical = [];
  let buf = "";

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!buf && (!trimmed || trimmed.startsWith("#"))) continue;

    if (raw.trimEnd().endsWith("\\")) {
      const piece = raw.trimEnd().slice(0, -1).trim();
      buf = buf ? `${buf} ${piece}` : piece;
    } else {
      const piece = trimmed;
      const full = buf ? `${buf} ${piece}` : piece;
      if (full) logical.push(full);
      buf = "";
    }
  }
  if (buf) logical.push(buf);
  return { logical, lineCount: rawLines.length };
};

export const parseDockerfileSummary = (dockerfileText) => {
  const { logical, lineCount } = joinContinuationLines(dockerfileText);
  const stages = [];
  const instructions = [];
  const exposedPorts = [];
  let workdir = null;
  let user = null;
  let entrypoint = null;
  let cmd = null;
  let hasHealthcheck = false;

  for (const line of logical) {
    const match = /^([A-Za-z]+)\s+(.*)$/.exec(line);
    if (!match) continue;
    const keyword = match[1].toUpperCase();
    const rest = match[2].trim();
    instructions.push({ keyword, arg: rest, raw: `${keyword} ${rest}` });

    if (keyword === "FROM") {
      const fromMatch = /^(\S+)(?:\s+AS\s+(\S+))?/i.exec(rest);
      stages.push({
        baseImage: fromMatch ? fromMatch[1] : rest,
        alias: fromMatch?.[2] || null,
      });
    } else if (keyword === "WORKDIR") {
      workdir = rest;
    } else if (keyword === "EXPOSE") {
      rest.split(/\s+/).filter(Boolean).forEach((p) => exposedPorts.push(p));
    } else if (keyword === "USER") {
      user = rest;
    } else if (keyword === "ENTRYPOINT") {
      entrypoint = `${keyword} ${rest}`;
    } else if (keyword === "CMD") {
      cmd = `${keyword} ${rest}`;
    } else if (keyword === "HEALTHCHECK") {
      hasHealthcheck = true;
    }
  }

  return {
    stages,
    instructions,
    exposedPorts,
    workdir,
    user,
    entrypoint,
    cmd,
    hasHealthcheck,
    lineCount,
  };
};

export const isDockerRun = (payload, labType) => {
  const lt = String(labType || payload?.labType || "").toLowerCase();
  if (lt !== "docker") return false;
  const fp = String(payload?.path || "");
  return isDockerfilePath(fp) || isComposeYamlPath(fp);
};

const summarizeInstruction = (raw) => (raw.length > 90 ? `${raw.slice(0, 87)}...` : raw);

export const shapeDockerRunResult = (result, { filePath, content } = {}) => {
  if (!result || result.success !== true) return result;
  if (String(result.output || "").trim()) return result;

  const fileName = String(filePath || "Dockerfile").split("/").pop() || "Dockerfile";

  if (isComposeYamlPath(filePath)) {
    const lineCount = String(content || "").split(/\r?\n/).length;
    return {
      ...result,
      output: [
        "✓ Compose configuration check (docker compose config): passed (0 issues)",
        "",
        `Validated ${fileName} (${lineCount} lines).`,
        "",
        "Note: Static validation passed. Live containers are not started in this sandbox.",
      ].join("\n"),
    };
  }

  const summary = parseDockerfileSummary(content);
  const lines = [
    "✓ Dockerfile lint check (hadolint): passed (0 issues)",
    "",
  ];

  if (summary.instructions.length > 0) {
    lines.push(`Dockerfile Summary (${fileName}):`);
    if (summary.stages.length === 1) {
      const s = summary.stages[0];
      lines.push(`  Base Image : ${s.baseImage}${s.alias ? ` (as ${s.alias})` : ""}`);
    } else if (summary.stages.length > 1) {
      lines.push(
        `  Stages (${summary.stages.length}) : ${summary.stages.map((s) => (s.alias ? `${s.alias} (${s.baseImage})` : s.baseImage)).join(" -> ")}`
      );
    }
    if (summary.workdir) lines.push(`  Workdir    : ${summary.workdir}`);
    if (summary.exposedPorts.length > 0) lines.push(`  Ports      : ${summary.exposedPorts.join(", ")}`);
    if (summary.user) lines.push(`  User       : ${summary.user}`);
    lines.push(`  Steps (${summary.instructions.length})  :`);
    summary.instructions.forEach((inst, idx) => {
      lines.push(`    ${idx + 1}. ${summarizeInstruction(inst.raw)}`);
    });
    if (summary.entrypoint) lines.push(`  Entrypoint : ${summary.entrypoint}`);
    if (summary.cmd) lines.push(`  Startup    : ${summary.cmd}`);
    lines.push("");
    lines.push("Note: Static validation passed. Live container builds (`docker build` / `docker run`) are not executed in this sandbox.");
  } else {
    lines.push(`Validated ${fileName} (${summary.lineCount} lines) with 0 lint errors.`);
  }

  return {
    ...result,
    output: lines.join("\n"),
  };
};
