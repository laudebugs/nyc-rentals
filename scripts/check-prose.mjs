#!/usr/bin/env node
// Deterministic 5Cs prose and reader-doc ID checker (docs/guidelines/docs-writing.md).
// Flags >40-word sentences, >100-word paragraphs, >160-char headings, banned filler
// softeners, and internal todo/ADR IDs leaking into reader-facing docs.
// Usage: node scripts/check-prose.mjs [--root <dir>] [file ...]
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const MAX_SENTENCE_WORDS = 40;
export const MAX_PARAGRAPH_WORDS = 100;
export const MAX_HEADING_CHARS = 160;

const FILLER_PATTERN = /\b(simply|obviously|just|easy)\b/gi;
// Matches ADR numbers (ADR 0002, ADR-0002) and internal todo IDs (e.g. J4, G3, G4a, K2, T1, C1).
const READER_DOC_ID_PATTERN = /\b(?:ADR[\s-]+\d{4}|[JGKTCFPS][1-9][0-9]?[a-z]?)\b/g;
// Common technical acronyms that collide with short prefix+number IDs and are never todo IDs in prose.
const TECHNICAL_ACRONYMS = new Set([
  "S3",
  "K8s",
  "P50",
  "P90",
  "P95",
  "P99",
  "F1",
  "F2",
  "F3",
  "F4",
  "F5",
  "F6",
  "F7",
  "F8",
  "F9",
  "F10",
  "F11",
  "F12",
]);

// Abbreviations whose trailing period does not terminate a sentence.
const ABBREV_PROTECT_RE = /\b(e\.g|i\.e|vs|etc|Dr|Mr|Ms|Mrs|St|No|Fig|Sec|approx|incl|min|max)\./gi;

export function isReaderFacingDoc(relPath) {
  const normalized = relPath.replace(/\\/g, "/");
  if (normalized === "README.md" || /^examples\/[^/]+\/README\.md$/.test(normalized)) {
    return true;
  }
  if (!normalized.startsWith("docs/")) {
    return false;
  }
  // Plans, todos, ADRs, bugs, and reference logs intentionally record internal IDs.
  if (/^docs\/(?:todos|plans|decisions|bugs|reference)\//.test(normalized)) {
    return false;
  }
  // Fact-check logs carry row IDs (V8-1, etc.) and quoted claims.
  if (/fact-check-[^/]+\.md$/i.test(normalized)) {
    return false;
  }
  // Folder index READMEs list files/plans/ADRs by link.
  if (normalized === "docs/README.md" || /^docs\/[^/]+\/README\.md$/.test(normalized)) {
    return false;
  }
  return normalized.endsWith(".md");
}

function collectDefaultDocs(repoRoot) {
  const files = [];
  const walk = (dir) => {
    if (!existsSync(dir)) {
      return;
    }
    for (const entry of readdirSync(dir).sort()) {
      if (entry.startsWith(".") || entry === "node_modules" || entry === "dist") {
        continue;
      }
      const full = join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) {
        walk(full);
      } else if (entry.endsWith(".md")) {
        const rel = relative(repoRoot, full).replace(/\\/g, "/");
        if (isReaderFacingDoc(rel)) {
          files.push(full);
        }
      }
    }
  };
  if (existsSync(join(repoRoot, "README.md"))) {
    files.push(join(repoRoot, "README.md"));
  }
  walk(join(repoRoot, "docs"));
  walk(join(repoRoot, "examples"));
  return files;
}

