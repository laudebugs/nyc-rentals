#!/usr/bin/env node
// Module-graph checker enforcing project-policy.json bundle boundaries
// and mapping changed files to affected test targets.
// Usage:
//   node scripts/impact-and-boundaries.mjs --check-boundaries [--root <dir>] [--json]
//   node scripts/impact-and-boundaries.mjs --impact <base-ref> [--head <ref>] [--changed <a,b>] [--root <dir>] [--json]
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SOURCE_EXTS = [".ts", ".tsx", ".mjs", ".js"];
const BALANCED_LINE_MULTIPLIER = 1.2;
const DEEP_WORKSPACE_IMPORT_RE = /^(@[a-z0-9_-]+\/[a-z0-9_-]+)\/(?:src|dist)\b/i;

// Matches static import/export-from statements without crossing semicolons or quotes,
// e.g. `import { a } from "./a.js"` or `export * as ns from "@app/core"`.
const STATIC_FROM_IMPORT_RE =
  /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?(?:\*(?:\s+as\s+[A-Za-z_$][\w$]*)?|\{[^};"'`]*\}|[A-Za-z_$][\w$]*(?:\s*,\s*(?:\{[^};"'`]*\}|\*\s+as\s+[A-Za-z_$][\w$]*))?)\s+from\s+["']([^"']+)["']/g;
// Matches bare side-effect imports, e.g. `import "./polyfill.js"`.
const SIDE_EFFECT_IMPORT_RE = /(?:^|\n)\s*import\s+["']([^"']+)["']/g;
// Matches dynamic imports, e.g. `import("./lazy.js")`.
const DYNAMIC_IMPORT_RE = /\bimport\(\s*["']([^"']+)["']\s*\)/g;

function normalizeRel(repoRoot, fullPath) {
  return relative(repoRoot, fullPath).replace(/\\/g, "/");
}

function isTestFile(relPath) {
  return /\.test\.(?:ts|tsx|mjs)$/.test(relPath);
}

function isContainedIn(root, targetFull) {
  const rel = relative(root, targetFull);
  return rel === "" || (!rel.startsWith("..") && !rel.startsWith("/") && !/^[A-Za-z]:/.test(rel));
}

function loadPolicy(repoRoot) {
  const policyPath = join(repoRoot, "project-policy.json");
  if (!existsSync(policyPath)) {
    return {
      modularity: { appetite: "strict-bundles", maxModuleLines: 800, maxFunctionLines: 100 },
    };
  }
  return JSON.parse(readFileSync(policyPath, "utf8"));
}

function loadWorkspacePackages(repoRoot) {
  const byName = new Map();
  for (const parent of ["packages", "apps"]) {
    const parentDir = join(repoRoot, parent);
    if (!existsSync(parentDir)) {
      continue;
    }
    for (const entry of readdirSync(parentDir).sort()) {
      const pkgJsonPath = join(parentDir, entry, "package.json");
      if (!existsSync(pkgJsonPath)) {
        continue;
      }
      const pkg = JSON.parse(readFileSync(pkgJsonPath, "utf8"));
      if (typeof pkg.name === "string" && pkg.name.trim()) {
        byName.set(pkg.name, `${parent}/${entry}`);
      }
    }
  }
  return byName;
}

function ownerPackageOf(relPath) {
  const match = relPath.match(/^((?:packages|apps)\/[^/]+)\//);
  return match ? match[1] : null;
}

function collectFiles(repoRoot, dirs) {
  const out = [];
  const walk = (dir) => {
    if (!existsSync(dir)) {
      return;
    }
    for (const entry of readdirSync(dir).sort()) {
      if (entry.startsWith(".") || entry === "node_modules" || entry === "dist" || entry.endsWith(".gen.ts")) {
        continue;
      }
      const full = join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) {
        walk(full);
      } else if (SOURCE_EXTS.some((ext) => entry.endsWith(ext))) {
        out.push(normalizeRel(repoRoot, full));
      }
    }
  };
  for (const d of dirs) {
    walk(join(repoRoot, d));
  }
  return out;
}

function stripJsComments(sourceText) {
  // Remove block comments and line comments outside string literals so commented imports are ignored.
  return sourceText.replace(/\/\*[\s\S]*?\*\//g, "\n").replace(/(^|[^:\\])\/\/[^\n]*/g, "$1");
}

export function extractImportSpecifiers(sourceText) {
  const cleaned = stripJsComments(sourceText);
  const specs = [];
  for (const regex of [STATIC_FROM_IMPORT_RE, SIDE_EFFECT_IMPORT_RE, DYNAMIC_IMPORT_RE]) {
    for (const match of cleaned.matchAll(regex)) {
      if (match[1]) {
        specs.push(match[1]);
      }
    }
  }
  return specs;
}

function resolveRelativeTarget(repoRoot, fromRel, specifier) {
  const baseDir = dirname(join(repoRoot, fromRel));
  const rawTarget = resolve(baseDir, specifier);
  const candidates = [];

  // TypeScript ESM imports use ".js" / ".jsx" specifiers pointing to ".ts" / ".tsx" sources.
  if (rawTarget.endsWith(".js")) {
    candidates.push(rawTarget.slice(0, -3) + ".ts", rawTarget.slice(0, -3) + ".tsx", rawTarget);
  } else if (rawTarget.endsWith(".jsx")) {
    candidates.push(rawTarget.slice(0, -4) + ".tsx", rawTarget);
  } else {
    candidates.push(rawTarget);
    for (const ext of SOURCE_EXTS) {
      candidates.push(rawTarget + ext);
      candidates.push(join(rawTarget, `index${ext}`));
    }
  }

  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return normalizeRel(repoRoot, candidate);
    }
  }
  return normalizeRel(repoRoot, rawTarget);
}

function findCycles(adjacency) {
  const color = new Map(); // 0=unvisited, 1=visiting, 2=done
  const stack = [];
  const cycles = [];
  const seenKeys = new Set();

  const dfs = (node) => {
    color.set(node, 1);
    stack.push(node);
    for (const next of adjacency.get(node) ?? []) {
      const state = color.get(next) ?? 0;
      if (state === 1) {
        const idx = stack.indexOf(next);
        const cycle = [...stack.slice(idx), next];
        const key = cycle.join(" -> ");
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          cycles.push(cycle);
        }
      } else if (state === 0) {
        dfs(next);
      }
    }
    stack.pop();
    color.set(node, 2);
  };

  for (const node of [...adjacency.keys()].sort()) {
    if ((color.get(node) ?? 0) === 0) {
      dfs(node);
    }
  }
  return cycles;
}

function buildModuleGraph(repoRoot) {
  const packagesByName = loadWorkspacePackages(repoRoot);
  const allFiles = collectFiles(repoRoot, ["src", "packages", "apps", "scripts"]);
  const forward = new Map();
  const reverse = new Map();
  const rawImports = new Map();
  const lineCounts = new Map();

  for (const rel of allFiles) {
    forward.set(rel, new Set());
    if (!reverse.has(rel)) {
      reverse.set(rel, new Set());
    }
  }

  for (const rel of allFiles) {
    const content = readFileSync(join(repoRoot, rel), "utf8");
    lineCounts.set(rel, content.split(/\r?\n/).length);
    const specs = extractImportSpecifiers(content);
    rawImports.set(rel, specs);

    for (const spec of specs) {
      if (spec.startsWith(".")) {
        const resolved = resolveRelativeTarget(repoRoot, rel, spec);
        forward.get(rel).add(resolved);
        if (!reverse.has(resolved)) {
          reverse.set(resolved, new Set());
        }
        reverse.get(resolved).add(rel);
      } else if (packagesByName.has(spec)) {
        const targetPkgRoot = packagesByName.get(spec);
        const pkgEntry = [`${targetPkgRoot}/src/index.ts`, `${targetPkgRoot}/src/index.tsx`].find(
          (p) => existsSync(join(repoRoot, p)),
        );
        if (pkgEntry) {
          forward.get(rel).add(pkgEntry);
          if (!reverse.has(pkgEntry)) {
            reverse.set(pkgEntry, new Set());
          }
          reverse.get(pkgEntry).add(rel);
        }
      }
    }
  }

  return { allFiles, forward, reverse, rawImports, lineCounts, packagesByName };
}

function loadSizeBaseline(root, violations) {
  const recorded = new Map();
  const baselinePath = join(root, ".boundary-baseline.json");
  if (!existsSync(baselinePath)) {
    return recorded;
  }
  const parsed = JSON.parse(readFileSync(baselinePath, "utf8"));
  const entries = parsed.maxModuleLines ?? {};
  for (const [file, limit] of Object.entries(entries)) {
    const full = resolve(root, file);
    if (!isContainedIn(root, full)) {
      violations.push({
        file,
        rule: "invalid-baseline-path",
        message: `baseline entry "${file}" escapes repository root`,
      });
      continue;
    }
    if (!Number.isInteger(limit) || limit <= 0) {
      violations.push({
        file,
        rule: "invalid-baseline-value",
        message: `baseline limit for "${file}" must be a positive integer`,
      });
      continue;
    }
    if (!existsSync(full)) {
      violations.push({
        file,
        rule: "stale-baseline",
        message: `baseline entry "${file}" no longer exists; remove it from .boundary-baseline.json`,
      });
      continue;
    }
    recorded.set(file.replace(/\\/g, "/"), limit);
  }
  return recorded;
}

function checkImportBoundaries(root, srcFiles, graph, violations) {
  for (const rel of srcFiles) {
    const owner = ownerPackageOf(rel);
    for (const spec of graph.rawImports.get(rel) ?? []) {
      const deepMatch = spec.match(DEEP_WORKSPACE_IMPORT_RE);
      if (deepMatch && graph.packagesByName.has(deepMatch[1])) {
        violations.push({
          file: rel,
          rule: "deep-package-import",
          message: `imports internal path "${spec}"; import public package entrypoint "${deepMatch[1]}" instead`,
        });
      }
      if (spec.startsWith(".") && owner) {
        const target = resolveRelativeTarget(root, rel, spec);
        if (!target.startsWith(`${owner}/`)) {
          const targetOwner = ownerPackageOf(target) ?? target;
          violations.push({
            file: rel,
            rule: "cross-bundle-relative-import",
            message: `crosses bundle boundary from "${owner}" to "${targetOwner}" via relative import "${spec}"`,
          });
        }
      }
    }
  }
}

function checkModuleSizes(srcFiles, graph, { maxLines, appetite, baseline }, violations, warnings) {
  const sink = appetite === "fast-prototype" ? warnings : violations;
  for (const rel of srcFiles) {
    const curLines = graph.lineCounts.get(rel) ?? 0;
    const prevLines = baseline.get(rel);
    if (prevLines !== undefined) {
      if (prevLines <= maxLines || curLines <= maxLines) {
        violations.push({
          file: rel,
          rule: "shrink-baseline",
          message: `module (${curLines} lines) is within maxModuleLines (${maxLines}); remove it from .boundary-baseline.json`,
        });
      } else if (curLines > prevLines) {
        sink.push({
          file: rel,
          rule: "baseline-growth",
          message: `module grew from ${prevLines} to ${curLines} lines past recorded baseline`,
        });
      } else if (curLines < prevLines) {
        violations.push({
          file: rel,
          rule: "shrink-baseline",
          message: `module shrunk from ${prevLines} to ${curLines} lines; lower .boundary-baseline.json`,
        });
      }
      continue;
    }
    if (curLines > maxLines) {
      sink.push({
        file: rel,
        rule: "module-size-budget",
        message: `${curLines} lines exceeds modularity.maxModuleLines (${maxLines} under "${appetite}")`,
      });
    }
  }
}

function checkImportCycles(srcFiles, graph, appetite, violations, warnings) {
  const srcSet = new Set(srcFiles);
  const srcAdj = new Map();
  for (const rel of srcFiles) {
    srcAdj.set(
      rel,
      [...(graph.forward.get(rel) ?? [])].filter((t) => srcSet.has(t)),
    );
  }
  const sink = appetite === "fast-prototype" ? warnings : violations;
  for (const cycle of findCycles(srcAdj)) {
    sink.push({
      file: cycle[0],
      rule: "import-cycle",
      message: `circular dependency: ${cycle.join(" -> ")}`,
    });
  }
}

export function checkBoundaries({ repoRoot = process.cwd() } = {}) {
  const root = resolve(repoRoot);
  const policy = loadPolicy(root);
  const appetite = policy.modularity?.appetite ?? "strict-bundles";
  const baseMaxLines = policy.modularity?.maxModuleLines ?? 800;
  const maxLines =
    appetite === "balanced" ? Math.round(baseMaxLines * BALANCED_LINE_MULTIPLIER) : baseMaxLines;
  const graph = buildModuleGraph(root);

  const violations = [];
  const warnings = [];
  const srcFiles = graph.allFiles.filter((f) => !isTestFile(f) && !f.includes("/test/"));
  const baseline = loadSizeBaseline(root, violations);

  checkImportBoundaries(root, srcFiles, graph, violations);
  checkModuleSizes(srcFiles, graph, { maxLines, appetite, baseline }, violations, warnings);
  checkImportCycles(srcFiles, graph, appetite, violations, warnings);

  return { appetite, maxLines, checkedFiles: srcFiles.length, violations, warnings };
}

function resolveCommitRef(repoRoot, ref, flagName) {
  if (typeof ref !== "string" || !ref.trim() || ref.startsWith("-") || /\s|\.\./.test(ref)) {
    throw new Error(`Invalid git ref for ${flagName}: "${ref}"`);
  }
  return execFileSync("git", ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`], {
    cwd: repoRoot,
    encoding: "utf8",
  }).trim();
}

export function computeImpact({
  repoRoot = process.cwd(),
  base = "origin/main",
  head = "HEAD",
  changedFiles = null,
} = {}) {
  const root = resolve(repoRoot);
  const changed =
    changedFiles ??
    (() => {
      const resolvedBase = resolveCommitRef(root, base, "--impact");
      const resolvedHead = resolveCommitRef(root, head, "--head");
      return execFileSync("git", ["diff", "--name-only", `${resolvedBase}...${resolvedHead}`], {
        cwd: root,
        encoding: "utf8",
      })
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
    })();

  const graph = buildModuleGraph(root);
  const visited = new Set(changed);
  const queue = [...changed];

  for (const file of changed) {
    const owner = ownerPackageOf(file);
    if (owner && file.startsWith(`${owner}/src/`)) {
      for (const entry of [`${owner}/src/index.ts`, `${owner}/src/index.tsx`]) {
        if (existsSync(join(root, entry)) && !visited.has(entry)) {
          visited.add(entry);
          queue.push(entry);
        }
      }
    }
  }

  while (queue.length > 0) {
    const current = queue.shift();
    for (const dependent of graph.reverse.get(current) ?? []) {
      if (!visited.has(dependent)) {
        visited.add(dependent);
        queue.push(dependent);
      }
    }
  }

  const impactedFiles = [...visited].sort();
  const affectedVitest = impactedFiles.filter(
    (f) => isTestFile(f) && (f.endsWith(".test.ts") || f.endsWith(".test.tsx")),
  );
  const affectedNodeTests = impactedFiles.filter((f) => isTestFile(f) && f.endsWith(".test.mjs"));

  return {
    changedFiles: [...changed].sort(),
    impactedFiles,
    affectedVitest,
    affectedNodeTests,
    suggestedCommands: [
      ...(affectedNodeTests.length > 0 ? [`node --test ${affectedNodeTests.join(" ")}`] : []),
      ...(affectedVitest.length > 0 ? [`pnpm exec vitest run ${affectedVitest.join(" ")}`] : []),
    ],
  };
}

function requireNextValue(argv, index, flagName) {
  if (index + 1 >= argv.length || argv[index + 1].startsWith("-")) {
    throw new Error(`Missing value for ${flagName}`);
  }
  return argv[index + 1];
}

export function parseCliArgs(argv) {
  let mode = null;
  let base = "origin/main";
  let head = "HEAD";
  let repoRoot = process.cwd();
  let changedFiles = null;
  let asJson = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--check-boundaries") {
      mode = "boundaries";
    } else if (arg === "--impact") {
      mode = "impact";
      if (i + 1 < argv.length && !argv[i + 1].startsWith("-")) {
        base = argv[i + 1];
        i += 1;
      }
    } else if (arg === "--head") {
      head = requireNextValue(argv, i, "--head");
      i += 1;
    } else if (arg === "--root") {
      repoRoot = requireNextValue(argv, i, "--root");
      i += 1;
    } else if (arg === "--changed") {
      changedFiles = requireNextValue(argv, i, "--changed")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      i += 1;
    } else if (arg === "--json") {
      asJson = true;
    } else {
      throw new Error(
        `Unknown flag "${arg}". Usage: node scripts/impact-and-boundaries.mjs --check-boundaries | --impact <base-ref> [--changed a,b] [--root <dir>] [--json]`,
      );
    }
  }
  if (!mode) {
    throw new Error("Specify --check-boundaries or --impact <base-ref>");
  }
  return { mode, base, head, repoRoot, changedFiles, asJson };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const opts = parseCliArgs(process.argv.slice(2));
    if (opts.mode === "boundaries") {
      const res = checkBoundaries({ repoRoot: opts.repoRoot });
      if (opts.asJson) {
        process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
      } else {
        for (const w of res.warnings) {
          process.stderr.write(`WARN ${w.file}: [${w.rule}] ${w.message}\n`);
        }
        for (const v of res.violations) {
          process.stderr.write(`${v.file}: [${v.rule}] ${v.message}\n`);
        }
        if (res.violations.length === 0) {
          process.stdout.write(
            `boundaries: ok (${res.checkedFiles} modules, appetite=${res.appetite}, max=${res.maxLines} lines)\n`,
          );
        }
      }
      if (res.violations.length > 0) {
        process.exit(1);
      }
    } else {
      const res = computeImpact({
        repoRoot: opts.repoRoot,
        base: opts.base,
        head: opts.head,
        changedFiles: opts.changedFiles,
      });
      if (opts.asJson) {
        process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
      } else {
        process.stdout.write(
          `impact: ${res.changedFiles.length} changed -> ${res.impactedFiles.length} impacted, ${res.affectedVitest.length + res.affectedNodeTests.length} test file(s)\n`,
        );
        for (const cmd of res.suggestedCommands) {
          process.stdout.write(`  run: ${cmd}\n`);
        }
      }
    }
  } catch (err) {
    process.stderr.write(
      `impact-and-boundaries: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exit(2);
  }
}
