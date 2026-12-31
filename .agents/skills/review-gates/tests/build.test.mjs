import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildGateStudio, safeJsonForScript } from "../build.mjs";

test("safeJsonForScript escapes script-closing tags", () => {
  const encoded = safeJsonForScript({ note: "</script><img src=x>" });
  assert.ok(!encoded.includes("</script>"));
  assert.ok(encoded.includes("\\u003c/script\\u003e"));
});

test("buildGateStudio refuses non-.html output paths", () => {
  assert.throws(() => buildGateStudio({ outPath: "/tmp/not-html.txt" }), /\.html/);
});

test("buildGateStudio creates missing folder and embeds policy, ledger, enums, and docs gates", () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "gate-studio-test-"));
  try {
    const outPath = join(tempRoot, "nested", "gate-studio.html");
    const written = buildGateStudio({ outPath });
    const html = readFileSync(written, "utf8");
    assert.match(html, /Gate Studio/);
    assert.match(html, /data-theme="auto"/);
    assert.match(html, /data-density="verbose"/);
    const ledgerLines = readFileSync(new URL("../../../../decisions-ledger.jsonl", import.meta.url), "utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    if (ledgerLines.length > 0) {
      const firstEntry = JSON.parse(ledgerLines[0]);
      assert.ok(html.includes(firstEntry.id), `expected studio HTML to embed ledger entry ${firstEntry.id}`);
    }
    assert.match(html, /strict-bundles/);
    assert.match(html, /Require accessibility scan/);
    assert.match(html, /Defer/);
    assert.match(html, /docs\/guidelines\/stop-and-ask\.md/);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("buildGateStudio fails loudly when decisions-ledger.jsonl is malformed", () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "gate-studio-bad-"));
  try {
    writeFileSync(join(tempRoot, "project-policy.json"), "{}");
    writeFileSync(join(tempRoot, "decisions-ledger.jsonl"), "not-json\n");
    assert.throws(
      () => buildGateStudio({ repoRoot: tempRoot, outPath: join(tempRoot, "out.html") }),
      /invalid decisions-ledger\.jsonl/,
    );
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("buildGateStudio embeds UP NEXT proximity metadata against an isolated fixture repo", () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "custom-repo-"));
  try {
    const samplePolicy = JSON.parse(readFileSync(new URL("../../../../project-policy.json", import.meta.url), "utf8"));
    writeFileSync(join(tempRoot, "project-policy.json"), JSON.stringify(samplePolicy));
    mkdirSync(join(tempRoot, "docs/todos/ready"), { recursive: true });
    writeFileSync(join(tempRoot, "docs/todos/ready/T1-first.md"), "# T1: First\n| Status | `ready` |\n| Depends on | None |\n");
    writeFileSync(
      join(tempRoot, "decisions-ledger.jsonl"),
      JSON.stringify({
        id: "DEC-FX1",
        decision: "Check after T1",
        trigger: { type: "todo_done", todoId: "T1" },
        action: "Verify T1 output",
        status: "pending",
      }) + "\n",
    );
    const outPath = join(tempRoot, "studio.html");
    const written = buildGateStudio({ repoRoot: tempRoot, outPath });
    const html = readFileSync(written, "utf8");
    assert.ok(!html.includes("laudebugs/scaffold"));
    assert.match(html, /custom-repo-/);
    assert.match(html, /"horizon":"up_next"/);
    assert.match(html, /1 todo away \(T1 ready\)/);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

const SRGB_LINEAR_THRESHOLD = 0.04045;

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function parseCssColor(value) {
  const trimmed = value.trim();
  const hex = trimmed.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  const rgba = trimmed.match(
    /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([0-9.]+)\s*)?\)$/i,
  );
  if (!rgba) {
    throw new Error(`Unsupported CSS color: ${value}`);
  }
  return {
    r: Number(rgba[1]),
    g: Number(rgba[2]),
    b: Number(rgba[3]),
    a: rgba[4] !== undefined ? Number(rgba[4]) : 1,
  };
}

function compositeOver(fg, bg) {
  const a = fg.a;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
}