function stripInlineCodeAndUrls(text) {
  // Only strip inline LaTeX math when "$" is not followed by a digit or whitespace (so currency "$5 ... $10" never collapses prose).
  return text
    .replace(/`[^`]*`/g, " CODE ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " URL ")
    .replace(/(?<!\\)\$(?!\s|\d)[^$\n]+(?<!\s)\$/g, " MATH ");
}

function countWords(text) {
  const cleaned = stripInlineCodeAndUrls(text)
    .replace(/[*_~#>|]/g, " ")
    .replace(/[^A-Za-z0-9'-]+/g, " ")
    .trim();
  if (!cleaned) {
    return 0;
  }
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function splitSentences(paragraphText) {
  const sanitized = stripInlineCodeAndUrls(paragraphText)
    .replace(ABBREV_PROTECT_RE, "$1<DOT>")
    .replace(/(\d)\.(\d)/g, "$1<DOT>$2");
  return sanitized
    .split(/(?<=[.!?]["')*_]*)\s+(?=[A-Z0-9("'\[*_])/)
    .map((s) => s.replace(/<DOT>/g, ".").trim())
    .filter(Boolean);
}

function stripQuotedExamples(line) {
  // Ignore words inside double quotes or backticks so guidelines quoting banned words do not self-flag.
  return line
    .replace(/`[^`]*`/g, " ")
    .replace(/"[^"]*"/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
}

function hasClosedFrontmatter(lines) {
  if (lines[0]?.trim() !== "---") {
    return false;
  }
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === "---") {
      return true;
    }
  }
  return false;
}

/**
 * Extracts prose blocks, headings, and non-code lines from Markdown while skipping
 * YAML frontmatter, fenced code blocks, HTML comments, horizontal rules, and Markdown tables.
 * List items (with indented continuations) and blockquotes are checked as individual units.
 */
function extractProseUnits(markdown) {
  const lines = markdown.split(/\r?\n/);
  const paragraphs = [];
  const proseLines = [];
  const headings = [];

  let inFrontmatter = hasClosedFrontmatter(lines);
  let activeFence = null; // { char: "`" | "~", len: number }
  let inHtmlComment = false;
  let currentPara = null;
  let inBlockquote = false;

  const flushParagraph = () => {
    if (currentPara && currentPara.lines.length > 0) {
      paragraphs.push({
        startLine: currentPara.startLine,
        text: currentPara.lines.join(" "),
      });
    }
    currentPara = null;
    inBlockquote = false;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const lineNum = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim();

    if (inFrontmatter) {
      if (i > 0 && trimmed === "---") {
        inFrontmatter = false;
      }
      continue;
    }

    if (activeFence) {
      const closeRe = new RegExp(`^${activeFence.char}{${activeFence.len},}\\s*$`);
      if (closeRe.test(trimmed)) {
        activeFence = null;
      }
      continue;
    }
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      flushParagraph();
      activeFence = { char: fenceMatch[1][0], len: fenceMatch[1].length };
      continue;
    }

    if (inHtmlComment) {
      if (trimmed.includes("-->")) {
        inHtmlComment = false;
      }
      continue;
    }
    if (trimmed.startsWith("<!--")) {
      flushParagraph();
      if (!trimmed.includes("-->")) {
        inHtmlComment = true;
      }
      continue;
    }

    const headingMatch = trimmed.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      headings.push({ line: lineNum, text: headingMatch[1].trim() });
      proseLines.push({ line: lineNum, text: headingMatch[1] });
      continue;
    }

    // Skip blank lines, horizontal rules, and Markdown tables.
    if (!trimmed || /^[-*_]{3,}$/.test(trimmed) || trimmed.startsWith("|")) {
      flushParagraph();
      continue;
    }

    proseLines.push({ line: lineNum, text: raw });

    if (trimmed.startsWith(">")) {
      const quoteBody = trimmed.replace(/^>+\s*/, "");
      if (!quoteBody) {
        flushParagraph();
      } else if (inBlockquote && currentPara) {
        currentPara.lines.push(quoteBody);
      } else {
        flushParagraph();
        currentPara = { startLine: lineNum, lines: [quoteBody] };
        inBlockquote = true;
      }
      continue;
    }

    const listMatch = trimmed.match(/^(?:[-*+]|\d+\.)\s+(.+)$/);
    if (listMatch) {
      flushParagraph();
      currentPara = { startLine: lineNum, lines: [listMatch[1]] };
      continue;
    }

    if (inBlockquote) {
      flushParagraph();
    }
    if (!currentPara) {
      currentPara = { startLine: lineNum, lines: [trimmed] };
    } else {
      currentPara.lines.push(trimmed);
    }
  }
  flushParagraph();
  return { paragraphs, proseLines, headings };
}

