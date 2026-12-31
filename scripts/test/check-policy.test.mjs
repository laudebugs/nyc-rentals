import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  validatePolicy,
  checkDependabotCooldown,
  checkWorkflowPolicyWiring,
  evaluateDecisionLedger,
  formatLedgerSummary,
  parseCliArgs,
} from "../check-policy.mjs";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const VALID_POLICY = JSON.parse(readFileSync(join(REPO_ROOT, "project-policy.json"), "utf8"));

function clonePolicy() {
  return structuredClone(VALID_POLICY);
}

test("repository project-policy.json passes validation", () => {
  assert.deepEqual(validatePolicy(clonePolicy()), []);
});

test("missing spend.maxRunUsd reports the exact missing field", () => {
  const policy = clonePolicy();
  delete policy.spend.maxRunUsd;
  const problems = validatePolicy(policy);
  assert.ok(problems.some((line) => line.includes("spend.maxRunUsd")));
});

test("unexpected extra properties fail validation to match schema", () => {
  const policy = clonePolicy();
  policy.spend.surpriseFlag = true;
  const problems = validatePolicy(policy);
  assert.ok(problems.some((line) => line.includes("spend.surpriseFlag")));
});

test("negative dependencies.minReleaseAgeDays fails validation", () => {
  const policy = clonePolicy();
  policy.dependencies.minReleaseAgeDays = -1;
  const problems = validatePolicy(policy);
  assert.ok(problems.some((line) => line.includes("dependencies.minReleaseAgeDays")));
});

test("4-minute suite cap conflicts with full E2E scope", () => {
  const policy = clonePolicy();
  policy.testing.maxSuiteMinutes = 4;
  policy.testing.e2eScope = "full";
  const problems = validatePolicy(policy);
  assert.ok(problems.some((line) => line.includes('e2eScope "full"')));
});

test("maxModuleLines smaller than maxFunctionLines fails validation", () => {
  const policy = clonePolicy();
  policy.modularity.maxFunctionLines = 120;
  policy.modularity.maxModuleLines = 80;
  const problems = validatePolicy(policy);
  assert.ok(problems.some((line) => line.includes("modularity.maxModuleLines")));
});

test("checkDependabotCooldown catches mismatch and missing cooldown on an active ecosystem", () => {
  const yaml = [
    "version: 2",
    "updates:",
    "  - package-ecosystem: github-actions",
    "    cooldown: { default-days: 14 }",
    "  - package-ecosystem: npm",
    "    schedule: { interval: weekly }",
  ].join("\n");
  const problems = checkDependabotCooldown(yaml, 7);
  assert.equal(problems.length, 2);
  assert.match(problems[0], /github-actions.*14.*7/);
  assert.match(problems[1], /npm.*missing cooldown/);
});

test("checkDependabotCooldown ignores commented ecosystem blocks", () => {
  const yaml = [
    "version: 2",
    "updates:",
    "  - package-ecosystem: github-actions",
    "    cooldown: { default-days: 7 }",
    "  # - package-ecosystem: npm",
    "  #   cooldown: { default-days: 30 }",
  ].join("\n");
  assert.deepEqual(checkDependabotCooldown(yaml, 7), []);
});

test("decision ledger marks pending entry triggered when target todo is done", () => {
  const jsonl = JSON.stringify({
    id: "DEC-001",
    decision: "Upstream verified gates",
    source: "ADR 0003",
    trigger: { type: "todo_done", todoId: "G4b" },
    action: "Open PR on laudebugs/scaffold",
    status: "pending",
  });
  const states = new Map([["G4b", "done"]]);
  const { problems, entries } = evaluateDecisionLedger(jsonl, states);
  assert.deepEqual(problems, []);
  assert.equal(entries[0].isTriggered, true);
  assert.match(formatLedgerSummary(entries), /\[TRIGGERED\] DEC-001/);
});

test("decision ledger reports non-object JSON lines cleanly without throwing", () => {
  const { problems } = evaluateDecisionLedger("null\n123\n[]\n", new Map());
  assert.equal(problems.length, 3);
  assert.match(problems[0], /must be a JSON object/);
});

