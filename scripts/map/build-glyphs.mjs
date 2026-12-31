#!/usr/bin/env node
/**
 * Generates MapLibre SDF glyph PBF ranges (0-255 .. 65280-65535) from OTF/TTF font files
 * using `fontnik`. Font files must carry an open licence (e.g. Inter Tight, OFL-1.1).
 *
 * Usage:
 *   node scripts/map/build-glyphs.mjs --font "Inter Tight Regular:/path/to/InterTight-Regular.ttf" --out-dir .wrangler/r2/fonts
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const GLYPH_RANGE_SIZE = 256;
const TOTAL_GLYPH_RANGES = 256;

function parseArgs(argv) {
  const opts = { fonts: [], outDir: ".wrangler/r2/fonts" };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--font" && argv[i + 1]) {
      i += 1;
      const sep = argv[i].indexOf(":");
      if (sep === -1) throw new Error(`Expected --font "Font Name:/path/to/font.ttf", got: ${argv[i]}`);
      opts.fonts.push({ name: argv[i].slice(0, sep).trim(), path: argv[i].slice(sep + 1).trim() });
    } else if (argv[i] === "--out-dir" && argv[i + 1]) {
      i += 1;
      opts.outDir = argv[i];
    }
  }
  return opts;
}

function loadRange(fontnik, fontBuffer, start, end) {
  return new Promise((resolveRange, rejectRange) => {
    fontnik.range({ font: fontBuffer, start, end }, (err, data) => {
      if (err) rejectRange(err);
      else resolveRange(data);
    });
  });
}

async function generateFontGlyphs(fontnik, fontSpec, outDir) {
  const fontBuffer = readFileSync(fontSpec.path);
  const targetDir = join(outDir, fontSpec.name);
  mkdirSync(targetDir, { recursive: true });

  for (let i = 0; i < TOTAL_GLYPH_RANGES; i += 1) {
    const start = i * GLYPH_RANGE_SIZE;
    const end = start + GLYPH_RANGE_SIZE - 1;
    const pbf = await loadRange(fontnik, fontBuffer, start, end);
    writeFileSync(join(targetDir, `${start}-${end}.pbf`), pbf);
  }
  return TOTAL_GLYPH_RANGES;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.fonts.length === 0) {
    console.error(
      'Usage: node scripts/map/build-glyphs.mjs --font "Inter Tight Regular:/path/to/font.ttf" [--out-dir <dir>]',
    );
    process.exit(1);
  }

  let fontnik;
  try {
    const mod = await import("fontnik");
    fontnik = mod.default ?? mod;
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error(
      `Failed to load optional native tool \`fontnik\` (${detail}). Install it in a separate tooling directory before generating glyph PBFs.`,
    );
    process.exit(1);
  }

  for (const fontSpec of opts.fonts) {
    const count = await generateFontGlyphs(fontnik, fontSpec, opts.outDir);
    console.log(`Generated ${count} glyph PBF ranges for "${fontSpec.name}" in ${join(opts.outDir, fontSpec.name)}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
