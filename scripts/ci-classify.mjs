#!/usr/bin/env node
// Policy-driven CI change classifier reading ci.prTrigger, ci.logVerbosity, and ci.paths from project-policy.json.
// Zero dependencies. Emits GitHub Actions outputs (code, tooling, todos, run_heavy, log_verbosity).
//   node scripts/ci-classify.mjs --event pull_request --draft false --files "packages/core/src/a.ts"
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFlagValue } from "./lib/worktree-locks.mjs";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
// Keep TODO_TOOLING_RE in sync with TODO_TESTS in Makefile.
const TODO_TOOLING_RE =
  /^(scripts\/(check-todos\.mjs|lib\/todo-plans\.mjs|test\/todo-plans\.test\.mjs)|\.agents\/skills\/create-kanban\/)/;
const SELECTION_RE = /^(Makefile|\.github\/workflows\/ci\.yml|scripts\/lib\/todo-plans\.mjs)$/;
const ALLOWED_VERBOSITY = new Set(["concise", "verbose", "debug"]);
const ALLOWED_PR_TRIGGERS = new Set(["ready-only", "every-push", "label-only"]);
const VALID_SHA_RE = /^[0-9a-f]{4,40}$/i;

export function globToRegExp(pattern) {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*\/|\*\*|\*|\?/g, (token) => {
      if (token === "**/") {
        return "(?:.*/)?";
      }
      if (token === "**") {
        return ".*";
      }
      if (token === "*") {
        return "[^/]*";
      }
      return "[^/]";
    });
  return new RegExp(`^${escaped}$`);
}

export function matchesAnyGlob(filePath, globs) {
  return globs.some((pattern) => globToRegExp(pattern).test(filePath));
}

export function classifyChanges({ policy, changedFiles, eventName, isDraft, labels = [] }) {
  const prTrigger = policy?.ci?.prTrigger;
  if (!ALLOWED_PR_TRIGGERS.has(prTrigger)) {
    throw new Error(`Unsupported ci.prTrigger: ${String(prTrigger)}`);
  }

  const isPullRequest = eventName === "pull_request" || eventName === "pull_request_target";
  if (!isPullRequest) {
    return {
      code: true,
      tooling: true,
      todos: true,
      runHeavy: true,
      reason: `event=${eventName || "push"} runs all gates`,
    };
  }

  const docsGlobs = policy.ci.paths.docs;
  const codeGlobs = policy.ci.paths.code;
  const toolingGlobs = policy.ci.paths.tooling;

  const normalizedFiles = changedFiles.filter(Boolean);
  // Explicit code/tooling globs take precedence over docs globs; .claude/ symlinks are non-code.
  const touchesCode = normalizedFiles.some(
    (file) =>
      matchesAnyGlob(file, codeGlobs) ||
      matchesAnyGlob(file, toolingGlobs) ||
      (!matchesAnyGlob(file, docsGlobs) && !file.startsWith(".claude/")),
  );
  const touchesSelection = normalizedFiles.some((file) => SELECTION_RE.test(file));
  const touchesTodos =
    touchesSelection || normalizedFiles.some((file) => TODO_TOOLING_RE.test(file));
  const touchesTooling =
    touchesSelection ||
    normalizedFiles.some((file) => !TODO_TOOLING_RE.test(file) && matchesAnyGlob(file, toolingGlobs));

  let runHeavy = false;
  if (prTrigger === "every-push") {
    runHeavy = true;
  } else if (prTrigger === "ready-only") {
    runHeavy = !isDraft;
  } else if (prTrigger === "label-only") {
    runHeavy = labels.includes("run-ci");
  }

  return {
    code: touchesCode,
    tooling: touchesTooling,
    todos: touchesTodos,
    runHeavy,
    reason: `prTrigger=${prTrigger} draft=${isDraft} files=${normalizedFiles.length}`,
  };
}

export function parseClassifyArgs(argv) {
  const opts = {
    policyPath: resolve(REPO_ROOT, "project-policy.json"),
    eventName: process.env.GITHUB_EVENT_NAME || "push",
    baseSha: process.env.BASE || "",
    isDraft: process.env.PR_DRAFT === "true",
    labels: (process.env.PR_LABELS || "").split(",").filter(Boolean),
    files: null,
    githubOutput: process.env.GITHUB_OUTPUT || "",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--policy") {
      opts.policyPath = resolve(readFlagValue(argv, i, arg));
      i += 1;
    } else if (arg === "--event") {
      opts.eventName = readFlagValue(argv, i, arg);
      i += 1;
    } else if (arg === "--base") {
      opts.baseSha = readFlagValue(argv, i, arg);
      i += 1;
    } else if (arg === "--draft") {
      opts.isDraft = readFlagValue(argv, i, arg) === "true";
      i += 1;
    } else if (arg === "--labels") {
      opts.labels = readFlagValue(argv, i, arg).split(",").filter(Boolean);
      i += 1;
    } else if (arg === "--files") {
      const raw = readFlagValue(argv, i, arg);
      opts.files = raw ? raw.split(/\r?\n|,/).filter(Boolean) : [];
      i += 1;
    } else {
      throw new Error(`Unknown flag: ${arg}`);
    }
  }
  return opts;
}

function main() {
  const opts = parseClassifyArgs(process.argv.slice(2));
  const policy = JSON.parse(readFileSync(opts.policyPath, "utf8"));
  const logVerbosity = policy?.ci?.logVerbosity;
  if (!ALLOWED_VERBOSITY.has(logVerbosity)) {
    throw new Error(`Invalid ci.logVerbosity in ${opts.policyPath}: ${String(logVerbosity)}`);
  }

  const isPullRequest = opts.eventName === "pull_request" || opts.eventName === "pull_request_target";
  let changedFiles = opts.files;
  let result;

  if (changedFiles === null) {
    if (isPullRequest && !opts.baseSha) {
      // Fail closed when PR base SHA is unavailable so required checks are never silently skipped.
      result = {
        code: true,
        tooling: true,
        todos: true,
        runHeavy: true,
        reason: "missing PR base SHA; failing closed to run all suites",
      };
      changedFiles = [];
    } else if (opts.baseSha) {
      if (!VALID_SHA_RE.test(opts.baseSha)) {
        throw new Error(`Invalid git base SHA: ${opts.baseSha}`);
      }
      const out = execFileSync("git", ["diff", "--name-only", `${opts.baseSha}...HEAD`, "--"], {
        encoding: "utf8",
      });
      changedFiles = out.split(/\r?\n/).filter(Boolean);
    } else {
      changedFiles = [];
    }
  }

  if (!result) {
    result = classifyChanges({
      policy,
      changedFiles,
      eventName: opts.eventName,
      isDraft: opts.isDraft,
      labels: opts.labels,
    });
  }

  const lines = [
    `code=${result.code}`,
    `tooling=${result.tooling}`,
    `todos=${result.todos}`,
    `run_heavy=${result.runHeavy}`,
    `log_verbosity=${logVerbosity}`,
  ];
  if (opts.githubOutput) {
    appendFileSync(opts.githubOutput, `${lines.join("\n")}\n`, "utf8");
  }
  console.log(`ci-classify: ${lines.join(" ")} (${result.reason})`);

  const effectiveVerbosity =
    process.env.RUNNER_DEBUG === "1"
      ? "debug"
      : process.env.CI_LOG_VERBOSITY || logVerbosity;
  if ((effectiveVerbosity === "verbose" || effectiveVerbosity === "debug") && changedFiles.length > 0) {
    console.log("changed files:");
    for (const file of changedFiles) {
      console.log(`  - ${file}`);
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`ci-classify: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
