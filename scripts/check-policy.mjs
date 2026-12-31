#!/usr/bin/env node
// Plain-Node Gap Detector for project-policy.json, Dependabot cooldown sync,
// and Triggerable Decision Ledger (decisions-ledger.jsonl). Zero dependencies.
//   node scripts/check-policy.mjs
//   node scripts/check-policy.mjs --file <policy.json> --dependabot <yml> --ledger <jsonl> --todos <dir>
//   node scripts/check-policy.mjs --print-ledger
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { STATES as TODO_STATES } from "./lib/todo-plans.mjs";
import { isSafeLockLogRelativePath } from "./lib/worktree-locks.mjs";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
export const MIN_FULL_E2E_SUITE_MINUTES = 4;
const UP_NEXT_DATE_WINDOW_DAYS = 7;
const MS_PER_DAY = 86_400_000;

const HORIZON_RANK = { triggered: 0, up_next: 1, later: 2, done: 3 };

export const ALLOWED_ENUMS = {
  deployMode: ["ci-only", "local-preview-allowed"],
  writeLockPolicy: ["owner-decides", "owning-session-decides", "deny-cross-write"],
  modularityAppetite: ["strict-bundles", "balanced", "fast-prototype"],
  e2eScope: ["none", "critical-paths", "full"],
  prTrigger: ["ready-only", "every-push", "label-only"],
  logVerbosity: ["concise", "verbose", "debug"],
  ledgerStatus: ["pending", "done", "superseded"],
  triggerType: ["todo_done", "date_after", "manual"],
};