test("decision ledger rejects unknown todoId and duplicate ids", () => {
  const row = {
    id: "DEC-099",
    decision: "Bad ref",
    trigger: { type: "todo_done", todoId: "Z99" },
    action: "Do something",
    status: "pending",
  };
  const jsonl = `${JSON.stringify(row)}\n${JSON.stringify(row)}\n`;
  const { problems } = evaluateDecisionLedger(jsonl, new Map([["G1", "ongoing"]]));
  assert.ok(problems.some((line) => line.includes('unknown todo "Z99"')));
  assert.ok(problems.some((line) => line.includes("duplicate id DEC-099")));
});

test("decision ledger validates real calendar dates for date_after triggers", () => {
  const badRow = JSON.stringify({
    id: "DEC-011",
    decision: "Impossible date",
    trigger: { type: "date_after", date: "2026-99-99" },
    action: "Audit",
    status: "pending",
  });
  const badResult = evaluateDecisionLedger(badRow, new Map(), "2026-12-23");
  assert.ok(badResult.problems.some((line) => line.includes("real YYYY-MM-DD")));

  const goodRow = JSON.stringify({
    id: "DEC-010",
    decision: "Review dependency licences",
    trigger: { type: "date_after", date: "2026-12-20" },
    action: "Run licence audit",
    status: "pending",
  });
  const goodResult = evaluateDecisionLedger(goodRow, new Map(), "2026-12-23");
  assert.deepEqual(goodResult.problems, []);
  assert.equal(goodResult.entries[0].isTriggered, true);
});

test("parseCliArgs rejects unknown flags instead of falling back silently", () => {
  assert.throws(() => parseCliArgs(["--unknown", "foo"]), /unknown flag/);
  assert.throws(() => parseCliArgs(["--file"]), /requires a path/);
});

