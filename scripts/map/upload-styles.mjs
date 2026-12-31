#!/usr/bin/env node
/**
 * Rewrites `{origin}` placeholders in generated MapLibre style JSON files and uploads them
 * to the R2 bucket (`nyc-rentals-map` by default) via Wrangler.
 *
 * Usage:
 *   MAP_ORIGIN=https://nyc-rentals.laudebugs.me/map MAP_BUCKET=nyc-rentals-map node scripts/map/upload-styles.mjs --dry-run
 *   MAP_ORIGIN=http://localhost:5173/map node scripts/map/upload-styles.mjs --local [--persist-to <dir>]
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function parseArgs(argv) {
  const opts = {
    stylesDir: ".wrangler/r2/styles",
    origin: process.env.MAP_ORIGIN ?? "https://nyc-rentals.laudebugs.me/map",
    bucket: process.env.MAP_BUCKET ?? "nyc-rentals-map",
    dryRun: false,
    local: false,
    persistTo: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--styles-dir" && argv[i + 1]) {
      i += 1;
      opts.stylesDir = argv[i];
    } else if (argv[i] === "--persist-to" && argv[i + 1]) {
      i += 1;
      opts.persistTo = argv[i];
    } else if (argv[i] === "--dry-run") {
      opts.dryRun = true;
    } else if (argv[i] === "--local") {
      opts.local = true;
    }
  }
  return opts;
}

export function rewriteStyleOrigin(styleText, origin) {
  const normalized = origin.replace(/\/+$/, "");
  return styleText.replaceAll("{origin}", normalized);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const files = readdirSync(opts.stylesDir)
    .filter((name) => name.endsWith(".json"))
    .sort();
  if (files.length === 0) {
    throw new Error(`No style JSON files found in ${opts.stylesDir}. Run scripts/map/build-styles.py first.`);
  }

  const stageDir = mkdtempSync(join(tmpdir(), "nyc-rentals-styles-"));
  try {
    for (const file of files) {
      const raw = readFileSync(join(opts.stylesDir, file), "utf8");
      const rewritten = rewriteStyleOrigin(raw, opts.origin);
      const stagedPath = join(stageDir, file);
      writeFileSync(stagedPath, rewritten, "utf8");
      const targetKey = `${opts.bucket}/styles/${file}`;

      if (opts.dryRun) {
        console.log(`[dry-run] would upload ${targetKey} (${rewritten.length} bytes, origin=${opts.origin})`);
        continue;
      }

      const wranglerArgs = [
        "exec",
        "wrangler",
        "r2",
        "object",
        "put",
        targetKey,
        "--file",
        stagedPath,
        "--content-type",
        "application/json; charset=utf-8",
        opts.local ? "--local" : "--remote",
      ];
      if (opts.persistTo) {
        wranglerArgs.push("--persist-to", opts.persistTo);
      }
      execFileSync("pnpm", wranglerArgs, { stdio: "inherit" });
    }
  } finally {
    rmSync(stageDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