export function checkMarkdownProse(markdown, relPath, { checkInternalIds = true } = {}) {
  const violations = [];
  const { paragraphs, proseLines, headings } = extractProseUnits(markdown);

  for (const heading of headings) {
    if (heading.text.length > MAX_HEADING_CHARS) {
      violations.push({
        file: relPath,
        line: heading.line,
        rule: "heading-length",
        message: `heading has ${heading.text.length} chars (max ${MAX_HEADING_CHARS})`,
      });
    }
  }

  for (const para of paragraphs) {
    const paraWords = countWords(para.text);
    if (paraWords > MAX_PARAGRAPH_WORDS) {
      violations.push({
        file: relPath,
        line: para.startLine,
        rule: "paragraph-length",
        message: `paragraph has ${paraWords} words (max ${MAX_PARAGRAPH_WORDS})`,
      });
    }
    for (const sentence of splitSentences(para.text)) {
      const sentenceWords = countWords(sentence);
      if (sentenceWords > MAX_SENTENCE_WORDS) {
        violations.push({
          file: relPath,
          line: para.startLine,
          rule: "sentence-length",
          message: `sentence has ${sentenceWords} words (max ${MAX_SENTENCE_WORDS}): "${sentence.slice(0, 72)}..."`,
        });
      }
    }
  }

  for (const { line, text } of proseLines) {
    const clean = stripQuotedExamples(text);
    for (const match of clean.matchAll(FILLER_PATTERN)) {
      violations.push({
        file: relPath,
        line,
        rule: "banned-filler",
        message: `banned filler softener "${match[0]}"`,
      });
    }
    if (checkInternalIds) {
      for (const match of clean.matchAll(READER_DOC_ID_PATTERN)) {
        if (TECHNICAL_ACRONYMS.has(match[0])) {
          continue;
        }
        violations.push({
          file: relPath,
          line,
          rule: "internal-id-leak",
          message: `internal ID "${match[0]}" in reader-facing prose`,
        });
      }
    }
  }

  return violations;
}

export function checkProseFiles({ repoRoot = process.cwd(), files = null } = {}) {
  const root = resolve(repoRoot);
  const targets =
    files && files.length > 0 ? files.map((f) => resolve(root, f)) : collectDefaultDocs(root);
  const violations = [];

  for (const fullPath of targets) {
    const relPath = relative(root, fullPath).replace(/\\/g, "/");
    const markdown = readFileSync(fullPath, "utf8");
    const checkIds = isReaderFacingDoc(relPath);
    violations.push(...checkMarkdownProse(markdown, relPath, { checkInternalIds: checkIds }));
  }

  return { checkedCount: targets.length, violations };
}

export function parseCliArgs(argv) {
  let repoRoot = process.cwd();
  const files = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--root") {
      if (i + 1 >= argv.length || argv[i + 1].startsWith("-")) {
        throw new Error("Missing value for --root");
      }
      repoRoot = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("-")) {
      throw new Error(
        `Unknown flag "${arg}". Usage: node scripts/check-prose.mjs [--root <dir>] [file ...]`,
      );
    } else {
      files.push(arg);
    }
  }
  return { repoRoot, files };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { repoRoot, files } = parseCliArgs(process.argv.slice(2));
    const result = checkProseFiles({ repoRoot, files: files.length > 0 ? files : null });
    if (result.violations.length > 0) {
      for (const v of result.violations) {
        process.stderr.write(`${v.file}:${v.line}: [${v.rule}] ${v.message}\n`);
      }
      process.stderr.write(
        `check-prose: ${result.violations.length} violation(s) across ${result.checkedCount} doc(s)\n`,
      );
      process.exit(1);
    }
    process.stdout.write(`prose: ok (${result.checkedCount} docs)\n`);
  } catch (err) {
    process.stderr.write(`check-prose: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(2);
  }
}
