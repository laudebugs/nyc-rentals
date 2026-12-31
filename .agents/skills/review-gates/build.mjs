#!/usr/bin/env node
// Generates a self-contained, offline Gate Studio HTML file from project-policy.json,
// decisions-ledger.jsonl, and docs/ rule files. Zero external dependencies.
//   node .agents/skills/review-gates/build.mjs --out /tmp/gate-studio.html
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ALLOWED_ENUMS,
  MIN_FULL_E2E_SUITE_MINUTES,
  describeTrigger,
  evaluateDecisionLedger,
  loadTodoGraph,
} from "../../../scripts/check-policy.mjs";
import { renderGateStudioDocument } from "./studio-template.mjs";

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const RULE_FOLDERS = ["docs/guidelines", "docs/standards", "docs/agents"];

export function safeJsonForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function collectDocsGates(repoRoot) {
  const gates = [];
  for (const folder of RULE_FOLDERS) {
    const absFolder = join(repoRoot, folder);
    if (!existsSync(absFolder)) {
      continue;
    }
    const files = readdirSync(absFolder)
      .filter((name) => name.endsWith(".md") && name !== "README.md" && name !== "TEMPLATE.md")
      .sort();
    for (const fileName of files) {
      const fullPath = join(absFolder, fileName);
      const text = readFileSync(fullPath, "utf8");
      const titleMatch = text.match(/^#\s+(.+)$/m);
      const firstBodyLine = text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0 && !line.startsWith("#") && !line.startsWith("|") && !line.startsWith("<!--"));
      gates.push({
        id: relative(repoRoot, fullPath),
        folder,
        title: titleMatch ? titleMatch[1].trim() : fileName,
        summary: firstBodyLine ?? "Project rule document.",
      });
    }
  }
  return gates;
}

export function buildGateStudio({ repoRoot = REPO_ROOT, outPath }) {
  if (!outPath || !outPath.endsWith(".html")) {
    throw new Error("--out must name a .html file");
  }
  const resolvedRoot = resolve(repoRoot);
  const policyPath = join(resolvedRoot, "project-policy.json");
  if (!existsSync(policyPath)) {
    throw new Error(`missing ${policyPath}`);
  }
  const policy = JSON.parse(readFileSync(policyPath, "utf8"));
  const ledgerPath = join(resolvedRoot, "decisions-ledger.jsonl");
  const todoGraph = loadTodoGraph(join(resolvedRoot, "docs/todos"));

  let ledgerEntries = [];
  if (existsSync(ledgerPath)) {
    const ledgerResult = evaluateDecisionLedger(readFileSync(ledgerPath, "utf8"), todoGraph);
    if (ledgerResult.problems.length > 0) {
      throw new Error(`invalid decisions-ledger.jsonl: ${ledgerResult.problems[0]}`);
    }
    ledgerEntries = ledgerResult.entries.map((entry) => ({
      ...entry,
      triggerLabel: describeTrigger(entry.trigger),
    }));
  }

  const repoName = basename(resolvedRoot);
  const docGates = collectDocsGates(resolvedRoot);
  const payload = safeJsonForScript({
    policy,
    ledgerEntries,
    docGates,
    repoName,
    enums: ALLOWED_ENUMS,
    minFullE2eMinutes: MIN_FULL_E2E_SUITE_MINUTES,
  });
  const html = renderGateStudioDocument(repoName.replace(/[<>&"]/g, ""), payload);
  const resolvedOut = resolve(outPath);
  mkdirSync(dirname(resolvedOut), { recursive: true });
  writeFileSync(resolvedOut, html, "utf8");
  return resolvedOut;
}

function parseBuildArgs(argv) {
  let outPath = null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--out") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("-")) {
        throw new Error("--out requires a .html path");
      }
      outPath = value;
      i += 1;
    } else {
      throw new Error(`unknown flag: ${argv[i]}`);
    }
  }
  return { outPath };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const { outPath } = parseBuildArgs(process.argv.slice(2));
    const written = buildGateStudio({ outPath });
    console.log(`gate-studio: wrote ${written}`);
  } catch (error) {
    console.error(`gate-studio: ${error.message}`);
    process.exit(2);
  }
}
