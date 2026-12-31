// Run: node --test scripts/test/impact-and-boundaries.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkBoundaries,
  computeImpact,
  extractImportSpecifiers,
} from "../impact-and-boundaries.mjs";
import {
  buildReviewBundle,
  extractExportedSignatures,
  filterFilesForAxis,
} from "../review-context.mjs";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

function makeTempWorkspace(files) {
  const root = mkdtempSync(join(tmpdir(), "scaffold-boundaries-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = join(root, rel);
    mkdirSync(join(full, ".."), { recursive: true });
    writeFileSync(full, content, "utf8");
  }
  return root;
}

test("extractImportSpecifiers handles side-effect/dynamic imports and ignores string literals or comments", () => {
  const source = [
    `// import { ghost } from "../../beta/src/ghost.js";`,
    `/* export { block } from "../../beta/src/block.js"; */`,
    `export const msg = "copied from '../../beta/src/fake.js'";`,
    `import "./polyfill.js";`,
    `import { a } from "./a.js";`,
    `export const load = () => import("./lazy.js");`,
  ].join("\n");
  assert.deepEqual(extractImportSpecifiers(source).sort(), [
    "./a.js",
    "./lazy.js",
    "./polyfill.js",
  ]);
});

test("checkBoundaries catches cross-bundle relative imports and escapes outside packages", () => {
  const root = makeTempWorkspace({
    "project-policy.json": JSON.stringify({
      modularity: { appetite: "strict-bundles", maxModuleLines: 800, maxFunctionLines: 100 },
    }),
    "packages/alpha/package.json": JSON.stringify({ name: "@demo/alpha" }),
    "packages/beta/package.json": JSON.stringify({ name: "@demo/beta" }),
    "packages/alpha/src/index.ts": `import { secret } from "../../beta/src/internal.js";\nexport const x = secret;\n`,
    "packages/beta/src/internal.ts": `export const secret = 42;\n`,
  });
  try {
    const res = checkBoundaries({ repoRoot: root });
    assert.equal(res.violations.length, 1);
    assert.equal(res.violations[0].rule, "cross-bundle-relative-import");
    assert.match(res.violations[0].message, /\.\.\/\.\.\/beta\/src\/internal\.js/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("checkBoundaries catches deep internal package imports (@demo/beta/src/...)", () => {
  const root = makeTempWorkspace({
    "project-policy.json": JSON.stringify({
      modularity: { appetite: "strict-bundles", maxModuleLines: 800, maxFunctionLines: 100 },
    }),
    "packages/alpha/package.json": JSON.stringify({ name: "@demo/alpha" }),
    "packages/beta/package.json": JSON.stringify({ name: "@demo/beta" }),
    "packages/alpha/src/index.ts": `import { secret } from "@demo/beta/src/internal.js";\nexport const x = secret;\n`,
    "packages/beta/src/internal.ts": `export const secret = 42;\n`,
  });
  try {
    const res = checkBoundaries({ repoRoot: root });
    assert.equal(res.violations.length, 1);
    assert.equal(res.violations[0].rule, "deep-package-import");
    assert.match(res.violations[0].message, /@demo\/beta/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("checkBoundaries grandfathers exact baseline, catches baseline growth, and enforces shrinking", () => {
  const sixLines = "export const l1 = 1;\n".repeat(5) + "export const l6 = 6;";
  const root = makeTempWorkspace({
    "project-policy.json": JSON.stringify({
      modularity: { appetite: "strict-bundles", maxModuleLines: 4, maxFunctionLines: 100 },
    }),
    ".boundary-baseline.json": JSON.stringify({
      maxModuleLines: {
        "packages/alpha/src/exact.ts": 6,
        "packages/alpha/src/grown.ts": 5,
        "packages/alpha/src/shrunk.ts": 8,
      },
    }),
    "packages/alpha/package.json": JSON.stringify({ name: "@demo/alpha" }),
    "packages/alpha/src/exact.ts": sixLines,
    "packages/alpha/src/grown.ts": sixLines,
    "packages/alpha/src/shrunk.ts": sixLines,
  });
  try {
    const res = checkBoundaries({ repoRoot: root });
    assert.ok(!res.violations.some((v) => v.file.endsWith("exact.ts")), "exact baseline should pass");
    assert.ok(
      res.violations.some((v) => v.file.endsWith("grown.ts") && v.rule === "baseline-growth"),
      "grown baseline should fail",
    );
    assert.ok(
      res.violations.some((v) => v.file.endsWith("shrunk.ts") && v.rule === "shrink-baseline"),
      "shrunk baseline should require lowering",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("checkBoundaries treats size and cycle issues as warnings under fast-prototype appetite", () => {
  const root = makeTempWorkspace({
    "project-policy.json": JSON.stringify({
      modularity: { appetite: "fast-prototype", maxModuleLines: 1, maxFunctionLines: 100 },
    }),
    "packages/alpha/package.json": JSON.stringify({ name: "@demo/alpha" }),
    "packages/alpha/src/a.ts": `import { b } from "./b.js";\nexport const a = () => b();\n`,
    "packages/alpha/src/b.ts": `import { a } from "./a.js";\nexport const b = () => a();\n`,
  });
  try {
    const res = checkBoundaries({ repoRoot: root });
    assert.equal(res.violations.length, 0);
    assert.ok(res.warnings.some((w) => w.rule === "import-cycle"));
    assert.ok(res.warnings.some((w) => w.rule === "module-size-budget"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("computeImpact maps changed source modules transitively to only affected test files and rejects flag refs", () => {
  const root = makeTempWorkspace({
    "packages/core/package.json": JSON.stringify({ name: "@demo/core" }),
    "packages/cli/package.json": JSON.stringify({ name: "@demo/cli" }),
    "packages/core/src/math.ts": `export const add = (a: number, b: number) => a + b;\n`,
    "packages/core/src/unrelated.ts": `export const noop = () => 0;\n`,
    "packages/core/src/index.ts": `export { add } from "./math.js";\n`,
    "packages/core/test/math.test.ts": `import { add } from "../src/math.js";\nconsole.log(add(1, 2));\n`,
    "packages/core/test/unrelated.test.ts": `import { noop } from "../src/unrelated.js";\nconsole.log(noop());\n`,
    "packages/cli/src/cmd.ts": `import { add } from "@demo/core";\nexport const run = () => add(2, 3);\n`,
    "packages/cli/test/cmd.test.ts": `import { run } from "../src/cmd.js";\nconsole.log(run());\n`,
  });
  try {
    const res = computeImpact({
      repoRoot: root,
      changedFiles: ["packages/core/src/math.ts"],
    });
    assert.deepEqual(res.affectedVitest, [
      "packages/cli/test/cmd.test.ts",
      "packages/core/test/math.test.ts",
    ]);
    assert.ok(!res.affectedVitest.includes("packages/core/test/unrelated.test.ts"));
    assert.throws(
      () => computeImpact({ repoRoot: root, base: "--output=/tmp/pwn" }),
      /Invalid git ref/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("review-context scopes prose, readability, and spec (including done/ todo and linked plan) cleanly", () => {
  const root = makeTempWorkspace({
    "project-policy.json": JSON.stringify({ modularity: { appetite: "strict-bundles" } }),
    "docs/guidelines/docs-writing.md": "# Writing docs\n",
    "docs/plans/demo-plan.md": "# Demo Plan\n",
    "docs/todos/done/T1-demo-task.md": "# T1: Demo\n\n| Plan | [demo-plan.md](../../plans/demo-plan.md) |\n",
  });
  try {
    const files = [
      "README.md",
      "docs/todos/done/T1-demo-task.md",
      "packages/core/src/sample/types.ts",
    ];
    assert.deepEqual(filterFilesForAxis(files, "prose"), [
      "README.md",
      "docs/todos/done/T1-demo-task.md",
    ]);
    assert.deepEqual(filterFilesForAxis(files, "readability"), [
      "packages/core/src/sample/types.ts",
    ]);

    const sigs = extractExportedSignatures(
      `const hidden = 1;\nexport interface Demo { id: string }\nexport { Demo };\nexport * from "./all.js";\nexport default function main() {}\n`,
    );
    assert.equal(sigs.length, 4);

    const proseBundle = buildReviewBundle({
      repoRoot: root,
      axis: "prose",
      changedFiles: files,
      diffText: "+Updated ```sh\necho hi\n```",
    });
    const specBundle = buildReviewBundle({
      repoRoot: root,
      axis: "spec",
      changedFiles: files,
      diffText: "+Updated spec.",
    });
    assert.deepEqual(proseBundle.rulePaths, ["docs/guidelines/docs-writing.md"]);
    assert.match(proseBundle.markdown, /````diff/);
    assert.ok(specBundle.rulePaths.includes("project-policy.json"));
    assert.ok(specBundle.rulePaths.includes("docs/todos/done/T1-demo-task.md"));
    assert.ok(specBundle.rulePaths.includes("docs/plans/demo-plan.md"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("checkBoundaries scans single-package src/ directories for cycles and size limits", () => {
  const root = makeTempWorkspace({
    "project-policy.json": JSON.stringify({
      modularity: { appetite: "strict-bundles", maxFunctionLines: 100, maxModuleLines: 800 },
    }),
    "src/a.ts": `import { b } from "./b.js";\nexport const a = b + 1;\n`,
    "src/b.ts": `import { a } from "./a.js";\nexport const b = a + 1;\n`,
  });
  try {
    const res = checkBoundaries({ repoRoot: root });
    assert.equal(res.checkedFiles, 2);
    assert.ok(res.violations.some((v) => v.rule === "import-cycle"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("checkBoundaries passes on the repository with zero violations", () => {
  const res = checkBoundaries({ repoRoot: REPO_ROOT });
  assert.deepEqual(res.violations, []);
});
