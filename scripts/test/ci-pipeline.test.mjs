import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { cancelActivePrRuns, parseCancelArgs } from "../ci-cancel.mjs";
import { classifyChanges, matchesAnyGlob, parseClassifyArgs } from "../ci-classify.mjs";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CI_STEP_SCRIPT = join(REPO_ROOT, "scripts/ci-step.sh");
const REPO_POLICY = JSON.parse(readFileSync(join(REPO_ROOT, "project-policy.json"), "utf8"));

function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), "scaffold-ci-test-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function cleanCiEnv(extra = {}) {
  return {
    PATH: process.env.PATH || "",
    HOME: process.env.HOME || "",
    RUNNER_DEBUG: "0",
    ...extra,
  };
}

test("ci-classify ** globs match arbitrarily nested docs, tooling, skills, actions, and code paths", () => {
  assert.equal(matchesAnyGlob("docs/agents/ci-and-release.md", ["docs/**"]), true);
  assert.equal(matchesAnyGlob("docs/todos/done/J2.md", ["docs/**"]), true);
  assert.equal(matchesAnyGlob("scripts/lib/worktree-locks.mjs", ["scripts/**"]), true);
  assert.equal(matchesAnyGlob(".agents/skills/review-gates/build.mjs", [".agents/skills/**"]), true);
  assert.equal(matchesAnyGlob(".github/actions/run-step/action.yml", [".github/actions/**"]), true);

  const nestedDocs = classifyChanges({
    policy: REPO_POLICY,
    changedFiles: ["docs/plans/bootstrap.md", "docs/todos/done/T1.md"],
    eventName: "pull_request",
    isDraft: false,
  });
  assert.equal(nestedDocs.code, false);
  assert.equal(nestedDocs.tooling, false);
  assert.equal(nestedDocs.todos, false);

  const nestedScript = classifyChanges({
    policy: REPO_POLICY,
    changedFiles: ["scripts/lib/worktree-locks.mjs"],
    eventName: "pull_request",
    isDraft: false,
  });
  assert.equal(nestedScript.code, true);
  assert.equal(nestedScript.tooling, true);
  assert.equal(nestedScript.todos, false);

  const actionFile = classifyChanges({
    policy: REPO_POLICY,
    changedFiles: [".github/actions/run-step/action.yml"],
    eventName: "pull_request",
    isDraft: false,
  });
  assert.equal(actionFile.code, true);
  assert.equal(actionFile.tooling, true);
});

test("ci-classify enforces ready-only, label-only, every-push, push-to-main, and rejects unknown prTrigger", () => {
  const draftCode = classifyChanges({
    policy: REPO_POLICY,
    changedFiles: ["packages/core/src/index.ts"],
    eventName: "pull_request",
    isDraft: true,
  });
  assert.equal(draftCode.code, true);
  assert.equal(draftCode.runHeavy, false);

  const labelPolicy = structuredClone(REPO_POLICY);
  labelPolicy.ci.prTrigger = "label-only";
  assert.equal(
    classifyChanges({
      policy: labelPolicy,
      changedFiles: ["packages/core/src/index.ts"],
      eventName: "pull_request",
      isDraft: false,
      labels: [],
    }).runHeavy,
    false,
  );
  assert.equal(
    classifyChanges({
      policy: labelPolicy,
      changedFiles: ["packages/core/src/index.ts"],
      eventName: "pull_request",
      isDraft: false,
      labels: ["run-ci"],
    }).runHeavy,
    true,
  );

  const pushMain = classifyChanges({
    policy: labelPolicy,
    changedFiles: ["docs/README.md"],
    eventName: "push",
    isDraft: false,
  });
  assert.deepEqual(
    { code: pushMain.code, tooling: pushMain.tooling, todos: pushMain.todos, runHeavy: pushMain.runHeavy },
    { code: true, tooling: true, todos: true, runHeavy: true },
  );

  const badPolicy = structuredClone(REPO_POLICY);
  badPolicy.ci.prTrigger = "magic";
  assert.throws(
    () => classifyChanges({ policy: badPolicy, changedFiles: [], eventName: "pull_request", isDraft: false }),
    /Unsupported ci\.prTrigger/,
  );
  assert.throws(() => parseClassifyArgs(["--policy"]), /requires a value/);
});

