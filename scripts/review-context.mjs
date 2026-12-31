#!/usr/bin/env node
// Token-scoped review bundler: packages only the diff, changed exported interfaces,
// and axis-specific rules for Standards, Spec, Readability, or Prose reviews.
// Usage: node scripts/review-context.mjs --base <ref> --axis <standards|spec|readability|prose> [--head <ref>] [--out <path>] [--json]
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const VALID_AXES = new Set(["standards", "spec", "readability", "prose"]);
const CODE_EXT = /\.(?:ts|tsx|js|jsx|mjs|cjs)$/;
const GIT_MAX_BUFFER = 20 * 1024 * 1024;
const EXPORT_SIGNATURE_RE =
  /^\s*export\s+(?:(?:async\s+)?(?:function|class|interface|type|const|enum)\s+[A-Za-z_$][A-Za-z0-9_$]*|default\b|\*(?=\s)|(?:type\s+)?\{).*/;

function gitText(repoRoot, args) {
  return execFileSync("git", args, {
    cwd: repoRoot,
    encoding: "utf8",
    maxBuffer: GIT_MAX_BUFFER,
  });
}

function resolveCommitRef(repoRoot, ref, flagName) {
  if (typeof ref !== "string" || !ref.trim() || ref.startsWith("-") || /\s|\.\./.test(ref)) {
    throw new Error(`Invalid git ref for ${flagName}: "${ref}"`);
  }
  return gitText(repoRoot, ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`]).trim();
}

export function filterFilesForAxis(files, axis) {
  switch (axis) {
    case "prose":
      return files.filter((f) => f.endsWith(".md"));
    case "readability":
      return files.filter((f) => CODE_EXT.test(f));
    case "standards":
    case "spec":
      return [...files];
    default:
      throw new Error(`Unknown review axis: ${axis}`);
  }
}

export function extractExportedSignatures(sourceText) {
  const lines = sourceText.split(/\r?\n/);
  const signatures = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (EXPORT_SIGNATURE_RE.test(line)) {
      signatures.push({ line: i + 1, text: line.trim() });
    }
  }
  return signatures;
}

function extractLinkedPlanPaths(todoContent) {
  const plans = [];
  const planRow = todoContent.match(/^\|\s*Plan\s*\|(.+)$/m);
  if (!planRow) {
    return plans;
  }
  for (const match of planRow[1].matchAll(/\((?:[^)]*\/)?plans\/([A-Za-z0-9._-]+\.md)\)/g)) {
    plans.push(`docs/plans/${match[1]}`);
  }
  return plans;
}

function resolveAxisRulePaths(repoRoot, axis, allChanged = []) {
  if (axis === "prose") {
    return ["docs/guidelines/docs-writing.md"];
  }
  if (axis === "readability") {
    return [".agents/skills/write-readable-code/SKILL.md"];
  }
  if (axis === "standards") {
    return [
      "AGENTS.md",
      "docs/guidelines/maintainability.md",
      "docs/guidelines/stop-and-ask.md",
      "docs/standards/testing.md",
    ];
  }
  // Spec axis pulls project-policy.json, any ongoing or changed done/ todo, and linked plan docs.
  const paths = new Set(["project-policy.json"]);
  const ongoingDir = join(repoRoot, "docs", "todos", "ongoing");
  if (existsSync(ongoingDir)) {
    for (const entry of readdirSync(ongoingDir).sort()) {
      if (entry.endsWith(".md") && entry !== "README.md") {
        paths.add(`docs/todos/ongoing/${entry}`);
      }
    }
  }
  for (const rel of allChanged) {
    if (/^docs\/todos\/(?:ongoing|done)\/(?!README\.md$).+\.md$/.test(rel)) {
      paths.add(rel);
    }
  }
  for (const rel of [...paths]) {
    if (!rel.startsWith("docs/todos/")) {
      continue;
    }
    const full = join(repoRoot, rel);
    if (existsSync(full)) {
      for (const planRel of extractLinkedPlanPaths(readFileSync(full, "utf8"))) {
        paths.add(planRel);
      }
    }
  }
  return [...paths];
}

function safeBacktickFence(text) {
  let longest = 2;
  for (const match of text.matchAll(/`+/g)) {
    if (match[0].length > longest) {
      longest = match[0].length;
    }
  }
  return "`".repeat(longest + 1);
}

function readSourceAtHead(repoRoot, rel, head, resolvedHead) {
  if (head !== "HEAD" && resolvedHead) {
    try {
      return gitText(repoRoot, ["show", `${resolvedHead}:${rel}`]);
    } catch {
      return null;
    }
  }
  const full = join(repoRoot, rel);
  return existsSync(full) ? readFileSync(full, "utf8") : null;
}

