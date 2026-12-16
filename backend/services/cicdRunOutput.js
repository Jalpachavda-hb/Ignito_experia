/**
 * Formats helpful validation output for CI/CD Pipelines Lab runs.
 *
 * `actionlint` and `yamllint` follow UNIX conventions and print nothing to stdout when a workflow
 * is valid (exit code 0). Showing "(Program finished with no output)" gives students no feedback
 * on what was validated, so when a YAML check succeeds with empty output we attach a factual
 * validation summary and parsed pipeline structure from the validated file.
 */

const stripQuotes = (s) => {
  const t = String(s || "").trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1);
  }
  return t;
};

const stripInlineComment = (line) => {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === "#" && !inSingle && !inDouble && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
};

const indentOf = (line) => line.length - line.trimStart().length;

export const parseWorkflowSummary = (yamlText) => {
  const lines = String(yamlText || "").split(/\r?\n/);
  let name = null;
  const triggers = [];
  const jobs = [];

  let section = null;
  let onIndent = -1;
  let triggerChildIndent = -1;
  let jobsIndent = -1;
  let currentJob = null;
  let jobFieldIndent = -1;
  let inSteps = false;
  let stepsIndent = -1;
  let currentStep = null;

  const flushStep = () => {
    if (currentJob && currentStep) {
      currentJob.steps.push(currentStep);
      currentStep = null;
    }
  };
  const flushJob = () => {
    flushStep();
    if (currentJob) {
      jobs.push(currentJob);
      currentJob = null;
    }
  };

  for (const rawLine of lines) {
    const cleaned = stripInlineComment(rawLine).replace(/\t/g, "  ");
    const trimmed = cleaned.trim();
    if (!trimmed) continue;
    const indent = indentOf(cleaned);

    if (indent === 0 && !trimmed.startsWith("-")) {
      flushJob();
      inSteps = false;
      const m = /^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(trimmed);
      if (!m) {
        section = null;
        continue;
      }
      const [, key, rest] = m;
      if (key === "name" && rest) {
        name = stripQuotes(rest);
        section = null;
      } else if (key === "on") {
        section = "on";
        onIndent = indent;
        triggerChildIndent = -1;
        if (rest) {
          if (rest.startsWith("[") && rest.endsWith("]")) {
            rest
              .slice(1, -1)
              .split(",")
              .map((s) => stripQuotes(s))
              .filter(Boolean)
              .forEach((t) => triggers.push(t));
          } else {
            triggers.push(stripQuotes(rest));
          }
        }
      } else if (key === "jobs") {
        section = "jobs";
        jobsIndent = indent;
      } else {
        section = null;
      }
      continue;
    }

    if (section === "on" && indent > onIndent) {
      if (triggerChildIndent === -1) triggerChildIndent = indent;
      if (indent === triggerChildIndent) {
        const m = /^([A-Za-z0-9_.-]+)\s*:/.exec(trimmed);
        if (m) triggers.push(m[1]);
      }
      continue;
    }

    if (section === "jobs" && indent > jobsIndent) {
      if (jobFieldIndent === -1 && !trimmed.startsWith("-")) {
        // First child level under `jobs:` is the job ID.
        const jm = /^([A-Za-z0-9_.-]+)\s*:/.exec(trimmed);
        if (jm) {
          flushJob();
          currentJob = { id: jm[1], runsOn: null, needs: null, steps: [] };
          jobFieldIndent = indent;
          inSteps = false;
          continue;
        }
      }

      if (indent === jobFieldIndent && !trimmed.startsWith("-")) {
        const jm = /^([A-Za-z0-9_.-]+)\s*:/.exec(trimmed);
        if (jm) {
          flushJob();
          currentJob = { id: jm[1], runsOn: null, needs: null, steps: [] };
          inSteps = false;
        }
        continue;
      }

      if (!currentJob) continue;

      if (inSteps && indent > stepsIndent) {
        if (trimmed.startsWith("-")) {
          flushStep();
          currentStep = { name: null, uses: null, run: null };
          const afterDash = trimmed.slice(1).trim();
          if (afterDash) {
            const sm = /^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(afterDash);
            if (sm) {
              if (sm[1] === "name") currentStep.name = stripQuotes(sm[2]);
              else if (sm[1] === "uses") currentStep.uses = stripQuotes(sm[2]);
              else if (sm[1] === "run") currentStep.run = stripQuotes(sm[2]);
            }
          }
        } else if (currentStep) {
          const sm = /^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(trimmed);
          if (sm) {
            if (sm[1] === "name" && sm[2]) currentStep.name = stripQuotes(sm[2]);
            else if (sm[1] === "uses" && sm[2]) currentStep.uses = stripQuotes(sm[2]);
            else if (sm[1] === "run" && sm[2] && sm[2] !== "|") currentStep.run = stripQuotes(sm[2]);
          }
        }
        continue;
      }

      inSteps = false;
      const fm = /^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(trimmed);
      if (fm) {
        const [, fKey, fVal] = fm;
        if (fKey === "runs-on" && fVal) currentJob.runsOn = stripQuotes(fVal);
        else if (fKey === "needs" && fVal) currentJob.needs = stripQuotes(fVal);
        else if (fKey === "steps") {
          inSteps = true;
          stepsIndent = indent;
        }
      }
    }
  }

  flushJob();
  return { name, triggers, jobs, lineCount: lines.length };
};

export const isCicdYamlRun = (payload, labType) => {
  const lt = String(labType || payload?.labType || "").toLowerCase();
  const fp = String(payload?.path || "").toLowerCase();
  return lt === "cicd" && (fp.endsWith(".yml") || fp.endsWith(".yaml"));
};

export const shapeCicdRunResult = (result, { filePath, content } = {}) => {
  if (!result || result.success !== true) return result;
  if (String(result.output || "").trim()) return result;

  const fileName = String(filePath || "workflow.yml").split("/").pop() || "workflow.yml";
  const summary = parseWorkflowSummary(content);
  const lines = [
    "✓ YAML syntax check (yamllint): passed",
    "✓ Workflow validation (actionlint): passed (0 issues)",
    "",
  ];

  if (summary.jobs.length > 0 || summary.triggers.length > 0) {
    lines.push(`Pipeline Summary (${fileName}):`);
    if (summary.name) lines.push(`  Name     : ${summary.name}`);
    if (summary.triggers.length > 0) lines.push(`  Triggers : ${summary.triggers.join(", ")}`);
    lines.push(`  Jobs (${summary.jobs.length}) :`);
    for (const job of summary.jobs) {
      const meta = [
        job.runsOn ? `runs-on: ${job.runsOn}` : null,
        job.needs ? `needs: ${job.needs}` : null,
      ].filter(Boolean).join(", ");
      lines.push(`    • ${job.id}${meta ? ` [${meta}]` : ""}`);
      job.steps.forEach((step, idx) => {
        const action = step.uses ? `uses: ${step.uses}` : step.run ? `run: ${step.run}` : null;
        const label = step.name || action || `Step ${idx + 1}`;
        const detail = step.name && action ? ` (${action})` : "";
        lines.push(`      ${idx + 1}. ${label}${detail}`);
      });
    }
    lines.push("");
    lines.push("Note: Static validation passed. Live runner jobs are not executed in this sandbox.");
  } else {
    lines.push(`Validated ${fileName} (${summary.lineCount} lines) with 0 lint errors.`);
  }

  return {
    ...result,
    output: lines.join("\n"),
  };
};