test("ci-cancel validates args, cancels only active head-SHA runs, and honors policy disable & dry-run", () => {
  assert.throws(() => parseCancelArgs([]), /Missing required flag/);
  assert.throws(() => parseCancelArgs(["--pr", "abc"]), /positive integer/);
  assert.throws(() => parseCancelArgs(["--pr", "7", "--policy"]), /requires a value/);

  const calls = [];
  const execGh = (args) => {
    calls.push(args);
    if (args[0] === "pr") {
      return JSON.stringify({ headRefName: "feat/j3", headRefOid: "sha-head" });
    }
    if (args[0] === "run" && args[1] === "list") {
      return JSON.stringify([
        { databaseId: 101, status: "in_progress", headSha: "sha-head", name: "CI" },
        { databaseId: 102, status: "completed", headSha: "sha-head", name: "CI" },
        { databaseId: 103, status: "queued", headSha: "sha-old", name: "CI" },
      ]);
    }
    return "";
  };

  const result = cancelActivePrRuns({ prNumber: 7, execGh });
  assert.equal(result.cancelled.length, 1);
  assert.equal(result.cancelled[0].id, 101);
  assert.deepEqual(calls[2], ["run", "cancel", "101"]);

  withTempDir((dir) => {
    const disabledPolicy = join(dir, "policy.json");
    const copy = structuredClone(REPO_POLICY);
    copy.ci.cancelOnReviewFindings = false;
    writeFileSync(disabledPolicy, JSON.stringify(copy), "utf8");

    assert.equal(
      cancelActivePrRuns({ prNumber: 7, policyPath: disabledPolicy, execGh: () => { throw new Error("unexpected"); } }).skippedByPolicy,
      true,
    );
    assert.throws(
      () => cancelActivePrRuns({ prNumber: 7, policyPath: join(dir, "missing.json"), explicitPolicy: true }),
      /Policy file not found/,
    );
  });

  const dryCalls = [];
  const dryResult = cancelActivePrRuns({
    prNumber: 7,
    dryRun: true,
    execGh: (args) => {
      dryCalls.push(args);
      return execGh(args);
    },
  });
  assert.equal(dryResult.cancelled.length, 1);
  assert.equal(dryCalls.some((args) => args[1] === "cancel"), false);
});

test("ci-step.sh collapses logs in concise mode, dumps failure tail, sanitizes titles, and supports verbose/debug", () => {
  withTempDir((dir) => {
    const summaryFile = join(dir, "summary.md");
    const passRun = spawnSync(
      "bash",
      [CI_STEP_SCRIPT, "unit suite\n::error::inject", "echo", "all checks ok"],
      {
        encoding: "utf8",
        env: cleanCiEnv({
          GITHUB_ACTIONS: "true",
          CI_LOG_VERBOSITY: "concise",
          GITHUB_STEP_SUMMARY: summaryFile,
        }),
      },
    );
    assert.equal(passRun.status, 0);
    assert.match(passRun.stdout, /::group::✓ unit suite ::error::inject \(\d+s\)/);
    assert.doesNotMatch(passRun.stdout, /\n::error::inject/);
    assert.match(passRun.stdout, /::endgroup::/);
    assert.match(readFileSync(summaryFile, "utf8"), /\| ✅ pass \| \d+s \| `concise` \|/);

    const failRun = spawnSync(
      "bash",
      [CI_STEP_SCRIPT, "lint check", "bash", "-c", "echo auth missing >&2; exit 3"],
      {
        encoding: "utf8",
        env: cleanCiEnv({
          GITHUB_ACTIONS: "true",
          CI_LOG_VERBOSITY: "concise",
          GITHUB_STEP_SUMMARY: summaryFile,
        }),
      },
    );
    assert.equal(failRun.status, 3);
    assert.match(failRun.stdout, /::group::✗ lint check/);
    assert.match(failRun.stdout, /::error title=lint check failed/);
    assert.match(failRun.stderr, /auth missing/);
  });

  const verboseRun = spawnSync("bash", [CI_STEP_SCRIPT, "vitest", "echo", "secret-arg-do-not-echo"], {
    encoding: "utf8",
    env: cleanCiEnv({ GITHUB_ACTIONS: "true", CI_LOG_VERBOSITY: "verbose" }),
  });
  assert.equal(verboseRun.status, 0);
  assert.doesNotMatch(verboseRun.stdout, /::group::/);
  assert.match(verboseRun.stdout, /▶ vitest \[verbose\] \(cmd: echo\)/);

  const debugPolicyRun = spawnSync("bash", [CI_STEP_SCRIPT, "vitest", "echo", "ok"], {
    encoding: "utf8",
    env: cleanCiEnv({ GITHUB_ACTIONS: "true", CI_LOG_VERBOSITY: "debug", RUNNER_DEBUG: "0" }),
  });
  assert.equal(debugPolicyRun.status, 0);
  assert.match(debugPolicyRun.stdout, /\[debug\] step=vitest verbosity=debug/);
});

test("ci-classify runs both todo and tooling tests when shared todo-plans.mjs or decisions-ledger.jsonl changes", () => {
  const sharedLib = classifyChanges({
    policy: REPO_POLICY,
    changedFiles: ["scripts/lib/todo-plans.mjs"],
    eventName: "pull_request",
    isDraft: false,
  });
  assert.equal(sharedLib.todos, true);
  assert.equal(sharedLib.tooling, true);

  const ledgerOnly = classifyChanges({
    policy: REPO_POLICY,
    changedFiles: ["decisions-ledger.jsonl"],
    eventName: "pull_request",
    isDraft: false,
  });
  assert.equal(ledgerOnly.code, true);
  assert.equal(ledgerOnly.tooling, true);
});