export function buildReviewBundle({
  repoRoot = process.cwd(),
  base = "origin/main",
  head = "HEAD",
  axis,
  changedFiles = null,
  diffText = null,
}) {
  if (!VALID_AXES.has(axis)) {
    throw new Error(`Invalid --axis "${axis}" (expected: ${[...VALID_AXES].join(", ")})`);
  }
  const root = resolve(repoRoot);
  const needsGit = changedFiles === null || diffText === null || head !== "HEAD";
  const resolvedBase = needsGit ? resolveCommitRef(root, base, "--base") : base;
  const resolvedHead = needsGit ? resolveCommitRef(root, head, "--head") : head;

  const allChanged =
    changedFiles ??
    gitText(root, ["diff", "--name-only", `${resolvedBase}...${resolvedHead}`])
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  const scopedFiles = filterFilesForAxis(allChanged, axis);

  const scopedDiff =
    diffText ??
    (scopedFiles.length > 0
      ? gitText(root, ["diff", "--unified=3", `${resolvedBase}...${resolvedHead}`, "--", ...scopedFiles])
      : "");

  const interfaces = [];
  for (const rel of scopedFiles) {
    if (!CODE_EXT.test(rel)) {
      continue;
    }
    const sourceText = readSourceAtHead(root, rel, head, resolvedHead);
    if (sourceText === null) {
      continue;
    }
    const sigs = extractExportedSignatures(sourceText);
    if (sigs.length > 0) {
      interfaces.push({ file: rel, signatures: sigs });
    }
  }

  const rules = [];
  for (const rel of resolveAxisRulePaths(root, axis, allChanged)) {
    const full = join(root, rel);
    if (existsSync(full)) {
      rules.push({ path: rel, content: readFileSync(full, "utf8").trim() });
    }
  }

  const markdown = formatBundleMarkdown({
    axis,
    base,
    head,
    allChangedCount: allChanged.length,
    scopedFiles,
    interfaces,
    rules,
    scopedDiff,
  });

  return {
    axis,
    base,
    head,
    allChangedCount: allChanged.length,
    scopedFiles,
    interfaces,
    rulePaths: rules.map((r) => r.path),
    estimatedTokens: Math.ceil(markdown.length / 4),
    markdown,
  };
}

function formatBundleMarkdown({
  axis,
  base,
  head,
  allChangedCount,
  scopedFiles,
  interfaces,
  rules,
  scopedDiff,
}) {
  const diffBody = scopedDiff.trim();
  const diffFence = safeBacktickFence(diffBody);
  const parts = [
    `# Scoped Review Context (${axis})`,
    "",
    `- Range: \`${base}...${head}\``,
    `- Scoped files: ${scopedFiles.length} of ${allChangedCount} changed`,
    "",
    "## Scoped Files",
    ...(scopedFiles.length > 0 ? scopedFiles.map((f) => `- \`${f}\``) : ["- (none)"]),
    "",
    "## Axis Rules",
  ];
  for (const rule of rules) {
    parts.push(`### ${rule.path}`, "", rule.content, "");
  }
  if (interfaces.length > 0) {
    parts.push("## Changed Module Exported Interfaces", "");
    for (const entry of interfaces) {
      parts.push(`### ${entry.file}`);
      parts.push("```ts");
      for (const sig of entry.signatures) {
        parts.push(`// L${sig.line}\n${sig.text}`);
      }
      parts.push("```", "");
    }
  }
  parts.push("## Scoped Diff", "", `${diffFence}diff`, diffBody, diffFence, "");
  return parts.join("\n");
}

function requireNextValue(argv, index, flagName) {
  if (index + 1 >= argv.length || argv[index + 1].startsWith("-")) {
    throw new Error(`Missing value for ${flagName}`);
  }
  return argv[index + 1];
}

export function parseCliArgs(argv) {
  let base = "origin/main";
  let head = "HEAD";
  let axis = "";
  let out = null;
  let asJson = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--base") {
      base = requireNextValue(argv, i, "--base");
      i += 1;
    } else if (arg === "--head") {
      head = requireNextValue(argv, i, "--head");
      i += 1;
    } else if (arg === "--axis") {
      axis = requireNextValue(argv, i, "--axis");
      i += 1;
    } else if (arg === "--out") {
      out = requireNextValue(argv, i, "--out");
      i += 1;
    } else if (arg === "--json") {
      asJson = true;
    } else {
      throw new Error(
        `Unknown flag "${arg}". Usage: node scripts/review-context.mjs --base <ref> --axis <standards|spec|readability|prose> [--head <ref>] [--out <path>] [--json]`,
      );
    }
  }
  if (!axis) {
    throw new Error("--axis is required (standards|spec|readability|prose)");
  }
  return { base, head, axis, out, asJson };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const opts = parseCliArgs(process.argv.slice(2));
    const bundle = buildReviewBundle(opts);
    const output = opts.asJson ? `${JSON.stringify(bundle, null, 2)}\n` : bundle.markdown;
    if (opts.out) {
      writeFileSync(opts.out, output, "utf8");
      process.stderr.write(
        `review-context: wrote ${opts.axis} bundle (${bundle.scopedFiles.length} files, ~${bundle.estimatedTokens} tokens) to ${opts.out}\n`,
      );
    } else {
      process.stdout.write(output);
    }
  } catch (err) {
    process.stderr.write(`review-context: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(2);
  }
}
