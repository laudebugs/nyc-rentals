// Run: node --test scripts/test/check-prose.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { checkMarkdownProse, checkProseFiles, isReaderFacingDoc } from "../check-prose.mjs";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

test("checkMarkdownProse accepts clean 5Cs prose, technical acronyms, and quoted examples", () => {
  const md = [
    "---",
    "title: Clean guide",
    "---",
    "# Short claim heading",
    "",
    'Avoid filler words such as "simply", "easy", "obviously", or "just" in reader guides. Use `check-prose.mjs` (e.g., vs. manual review) to keep S3, K8s, P95, and F1 notes within 1.5 s.',
    "",
    "| Column | Note |",
    "|---|---|",
    "| Rule | This table row intentionally skips paragraph prose limits even with extra words |",
  ].join("\n");

  const violations = checkMarkdownProse(md, "docs/guides/clean.md");
  assert.deepEqual(violations, []);
});

test("checkMarkdownProse skips nested fenced code blocks containing 60-word lines and internal IDs", () => {
  const sixtyWords = Array.from({ length: 60 }, (_, i) => `token${i}`).join(" ");
  const md = [
    "# Code block safety",
    "",
    "````markdown",
    "```sh",
    `# ${sixtyWords} J4 ADR 0002 simply easy`,
    "```",
    `${sixtyWords} still inside 4-backtick outer fence`,
    "````",
    "",
    "Short sentence after the fence.",
  ].join("\n");

  const violations = checkMarkdownProse(md, "README.md");
  assert.deepEqual(violations, []);
});

test("checkMarkdownProse flags >40-word sentences even between two currency amounts ($5 ... $10)", () => {
  const longSentence = `Budget is $5 ${Array.from({ length: 42 }, (_, i) => `word${i}`).join(" ")} and $10 total.`;
  const md = `# Long sentence\n\n${longSentence}\n`;
  const violations = checkMarkdownProse(md, "docs/guides/long.md");

  assert.equal(violations.length, 1);
  assert.equal(violations[0].file, "docs/guides/long.md");
  assert.equal(violations[0].line, 3);
  assert.equal(violations[0].rule, "sentence-length");
});

test("checkMarkdownProse flags >100-word paragraphs and wrapped list continuations", () => {
  const sentences = Array.from(
    { length: 6 },
    (_, s) => `Sentence ${Array.from({ length: 19 }, (__, w) => `word${s}_${w}`).join(" ")}.`,
  ).join(" ");
  const md = `# Dense block\n\n${sentences}\n`;
  const violations = checkMarkdownProse(md, "docs/guides/dense.md");

  assert.equal(violations.length, 1);
  assert.equal(violations[0].rule, "paragraph-length");
  assert.equal(violations[0].line, 3);

  const wrappedList = `- ${Array.from({ length: 24 }, (_, i) => `alpha${i}`).join(" ")}\n  ${Array.from({ length: 22 }, (_, i) => `beta${i}`).join(" ")}.\n`;
  const listViolations = checkMarkdownProse(wrappedList, "docs/guides/list.md");
  assert.equal(listViolations.length, 1);
  assert.equal(listViolations[0].rule, "sentence-length");
});

test("checkMarkdownProse flags banned fillers, heading violations, and internal IDs in headings/prose", () => {
  const longHeading = `# ${"Heading ".repeat(25)}`;
  const md = `${longHeading}\n\n## J4 simply makes ADR 0002 easy\n\nBuilt in J4 and decided in ADR 0002.\n`;
  const violations = checkMarkdownProse(md, "README.md");
  const rules = new Set(violations.map((v) => v.rule));

  assert.ok(rules.has("heading-length"));
  assert.ok(rules.has("banned-filler"));
  assert.ok(rules.has("internal-id-leak"));
});

test("isReaderFacingDoc excludes plans, todos, ADRs, and fact-check logs while checking READMEs", () => {
  assert.equal(isReaderFacingDoc("README.md"), true);
  assert.equal(isReaderFacingDoc("examples/starter/README.md"), true);
  assert.equal(isReaderFacingDoc("docs/guides/clean.md"), true);
  assert.equal(isReaderFacingDoc("docs/plans/bootstrap.md"), false);
  assert.equal(isReaderFacingDoc("docs/todos/done/G3-cross-os.md"), false);
  assert.equal(isReaderFacingDoc("docs/decisions/0002-stack.md"), false);
  assert.equal(isReaderFacingDoc("docs/research/v0-validation/fact-check-v0-validation.md"), false);

  const internalOk = checkMarkdownProse("# Plan\n\nTracks J4 and ADR 0002.\n", "docs/plans/x.md", {
    checkInternalIds: false,
  });
  assert.deepEqual(internalOk, []);
});

test("checkProseFiles passes on every existing reader-facing doc in the repository", () => {
  const result = checkProseFiles({ repoRoot: REPO_ROOT });
  assert.ok(result.checkedCount >= 10, `expected >= 10 docs checked, got ${result.checkedCount}`);
  assert.deepEqual(result.violations, []);
});