test("decision ledger classifies UP NEXT vs LATER by transitive DAG distance and sorts closest-first", () => {
  const jsonl = [
    JSON.stringify({ id: "DEC-FAR", decision: "Far", trigger: { type: "todo_done", todoId: "J3" }, action: "Later action", status: "pending" }),
    JSON.stringify({ id: "DEC-NEXT", decision: "Next", trigger: { type: "todo_done", todoId: "J1" }, action: "Next action", status: "pending" }),
    JSON.stringify({ id: "DEC-NOW", decision: "Now", trigger: { type: "todo_done", todoId: "G1" }, action: "Now action", status: "pending" }),
  ].join("\n");
  const graph = new Map([
    ["G1", { state: "done", depends: [] }],
    ["J1", { state: "ready", depends: [] }],
    ["J2", { state: "ready", depends: ["J1"] }],
    ["J3", { state: "ready", depends: ["J2"] }],
  ]);
  const { problems, entries } = evaluateDecisionLedger(jsonl, graph);
  assert.deepEqual(problems, []);
  assert.deepEqual(entries.map((e) => [e.id, e.horizon, e.remainingTodos.length]), [
    ["DEC-NOW", "triggered", 0],
    ["DEC-NEXT", "up_next", 1],
    ["DEC-FAR", "later", 3],
  ]);
  const summary = formatLedgerSummary(entries);
  assert.match(summary, /## decision triggers ready \(1\)/);
  assert.match(summary, /## decisions coming up next \(1\)/);
  assert.match(summary, /\[UP NEXT · 1 todo away \(J1 ready\)\] DEC-NEXT/);
  assert.match(summary, /## later decision triggers \(1\)/);
});

test("decision ledger marks date_after within 7 days as up_next and handles todo cycles safely", () => {
  const jsonl = [
    JSON.stringify({ id: "DEC-SOON", decision: "Soon", trigger: { type: "date_after", date: "2026-12-26" }, action: "Check in 3 days", status: "pending" }),
    JSON.stringify({ id: "DEC-CYC", decision: "Cycle", trigger: { type: "todo_done", todoId: "A1" }, action: "Safe walk", status: "pending" }),
  ].join("\n");
  const graph = new Map([
    ["A1", { state: "ready", depends: ["A2"] }],
    ["A2", { state: "ready", depends: ["A1"] }],
  ]);
  const { problems, entries } = evaluateDecisionLedger(jsonl, graph, "2026-12-23");
  assert.deepEqual(problems, []);
  assert.equal(entries[0].id, "DEC-SOON");
  assert.equal(entries[0].horizon, "up_next");
  assert.equal(entries[0].daysUntil, 3);
  assert.equal(entries[1].id, "DEC-CYC");
  assert.equal(entries[1].remainingTodos.length, 2);
});

test("decision ledger handles ongoing targets, done deps, far dates vs manual, and done/superseded", () => {
  const jsonl = [
    JSON.stringify({ id: "DEC-MAN", decision: "Manual", trigger: { type: "manual" }, action: "Manual check", status: "pending" }),
    JSON.stringify({ id: "DEC-FAR-DATE", decision: "Far date", trigger: { type: "date_after", date: "2030-01-01" }, action: "Far audit", status: "pending" }),
    JSON.stringify({ id: "DEC-ONG", decision: "Ongoing target", trigger: { type: "todo_done", todoId: "J1" }, action: "After J1", status: "pending" }),
    JSON.stringify({ id: "DEC-DONE-DEP", decision: "Ready after done dep", trigger: { type: "todo_done", todoId: "G2" }, action: "After G2", status: "pending" }),
    JSON.stringify({ id: "DEC-CLOSED", decision: "Superseded", trigger: { type: "manual" }, action: "None", status: "superseded" }),
  ].join("\n");
  const graph = new Map([
    ["G1", { state: "done", depends: [] }],
    ["G2", { state: "ready", depends: ["G1"] }],
    ["J1", { state: "ongoing", depends: [] }],
  ]);
  const { problems, entries } = evaluateDecisionLedger(jsonl, graph, "2026-12-23");
  assert.deepEqual(problems, []);
  assert.deepEqual(entries.map((e) => [e.id, e.horizon]), [
    ["DEC-DONE-DEP", "up_next"],
    ["DEC-ONG", "up_next"],
    ["DEC-FAR-DATE", "later"],
    ["DEC-MAN", "later"],
    ["DEC-CLOSED", "done"],
  ]);
  assert.deepEqual(entries[0].remainingTodos, ["G2"]);
  const summary = formatLedgerSummary(entries);
  assert.match(summary, /DEC-MAN \[manual\]: Manual check/);
  assert.ok(!summary.includes("[manual · manual]"));
});

test("validatePolicy enforces ci.logVerbosity enum and safe worktrees.logPath", () => {
  const badVerbosity = clonePolicy();
  badVerbosity.ci.logVerbosity = "noisy";
  assert.ok(validatePolicy(badVerbosity).some((line) => line.includes("ci.logVerbosity")));

  const badLogPath = clonePolicy();
  badLogPath.worktrees.logPath = ".git/../../.zshrc";
  assert.ok(validatePolicy(badLogPath).some((line) => line.includes("worktrees.logPath")));

  const absLogPath = clonePolicy();
  absLogPath.worktrees.logPath = "/tmp/escape.jsonl";
  assert.ok(validatePolicy(absLogPath).some((line) => line.includes("worktrees.logPath")));
});

test("checkWorkflowPolicyWiring verifies active ci.yml wiring and ignores commented lines", () => {
  const realWorkflow = readFileSync(join(REPO_ROOT, ".github/workflows/ci.yml"), "utf8");
  assert.deepEqual(checkWorkflowPolicyWiring(realWorkflow), []);

  const commentedOnly = [
    "# scripts/ci-classify.mjs",
    "# run_heavy",
    "# log_verbosity",
    "jobs:",
    "  code:",
    "    runs-on: ubuntu-latest",
  ].join("\n");
  assert.equal(checkWorkflowPolicyWiring(commentedOnly).length, 3);
});