const ROOT_KEYS = new Set([
  "schemaVersion",
  "spend",
  "deploy",
  "worktrees",
  "modularity",
  "dependencies",
  "testing",
  "ci",
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isNonNegativeNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isIntegerAtLeast(value, minValue) {
  return Number.isInteger(value) && value >= minValue;
}

export function describeTrigger(trigger) {
  if (!trigger || typeof trigger !== "object") {
    return "manual";
  }
  if (trigger.type === "todo_done") {
    return `when ${trigger.todoId} is done`;
  }
  if (trigger.type === "date_after") {
    return `on/after ${trigger.date}`;
  }
  return "manual";
}

function isNonEmptyStringArray(value) {
  return Array.isArray(value) && value.length > 0 && value.every(isNonEmptyString);
}

function isValidIsoDate(value) {
  if (!isNonEmptyString(value) || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function checkAllowedKeys(obj, allowedKeys, prefix, problems) {
  for (const key of Object.keys(obj)) {
    if (!allowedKeys.has(key)) {
      const path = prefix ? `${prefix}.${key}` : key;
      problems.push(`${path}: unexpected property`);
    }
  }
}

function requireSection(policy, key, allowedKeys, problems) {
  const section = policy[key];
  if (!isPlainObject(section)) {
    problems.push(`missing required section: ${key}`);
    return null;
  }
  checkAllowedKeys(section, allowedKeys, key, problems);
  return section;
}

function validateEnum(value, allowed, fieldPath, problems) {
  if (!allowed.includes(value)) {
    problems.push(`${fieldPath}: expected one of [${allowed.join(", ")}], got ${JSON.stringify(value)}`);
  }
}

function validateSpend(policy, problems) {
  const spend = requireSection(
    policy,
    "spend",
    new Set(["maxPilotUsd", "maxRunUsd", "requireApprovalAboveUsd", "tradeoff"]),
    problems,
  );
  if (!spend) return;
  if (!isNonNegativeNumber(spend.maxPilotUsd)) problems.push("spend.maxPilotUsd: must be a number >= 0");
  if (!isNonNegativeNumber(spend.maxRunUsd)) problems.push("spend.maxRunUsd: must be a number >= 0");
  if (!isNonNegativeNumber(spend.requireApprovalAboveUsd)) {
    problems.push("spend.requireApprovalAboveUsd: must be a number >= 0");
  }
  if (!isNonEmptyString(spend.tradeoff)) problems.push("spend.tradeoff: must explain the spend limit tradeoff");
}

function validateDeploy(policy, problems) {
  const deploy = requireSection(
    policy,
    "deploy",
    new Set(["mode", "defaultRunner", "tradeoff"]),
    problems,
  );
  if (!deploy) return;
  validateEnum(deploy.mode, ALLOWED_ENUMS.deployMode, "deploy.mode", problems);
  if (!isNonEmptyString(deploy.defaultRunner)) problems.push("deploy.defaultRunner: must be a non-empty string");
  if (!isNonEmptyString(deploy.tradeoff)) problems.push("deploy.tradeoff: must explain the deploy mode tradeoff");
}

function validateWorktrees(policy, problems) {
  const worktrees = requireSection(
    policy,
    "worktrees",
    new Set(["writeLockPolicy", "logPath", "tradeoff"]),
    problems,
  );
  if (!worktrees) return;
  validateEnum(worktrees.writeLockPolicy, ALLOWED_ENUMS.writeLockPolicy, "worktrees.writeLockPolicy", problems);
  if (!isSafeLockLogRelativePath(worktrees.logPath)) {
    problems.push("worktrees.logPath: must be a safe relative path inside the git common directory");
  }
  if (!isNonEmptyString(worktrees.tradeoff)) {
    problems.push("worktrees.tradeoff: must explain the worktree lock tradeoff");
  }
}

function validateModularity(policy, problems) {
  const modularity = requireSection(
    policy,
    "modularity",
    new Set(["appetite", "maxFunctionLines", "maxModuleLines", "tradeoff"]),
    problems,
  );
  if (!modularity) return;
  validateEnum(modularity.appetite, ALLOWED_ENUMS.modularityAppetite, "modularity.appetite", problems);
  if (!isIntegerAtLeast(modularity.maxFunctionLines, 10)) {
    problems.push("modularity.maxFunctionLines: must be an integer >= 10");
  }
  if (!isIntegerAtLeast(modularity.maxModuleLines, 50)) {
    problems.push("modularity.maxModuleLines: must be an integer >= 50");
  }
  if (
    isIntegerAtLeast(modularity.maxFunctionLines, 10) &&
    isIntegerAtLeast(modularity.maxModuleLines, 50) &&
    modularity.maxModuleLines < modularity.maxFunctionLines
  ) {
    problems.push("modularity.maxModuleLines: must be >= modularity.maxFunctionLines");
  }
  if (!isNonEmptyString(modularity.tradeoff)) {
    problems.push("modularity.tradeoff: must explain the reversibility/modularity tradeoff");
  }
}

function validateDependencies(policy, problems) {
  const dependencies = requireSection(
    policy,
    "dependencies",
    new Set(["minReleaseAgeDays", "pinExact", "allowedLicences", "tradeoff"]),
    problems,
  );
  if (!dependencies) return;
  if (!isIntegerAtLeast(dependencies.minReleaseAgeDays, 0)) {
    problems.push("dependencies.minReleaseAgeDays: must be an integer >= 0");
  }
  if (typeof dependencies.pinExact !== "boolean") problems.push("dependencies.pinExact: must be a boolean");
  if (!isNonEmptyStringArray(dependencies.allowedLicences)) {
    problems.push("dependencies.allowedLicences: must be a non-empty array of licence strings");
  }
  if (!isNonEmptyString(dependencies.tradeoff)) {
    problems.push("dependencies.tradeoff: must explain the dependency freshness vs. risk tradeoff");
  }
}

function validateTesting(policy, problems) {
  const testing = requireSection(
    policy,
    "testing",
    new Set(["maxSuiteMinutes", "e2eScope", "requireA11y", "maxNewBrowserTestsPerPr", "tradeoff"]),
    problems,
  );
  if (!testing) return;
  if (typeof testing.maxSuiteMinutes !== "number" || !Number.isFinite(testing.maxSuiteMinutes) || testing.maxSuiteMinutes <= 0) {
    problems.push("testing.maxSuiteMinutes: must be a number > 0");
  }
  validateEnum(testing.e2eScope, ALLOWED_ENUMS.e2eScope, "testing.e2eScope", problems);
  if (typeof testing.requireA11y !== "boolean") problems.push("testing.requireA11y: must be a boolean");
  if (!isIntegerAtLeast(testing.maxNewBrowserTestsPerPr, 0)) {
    problems.push("testing.maxNewBrowserTestsPerPr: must be an integer >= 0");
  }
  if (!isNonEmptyString(testing.tradeoff)) problems.push("testing.tradeoff: must explain the test budget tradeoff");
  const isValidDuration =
    typeof testing.maxSuiteMinutes === "number" &&
    Number.isFinite(testing.maxSuiteMinutes) &&
    testing.maxSuiteMinutes > 0;
  if (isValidDuration && testing.maxSuiteMinutes <= MIN_FULL_E2E_SUITE_MINUTES && testing.e2eScope === "full") {
    problems.push(
      `testing: maxSuiteMinutes <= ${MIN_FULL_E2E_SUITE_MINUTES} conflicts with e2eScope "full"; raise maxSuiteMinutes or narrow e2eScope to "critical-paths"/"none"`,
    );
  }
}

function validateCi(policy, problems) {
  const ci = requireSection(
    policy,
    "ci",
    new Set(["prTrigger", "cancelOnReviewFindings", "logVerbosity", "paths", "tradeoff"]),
    problems,
  );
  if (!ci) return;
  validateEnum(ci.prTrigger, ALLOWED_ENUMS.prTrigger, "ci.prTrigger", problems);
  if (typeof ci.cancelOnReviewFindings !== "boolean") {
    problems.push("ci.cancelOnReviewFindings: must be a boolean");
  }
  validateEnum(ci.logVerbosity, ALLOWED_ENUMS.logVerbosity, "ci.logVerbosity", problems);
  if (!isPlainObject(ci.paths)) {
    problems.push("missing required section: ci.paths");
  } else {
    checkAllowedKeys(ci.paths, new Set(["docs", "code", "tooling"]), "ci.paths", problems);
    for (const bucket of ["docs", "code", "tooling"]) {
      if (!isNonEmptyStringArray(ci.paths[bucket])) {
        problems.push(`ci.paths.${bucket}: must be a non-empty array of glob patterns`);
      }
    }
  }
  if (!isNonEmptyString(ci.tradeoff)) problems.push("ci.tradeoff: must explain the CI trigger tradeoff");
}

export function validatePolicy(policy) {
  if (!isPlainObject(policy)) {
    return ["policy root must be a JSON object"];
  }
  const problems = [];
  checkAllowedKeys(policy, ROOT_KEYS, "", problems);
  if (policy.schemaVersion !== "1.0.0") {
    problems.push(`schemaVersion: expected "1.0.0", got ${JSON.stringify(policy.schemaVersion)}`);
  }
  validateSpend(policy, problems);
  validateDeploy(policy, problems);
  validateWorktrees(policy, problems);
  validateModularity(policy, problems);
  validateDependencies(policy, problems);
  validateTesting(policy, problems);
  validateCi(policy, problems);
  return problems;
}

export function checkWorkflowPolicyWiring(ciYaml) {
  const activeText = ciYaml
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, ""))
    .join("\n");
  const problems = [];
  if (!activeText.includes("scripts/ci-classify.mjs")) {
    problems.push(".github/workflows/ci.yml must invoke scripts/ci-classify.mjs to honor project-policy.json ci.paths and ci.prTrigger");
  }
  if (!activeText.includes("run_heavy")) {
    problems.push(".github/workflows/ci.yml must gate heavy jobs on needs.changes.outputs.run_heavy");
  }
  if (!activeText.includes("log_verbosity")) {
    problems.push(".github/workflows/ci.yml must wire log_verbosity from project-policy.json");
  }
  return problems;
}

export function checkDependabotCooldown(dependabotYaml, expectedDays) {
  const problems = [];
  const activeLines = dependabotYaml.split(/\r?\n/).map((line) => line.replace(/#.*$/, ""));
  const ecosystems = [];
  let current = null;

  for (const line of activeLines) {
    const ecoMatch = line.match(/^\s*-\s*package-ecosystem:\s*["']?([^"'\s]+)["']?/);
    if (ecoMatch) {
      current = { name: ecoMatch[1], days: null };
      ecosystems.push(current);
      continue;
    }
    if (current) {
      const daysMatch = line.match(/default-days:\s*(\d+)/);
      if (daysMatch) {
        current.days = Number(daysMatch[1]);
      }
    }
  }

  if (ecosystems.length === 0) {
    problems.push(".github/dependabot.yml: missing active package-ecosystem entries");
    return problems;
  }
  for (const eco of ecosystems) {
    if (eco.days === null) {
      problems.push(`.github/dependabot.yml: ecosystem "${eco.name}" is missing cooldown default-days`);
    } else if (eco.days !== expectedDays) {
      problems.push(
        `.github/dependabot.yml: ecosystem "${eco.name}" cooldown default-days (${eco.days}) does not match project-policy.json dependencies.minReleaseAgeDays (${expectedDays})`,
      );
    }
  }
  return problems;
}

const TODO_ID_PATTERN = /^[A-Z]\d+[a-z]?$/;
// Matches todo filenames such as G4b-slug.md or J1-workspace.md.
const TODO_FILE_PATTERN = /^([A-Z]\d+[a-z]?)-.+\.md$/;

// Parses a todo field row such as "| Depends on | `G1`, `J1` |" into todo IDs.
function parseDependsList(markdown) {
  const match = markdown.match(/^\|\s*Depends on\s*\|\s*(.+?)\s*\|\s*$/mi);
  if (!match) {
    return [];
  }
  const raw = match[1].replace(/`/g, "").trim();
  return raw.split(/[,\s]+/).filter((token) => TODO_ID_PATTERN.test(token));
}

export function loadTodoGraph(todosRoot) {
  const graph = new Map();
  for (const state of TODO_STATES) {
    const dir = join(todosRoot, state);
    if (!existsSync(dir)) {
      continue;
    }
    for (const fileName of readdirSync(dir)) {
      const match = fileName.match(TODO_FILE_PATTERN);
      if (!match) {
        continue;
      }
      const markdown = readFileSync(join(dir, fileName), "utf8");
      graph.set(match[1], { state, depends: parseDependsList(markdown) });
    }
  }
  return graph;
}

function normalizeTodoGraph(todoSource) {
  const graph = new Map();
  for (const [id, value] of todoSource) {
    if (typeof value === "string") {
      graph.set(id, { state: value, depends: [] });
    } else {
      graph.set(id, { state: value.state, depends: value.depends ?? [] });
    }
  }
  return graph;
}

function collectRemainingTodos(targetId, todoGraph) {
  const visited = new Set();
  const ordered = [];
  function visit(id) {
    if (visited.has(id)) {
      return;
    }
    visited.add(id);
    const node = todoGraph.get(id);
    if (!node || node.state === "done") {
      return;
    }
    for (const depId of node.depends) {
      visit(depId);
    }
    ordered.push(id);
  }
  visit(targetId);
  return ordered;
}

function daysBetweenIso(fromIso, toIso) {
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`);
  const toMs = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

function computeProximity(record, todoGraph, todayIso) {
  if (record.status !== "pending") {
    return { isTriggered: false, horizon: "done", remainingTodos: [], daysUntil: null, distanceScore: Infinity, proximityLabel: record.status };
  }
  const { trigger } = record;
  if (trigger.type === "todo_done" && todoGraph.has(trigger.todoId)) {
    const remainingTodos = collectRemainingTodos(trigger.todoId, todoGraph);
    if (remainingTodos.length === 0) {
      return { isTriggered: true, horizon: "triggered", remainingTodos: [], daysUntil: null, distanceScore: 0, proximityLabel: "triggered now" };
    }
    const targetState = todoGraph.get(trigger.todoId).state;
    if (remainingTodos.length === 1) {
      return {
        isTriggered: false,
        horizon: "up_next",
        remainingTodos,
        daysUntil: null,
        distanceScore: 1,
        proximityLabel: `1 todo away (${trigger.todoId} ${targetState})`,
      };
    }
    return {
      isTriggered: false,
      horizon: "later",
      remainingTodos,
      daysUntil: null,
      distanceScore: remainingTodos.length,
      proximityLabel: `${remainingTodos.length} todos away`,
    };
  }
  if (trigger.type === "date_after" && isValidIsoDate(trigger.date)) {
    const daysUntil = daysBetweenIso(todayIso, trigger.date);
    if (daysUntil <= 0) {
      return { isTriggered: true, horizon: "triggered", remainingTodos: [], daysUntil, distanceScore: 0, proximityLabel: "triggered now" };
    }
    const isUpNext = daysUntil <= UP_NEXT_DATE_WINDOW_DAYS;
    const unit = daysUntil === 1 ? "day" : "days";
    return {
      isTriggered: false,
      horizon: isUpNext ? "up_next" : "later",
      remainingTodos: [],
      daysUntil,
      distanceScore: daysUntil,
      proximityLabel: `in ${daysUntil} ${unit}`,
    };
  }
  if (trigger.type === "manual") {
    return { isTriggered: false, horizon: "later", remainingTodos: [], daysUntil: null, distanceScore: Infinity, proximityLabel: "manual" };
  }
  return { isTriggered: false, horizon: "later", remainingTodos: [], daysUntil: null, distanceScore: Infinity, proximityLabel: "invalid" };
}

export function evaluateDecisionLedger(jsonlText, todoSource, todayIso = new Date().toISOString().slice(0, 10)) {
  if (!isValidIsoDate(todayIso)) {
    throw new Error(`invalid todayIso "${todayIso}": expected real YYYY-MM-DD`);
  }
  const todoGraph = normalizeTodoGraph(todoSource);
  const problems = [];
  const entries = [];
  const seenIds = new Set();
  const lines = jsonlText.split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (!trimmed) continue;

    let record;
    try {
      record = JSON.parse(trimmed);
    } catch (error) {
      problems.push(`decisions-ledger.jsonl:${index + 1}: invalid JSON (${error.message})`);
      continue;
    }
    if (!isPlainObject(record)) {
      problems.push(`decisions-ledger.jsonl:${index + 1}: entry must be a JSON object`);
      continue;
    }
    if (!isNonEmptyString(record.id)) {
      problems.push(`decisions-ledger.jsonl:${index + 1}: missing id`);
      continue;
    }
    if (seenIds.has(record.id)) {
      problems.push(`decisions-ledger.jsonl:${index + 1}: duplicate id ${record.id}`);
      continue;
    }
    seenIds.add(record.id);

    if (!isNonEmptyString(record.decision)) problems.push(`${record.id}: missing decision text`);
    if (!isNonEmptyString(record.action)) problems.push(`${record.id}: missing action`);
    validateEnum(record.status, ALLOWED_ENUMS.ledgerStatus, `${record.id}.status`, problems);

    const trigger = record.trigger;
    if (!isPlainObject(trigger)) {
      problems.push(`${record.id}: missing trigger object`);
      continue;
    }
    validateEnum(trigger.type, ALLOWED_ENUMS.triggerType, `${record.id}.trigger.type`, problems);

    if (trigger.type === "todo_done") {
      if (!isNonEmptyString(trigger.todoId)) {
        problems.push(`${record.id}.trigger.todoId: required for todo_done trigger`);
      } else if (!todoGraph.has(trigger.todoId)) {
        problems.push(`${record.id}.trigger.todoId: unknown todo "${trigger.todoId}"`);
      }
    } else if (trigger.type === "date_after" && !isValidIsoDate(trigger.date)) {
      problems.push(`${record.id}.trigger.date: must be a real YYYY-MM-DD calendar date`);
    }

    const proximity = computeProximity(record, todoGraph, todayIso);
    entries.push({ ...record, ...proximity });
  }

  entries.sort((left, right) => {
    const rankDiff = HORIZON_RANK[left.horizon] - HORIZON_RANK[right.horizon];
    if (rankDiff !== 0) {
      return rankDiff;
    }
    if (left.distanceScore !== right.distanceScore) {
      return left.distanceScore - right.distanceScore;
    }
    return left.id.localeCompare(right.id);
  });

  return { problems, entries };
}

export function formatLedgerSummary(entries) {
  const triggered = entries.filter((entry) => entry.horizon === "triggered");
  const upNext = entries.filter((entry) => entry.horizon === "up_next");
  const later = entries.filter((entry) => entry.horizon === "later");
  const lines = [];

  if (triggered.length > 0) {
    lines.push(`\n## decision triggers ready (${triggered.length})`);
    for (const entry of triggered) {
      lines.push(`- [TRIGGERED] ${entry.id}: ${entry.action}  (${entry.decision})`);
    }
  }
  if (upNext.length > 0) {
    lines.push(`\n## decisions coming up next (${upNext.length})`);
    for (const entry of upNext) {
      lines.push(`- [UP NEXT · ${entry.proximityLabel}] ${entry.id}: ${entry.action}`);
    }
  }
  if (later.length > 0) {
    lines.push(`\n## later decision triggers (${later.length})`);
    for (const entry of later) {
      const triggerText = describeTrigger(entry.trigger);
      const tag = entry.proximityLabel === triggerText
        ? triggerText
        : `${entry.proximityLabel} · ${triggerText}`;
      lines.push(`- ${entry.id} [${tag}]: ${entry.action}`);
    }
  }
  return lines.join("\n");
}

export function parseCliArgs(argv) {
  const options = {
    file: null,
    dependabot: null,
    ledger: null,
    todos: null,
    printLedger: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--print-ledger") {
      options.printLedger = true;
      continue;
    }
    const flagMap = {
      "--file": "file",
      "--dependabot": "dependabot",
      "--ledger": "ledger",
      "--todos": "todos",
    };
    const key = flagMap[arg];
    if (!key) {
      throw new Error(`unknown flag: ${arg}`);
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("-")) {
      throw new Error(`${arg} requires a path value`);
    }
    options[key] = value;
    i += 1;
  }
  return options;
}

function runCli(argv) {
  const opts = parseCliArgs(argv);
  const policyPath = resolve(opts.file ?? join(REPO_ROOT, "project-policy.json"));
  const dependabotPath = resolve(opts.dependabot ?? join(REPO_ROOT, ".github/dependabot.yml"));
  const ledgerPath = resolve(opts.ledger ?? join(REPO_ROOT, "decisions-ledger.jsonl"));
  const todosRoot = resolve(opts.todos ?? join(REPO_ROOT, "docs/todos"));

  const problems = [];
  let policy = null;
  if (!existsSync(policyPath)) {
    problems.push(`missing policy file: ${policyPath}`);
  } else {
    try {
      policy = JSON.parse(readFileSync(policyPath, "utf8"));
      problems.push(...validatePolicy(policy));
    } catch (error) {
      problems.push(`${policyPath}: invalid JSON (${error.message})`);
    }
  }

  if (opts.dependabot && !existsSync(dependabotPath)) {
    problems.push(`missing dependabot file: ${dependabotPath}`);
  } else if (policy && Number.isInteger(policy?.dependencies?.minReleaseAgeDays) && existsSync(dependabotPath)) {
    problems.push(
      ...checkDependabotCooldown(readFileSync(dependabotPath, "utf8"), policy.dependencies.minReleaseAgeDays),
    );
  }

  const ciWorkflowPath = resolve(join(REPO_ROOT, ".github/workflows/ci.yml"));
  if (!opts.file && existsSync(ciWorkflowPath)) {
    problems.push(...checkWorkflowPolicyWiring(readFileSync(ciWorkflowPath, "utf8")));
  }

  let ledgerEntries = [];
  if (opts.ledger && !existsSync(ledgerPath)) {
    problems.push(`missing ledger file: ${ledgerPath}`);
  } else if (existsSync(ledgerPath)) {
    const todoGraph = loadTodoGraph(todosRoot);
    const ledgerResult = evaluateDecisionLedger(readFileSync(ledgerPath, "utf8"), todoGraph);
    problems.push(...ledgerResult.problems);
    ledgerEntries = ledgerResult.entries;
  }

  if (problems.length > 0) {
    for (const problem of problems) {
      console.error(`policy: ${problem}`);
    }
    process.exit(1);
  }

  if (opts.printLedger) {
    const summary = formatLedgerSummary(ledgerEntries);
    if (summary) console.log(summary);
    return;
  }

  const triggeredCount = ledgerEntries.filter((entry) => entry.horizon === "triggered").length;
  const upNextCount = ledgerEntries.filter((entry) => entry.horizon === "up_next").length;
  console.log(
    `policy: ok (${ledgerEntries.length} ledger decisions, ${triggeredCount} triggered, ${upNextCount} up next)`,
  );
}

const isMainModule = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainModule) {
  try {
    runCli(process.argv.slice(2));
  } catch (error) {
    console.error(`policy: ${error.message}`);
    process.exit(2);
  }
}
