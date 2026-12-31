#!/usr/bin/env node
// Every docs/ folder has a README.md. Folders either:
//   1. Link every markdown file & subfolder manually in README.md (classic mode), OR
//   2. Mark README.md with <!-- derived-index --> so every markdown file declares YAML `summary:` frontmatter
//      (parallel branches never edit the shared index table -> zero merge conflicts).
// Usage:
//   node scripts/check-doc-indexes.mjs
//   node scripts/check-doc-indexes.mjs --generate [folder]
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKIP = [
  /^docs\/todos\/(ready|ongoing|done)$/,
  /^docs\/research\/[^/]+\/(notes|sources)$/,
  /^docs\/reference\/[^/]+\/source$/,
  /^docs\/bugs\/[^/]+$/,
];
const DERIVED_MARKER = "<!-- derived-index -->";
const YAML_BLOCK_SCALAR_RE = /^[|>](?:[+-]?\d*|\d+[+-]?)(?:\s+#.*)?$/;

// A link target must match whole: "](name)", "](name#anchor)", or "](name/...)" (not a substring).
function isLinked(readme, target) {
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return readme.includes(`](${target}`) && new RegExp(`\\]\\(${escaped}(\\)|#|/)`).test(readme);
}

function isIndexableMarkdown(name) {
  return name.endsWith(".md") && name !== "README.md" && !name.startsWith("TEMPLATE");
}

function escapeTableCell(text) {
  return text.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export function parseFrontmatterSummary(markdown) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    return null;
  }
  const summaryLine = match[1].match(/^summary:\s*(.+)$/m);
  if (!summaryLine) {
    return null;
  }
  const raw = summaryLine[1].trim();
  if (YAML_BLOCK_SCALAR_RE.test(raw)) {
    return null;
  }
  const value = raw.replace(/^["']|["']$/g, "").trim();
  return value.length > 0 ? value : null;
}

function extractSummary(markdown, fallback) {
  return parseFrontmatterSummary(markdown) || markdown.match(/^#\s+(.+)$/m)?.[1]?.trim() || fallback;
}

export function generateDerivedIndex(dirPath, repoRoot = REPO_ROOT) {
  const root = resolve(repoRoot);
  const resolvedDir = resolve(dirPath);
  if (!existsSync(resolvedDir) || !lstatSync(resolvedDir).isDirectory()) {
    throw new Error(`Not a directory: ${resolvedDir}`);
  }
  const rows = [];
  for (const name of readdirSync(resolvedDir).sort()) {
    const full = join(resolvedDir, name);
    const stats = lstatSync(full);
    if (stats.isSymbolicLink()) {
      continue;
    }
    const relPath = relative(root, full).replace(/\\/g, "/");
    if (stats.isDirectory()) {
      if (SKIP.some((re) => re.test(relPath))) {
        continue;
      }
      const childReadme = join(full, "README.md");
      const summary =
        existsSync(childReadme) && lstatSync(childReadme).isFile()
          ? extractSummary(readFileSync(childReadme, "utf8"), "Subfolder")
          : "Subfolder";
      rows.push(`| [${name}/](${name}/) | ${escapeTableCell(summary)} |`);
      continue;
    }
    if (stats.isFile() && isIndexableMarkdown(name)) {
      const summary = extractSummary(readFileSync(full, "utf8"), "(missing summary)");
      rows.push(`| [${name}](${name}) | ${escapeTableCell(summary)} |`);
    }
  }
  return ["| File | Summary |", "|---|---|", ...rows].join("\n");
}

export function checkDocIndexes(repoRoot = REPO_ROOT) {
  const root = resolve(repoRoot);
  const docsDir = join(root, "docs");
  const problems = [];

  const walk = (dir) => {
    const readmePath = join(dir, "README.md");
    if (!existsSync(readmePath) || !lstatSync(readmePath).isFile()) {
      problems.push(`${relative(root, dir).replace(/\\/g, "/")}: missing README.md`);
      return;
    }
    const readme = readFileSync(readmePath, "utf8");
    const isDerived = readme.includes(DERIVED_MARKER);
    const readmeRel = relative(root, readmePath).replace(/\\/g, "/");

    for (const name of readdirSync(dir).sort()) {
      const fullPath = join(dir, name);
      const relPath = relative(root, fullPath).replace(/\\/g, "/");
      const stats = lstatSync(fullPath);

      if (stats.isSymbolicLink()) {
        problems.push(`${relPath}: symbolic links are not allowed under docs/`);
        continue;
      }
      if (stats.isDirectory()) {
        if (SKIP.some((re) => re.test(relPath))) {
          continue;
        }
        walk(fullPath);
        if (!isDerived && !isLinked(readme, `${name}/`) && !isLinked(readme, name)) {
          problems.push(`${relPath}: not linked from ${readmeRel}`);
        }
        continue;
      }
      if (!stats.isFile() || !isIndexableMarkdown(name)) {
        continue;
      }
      if (isDerived) {
        if (!parseFrontmatterSummary(readFileSync(fullPath, "utf8"))) {
          problems.push(`${relPath}: missing YAML frontmatter "summary:" required by derived-index README`);
        }
      } else if (!isLinked(readme, name)) {
        problems.push(`${relPath}: not listed in ${readmeRel}`);
      }
    }
  };

  walk(docsDir);
  return problems;
}

function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--generate") {
    try {
      const targetDir = args[1] ? resolve(args[1]) : join(REPO_ROOT, "docs");
      console.log(generateDerivedIndex(targetDir, REPO_ROOT));
      return;
    } catch (error) {
      console.error(`doc-indexes: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    }
  }
  if (args.length > 0) {
    console.error("usage: node scripts/check-doc-indexes.mjs [--generate [dir]]");
    process.exit(2);
  }
  const problems = checkDocIndexes(REPO_ROOT);
  if (problems.length > 0) {
    console.error(problems.map((p) => `doc-indexes: ${p}`).join("\n"));
    process.exit(1);
  }
  console.log("doc-indexes: ok");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
