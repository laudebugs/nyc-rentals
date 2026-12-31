import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkDocIndexes, generateDerivedIndex, parseFrontmatterSummary } from "../check-doc-indexes.mjs";

function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), "scaffold-doc-index-test-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("derived doc indexes allow parallel branches to add docs without editing README.md", () => {
  withTempDir((root) => {
    const notesDir = join(root, "docs", "notes");
    mkdirSync(notesDir, { recursive: true });
    writeFileSync(join(root, "docs", "README.md"), "# Docs\n\n- [notes/](notes/)\n", "utf8");
    writeFileSync(
      join(notesDir, "README.md"),
      "# Notes\n\n<!-- derived-index -->\n\nGenerated via `node scripts/check-doc-indexes.mjs --generate docs/notes`.\n",
      "utf8",
    );
    writeFileSync(
      join(notesDir, "api-guide.md"),
      "---\nsummary: API contract | request and error checks.\n---\n\n# API Guide\n",
      "utf8",
    );
    writeFileSync(
      join(notesDir, "auth-routes.md"),
      "---\nsummary: Starter bearer-auth route checks.\n---\n\n# Auth Routes\n",
      "utf8",
    );

    assert.equal(parseFrontmatterSummary("---\nsummary: Hello\n---\n"), "Hello");
    assert.equal(parseFrontmatterSummary("---\nsummary: |\n  multiline\n---\n"), null);
    assert.deepEqual(checkDocIndexes(root), []);

    const table = generateDerivedIndex(notesDir, root);
    assert.match(table, /\[api-guide\.md\]\(api-guide\.md\) \| API contract \\\| request/);
    assert.match(table, /\[auth-routes\.md\]\(auth-routes\.md\) \| Starter bearer-auth/);

    writeFileSync(join(notesDir, "no-frontmatter.md"), "# Missing summary\n", "utf8");
    const problems = checkDocIndexes(root);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /missing YAML frontmatter "summary:"/);
  });
});

test("checkDocIndexes rejects symlinks inside docs/ without recursing infinitely", () => {
  withTempDir((root) => {
    const docsDir = join(root, "docs");
    mkdirSync(docsDir, { recursive: true });
    writeFileSync(join(docsDir, "README.md"), "# Docs\n", "utf8");
    symlinkSync(docsDir, join(docsDir, "loop"));

    const problems = checkDocIndexes(root);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /symbolic links are not allowed/);
  });
});