function relativeLuminance({ r, g, b }) {
  const linear = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= SRGB_LINEAR_THRESHOLD ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(c1, c2) {
  assert.equal(c1.a, 1, "contrastRatio requires opaque foreground color (composite first)");
  assert.equal(c2.a, 1, "contrastRatio requires opaque background color (composite first)");
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function assertContrast(label, fg, bg, minRatio) {
  const ratio = contrastRatio(fg, bg);
  assert.ok(ratio >= minRatio, `${label} contrast ${ratio.toFixed(2)}:1 < ${minRatio}:1`);
}

function extractAtRuleBlock(css, atRulePrefix) {
  const start = css.indexOf(atRulePrefix);
  assert.notEqual(start, -1, `expected CSS at-rule starting with ${atRulePrefix}`);
  const openBrace = css.indexOf("{", start + atRulePrefix.length);
  assert.notEqual(openBrace, -1, `expected opening brace for ${atRulePrefix}`);
  let depth = 1;
  for (let i = openBrace + 1; i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    else if (css[i] === "}") depth -= 1;
    if (depth === 0) return css.slice(openBrace + 1, i);
  }
  assert.fail(`unbalanced braces in at-rule ${atRulePrefix}`);
}

function extractRuleVars(cssSection, selectorPattern) {
  const ruleRe = new RegExp(`(?:^|[}\\s])${selectorPattern.source}\\s*\\{([^{}]*)\\}`);
  const match = cssSection.match(ruleRe);
  assert.ok(match, `expected CSS rule matching ${selectorPattern}`);
  const vars = {};
  for (const m of match[1].matchAll(/(--glass-[a-z-]+)\s*:\s*([^;]+);/g)) {
    vars[m[1]] = m[2].trim();
  }
  return vars;
}

function readLiquidGlassCss() {
  return stripCssComments(
    readFileSync(new URL("../templates/liquid-glass.css", import.meta.url), "utf8"),
  );
}

function extractBaseThemes(css) {
  const fallbackStart = css.indexOf("@media (prefers-reduced-transparency: reduce)");
  assert.notEqual(fallbackStart, -1, "must define prefers-reduced-transparency: reduce media query");
  const baseSection = css.slice(0, fallbackStart);
  const light = extractRuleVars(baseSection, /:root,\s*\[data-theme="light"\]/);
  const dark = extractRuleVars(baseSection, /\[data-theme="dark"\]/);
  const autoDarkBlock = extractAtRuleBlock(baseSection, "@media (prefers-color-scheme: dark)");
  const autoDark = extractRuleVars(
    autoDarkBlock,
    /:root:not\(\[data-theme="light"\]\):not\(\[data-theme="dark"\]\)/,
  );
  return { light, dark, autoDark };
}

test("liquid-glass.css meets WCAG AA contrast (>=4.5:1 text, >=3:1 borders & focus) in Light, Dark, and Auto-dark modes", () => {
  const css = readLiquidGlassCss();
  const { light, dark, autoDark } = extractBaseThemes(css);
  assert.deepEqual(autoDark, dark, "prefers-color-scheme: dark tokens must match [data-theme=dark]");
  assert.match(css, /\.glass-panel:focus-visible\b/);
  assert.match(css, /\.glass-floating:focus-visible\b/);

  for (const [label, vars] of [
    ["light", light],
    ["dark", dark],
  ]) {
    for (const token of [
      "--glass-surface",
      "--glass-surface-strong",
      "--glass-blur",
      "--glass-border-specular",
      "--glass-shadow-float",
    ]) {
      assert.ok(vars[token], `${label} theme must define ${token}`);
    }
    const bg = parseCssColor(vars["--glass-bg"]);
    assert.equal(bg.a, 1, `${label} --glass-bg must be opaque`);

    for (const surfaceToken of ["--glass-surface", "--glass-surface-strong"]) {
      const surface = compositeOver(parseCssColor(vars[surfaceToken]), bg);
      const text = compositeOver(parseCssColor(vars["--glass-text"]), surface);
      const muted = compositeOver(parseCssColor(vars["--glass-text-muted"]), surface);
      const border = compositeOver(parseCssColor(vars["--glass-border-specular"]), surface);
      const focus = compositeOver(parseCssColor(vars["--glass-focus"]), surface);

      assertContrast(`${label} text on ${surfaceToken}`, text, surface, 4.5);
      assertContrast(`${label} muted text on ${surfaceToken}`, muted, surface, 4.5);
      assertContrast(`${label} specular border on ${surfaceToken}`, border, surface, 3.0);
      assertContrast(`${label} focus ring on ${surfaceToken}`, focus, surface, 3.0);
    }
  }
});

function assertOpaqueFallbackBlock(label, fallbackBlock, baseThemes) {
  const lightFallback = extractRuleVars(fallbackBlock, /:root,\s*\[data-theme="light"\]/);
  const darkFallback = extractRuleVars(fallbackBlock, /\[data-theme="dark"\]/);
  const autoDarkNested = extractAtRuleBlock(fallbackBlock, "@media (prefers-color-scheme: dark)");
  const autoDarkFallback = extractRuleVars(
    autoDarkNested,
    /:root:not\(\[data-theme="light"\]\):not\(\[data-theme="dark"\]\)/,
  );
  assert.deepEqual(
    autoDarkFallback,
    darkFallback,
    `${label} auto-dark fallback must match [data-theme=dark]`,
  );

  for (const [themeName, fallbackVars, baseVars] of [
    ["light", lightFallback, baseThemes.light],
    ["dark", darkFallback, baseThemes.dark],
  ]) {
    assert.equal(fallbackVars["--glass-blur"], "none", `${label} ${themeName} must set --glass-blur: none`);
    const border = parseCssColor(fallbackVars["--glass-border-specular"]);
    assert.equal(border.a, 1, `${label} ${themeName} --glass-border-specular must be opaque`);

    for (const surfaceToken of ["--glass-surface", "--glass-surface-strong"]) {
      const surface = parseCssColor(fallbackVars[surfaceToken]);
      assert.equal(surface.a, 1, `${label} ${themeName} ${surfaceToken} must be opaque`);
      const text = compositeOver(parseCssColor(baseVars["--glass-text"]), surface);
      const muted = compositeOver(parseCssColor(baseVars["--glass-text-muted"]), surface);
      const focus = compositeOver(parseCssColor(baseVars["--glass-focus"]), surface);

      assertContrast(`${label} ${themeName} text on ${surfaceToken}`, text, surface, 4.5);
      assertContrast(`${label} ${themeName} muted text on ${surfaceToken}`, muted, surface, 4.5);
      assertContrast(`${label} ${themeName} specular border on ${surfaceToken}`, border, surface, 3.0);
      assertContrast(`${label} ${themeName} focus ring on ${surfaceToken}`, focus, surface, 3.0);
    }
  }
}

test("liquid-glass.css switches to opaque surfaces and disables blur under prefers-reduced-transparency and @supports not", () => {
  const css = readLiquidGlassCss();
  const baseThemes = extractBaseThemes(css);

  const reducedBlock = extractAtRuleBlock(css, "@media (prefers-reduced-transparency: reduce)");
  assert.match(reducedBlock, /(?:^|[;\s{])backdrop-filter:\s*none;/m);
  assert.match(reducedBlock, /(?:^|[;\s{])-webkit-backdrop-filter:\s*none;/m);
  assertOpaqueFallbackBlock("reduced-transparency", reducedBlock, baseThemes);

  const supportsNotBlock = extractAtRuleBlock(
    css,
    "@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))",
  );
  assertOpaqueFallbackBlock("supports-not", supportsNotBlock, baseThemes);
});

test("pwa-checklist.md covers manifest, icons, safe offline caching, and installability", () => {
  const md = readFileSync(new URL("../templates/pwa-checklist.md", import.meta.url), "utf8");
  assert.match(md, /manifest\.webmanifest/);
  assert.match(md, /192x192/);
  assert.match(md, /512x512/);
  assert.match(md, /maskable/);
  assert.match(md, /Never cache authenticated API responses/i);
  assert.match(md, /prefers-reduced-transparency:\s*reduce/);
});
