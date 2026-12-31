#!/usr/bin/env node
// Cancel active CI runs for a PR when a reviewer finds fixes to save runner compute.
//   node scripts/ci-cancel.mjs --pr <number> [--reason <text>] [--dry-run] [--policy <path>]
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFlagValue } from "./lib/worktree-locks.mjs";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
const ACTIVE_STATUSES = new Set(["queued", "in_progress", "waiting", "pending", "requested"]);
const MAX_RUNS_LISTED = 20;

function defaultExecGh(args) {
  return execFileSync("gh", args, { encoding: "utf8" });
}

export function parseCancelArgs(argv) {
  const opts = {
    prNumber: null,
    reason: "review findings",
    dryRun: false,
    policyPath: resolve(REPO_ROOT, "project-policy.json"),
    explicitPolicy: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--pr") {
      const raw = readFlagValue(argv, i, arg);
      i += 1;
      if (!/^[1-9][0-9]*$/.test(raw)) {
        throw new Error(`--pr must be a positive integer, got "${raw}"`);
      }
      opts.prNumber = Number(raw);
    } else if (arg === "--reason") {
      opts.reason = readFlagValue(argv, i, arg);
      i += 1;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--policy") {
      opts.policyPath = resolve(readFlagValue(argv, i, arg));
      opts.explicitPolicy = true;
      i += 1;
    } else {
      throw new Error(`Unknown flag: ${arg}`);
    }
  }
  if (!opts.prNumber) {
    throw new Error("Missing required flag: --pr <number>");
  }
  return opts;
}

export function cancelActivePrRuns({
  prNumber,
  policyPath = resolve(REPO_ROOT, "project-policy.json"),
  explicitPolicy = false,
  dryRun = false,
  execGh = defaultExecGh,
}) {
  if (!existsSync(policyPath)) {
    if (explicitPolicy) {
      throw new Error(`Policy file not found: ${policyPath}`);
    }
  } else {
    const policy = JSON.parse(readFileSync(policyPath, "utf8"));
    if (policy?.ci?.cancelOnReviewFindings === false) {
      return { skippedByPolicy: true, cancelled: [], branch: "" };
    }
  }

  const prInfo = JSON.parse(
    execGh(["pr", "view", String(prNumber), "--json", "headRefName,headRefOid"]),
  );
  const branch = prInfo.headRefName;
  const headSha = prInfo.headRefOid;
  if (!branch) {
    throw new Error(`PR #${prNumber} did not report a headRefName`);
  }

  const runs = JSON.parse(
    execGh([
      "run",
      "list",
      "--branch",
      branch,
      "--json",
      "databaseId,status,headSha,name",
      "--limit",
      String(MAX_RUNS_LISTED),
    ]),
  );
  const activeRuns = runs.filter(
    (run) => ACTIVE_STATUSES.has(run.status) && (!headSha || run.headSha === headSha),
  );

  const cancelled = [];
  for (const run of activeRuns) {
    if (!dryRun) {
      execGh(["run", "cancel", String(run.databaseId)]);
    }
    cancelled.push({ id: run.databaseId, name: run.name || "CI", status: run.status });
  }
  return { skippedByPolicy: false, cancelled, branch };
}

function main() {
  let opts;
  try {
    opts = parseCancelArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`ci-cancel: ${error instanceof Error ? error.message : String(error)}`);
    console.error("usage: node scripts/ci-cancel.mjs --pr <number> [--reason <text>] [--dry-run]");
    process.exit(2);
  }

  try {
    const result = cancelActivePrRuns({
      prNumber: opts.prNumber,
      policyPath: opts.policyPath,
      explicitPolicy: opts.explicitPolicy,
      dryRun: opts.dryRun,
    });

    if (result.skippedByPolicy) {
      console.log("ci-cancel: skipped (project-policy.json ci.cancelOnReviewFindings is false)");
      return;
    }
    if (result.cancelled.length === 0) {
      console.log(`ci-cancel: no active runs on PR #${opts.prNumber} (${result.branch})`);
      return;
    }
    const verb = opts.dryRun ? "would cancel" : "cancelled";
    for (const run of result.cancelled) {
      console.log(`ci-cancel: ${verb} run ${run.id} (${run.name}, ${run.status}) — ${opts.reason}`);
    }
  } catch (error) {
    console.error(`ci-cancel: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
