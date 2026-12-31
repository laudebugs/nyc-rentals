#!/usr/bin/env node
/**
 * Validates every platform folder under sites/<slug>/ when a sites/ directory exists:
 * checks required 8-file atlas completeness, valid OpenAPI 3.0.x JSON, valid tokens JSON,
 * and zero leaked session cookies or bearer tokens.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SITES_DIR = path.join(ROOT, "sites");
const REQUIRED_FILES = [
  "README.md",
  "01-architecture.md",
  "02-api-endpoints.md",
  "03-ui-kit.md",
  "04-app-blueprint.md",
  "openapi.json",
  "tokens.json",
  "fact-check.md",
];
const SECRET_RE =
  /(_abck=[A-Za-z0-9~+/=_-]{20,}|bm_sz=[A-Za-z0-9~+/=_-]{20,}|ITXSESSIONID=[A-Za-z0-9]{12,}|Bearer\s+[A-Za-z0-9._-]{20,}|cfast_[A-Za-z0-9_-]{10,})/i;

let errors = 0;
function fail(msg) {
  console.error("FAIL:", msg);
  errors += 1;
}

if (!fs.existsSync(SITES_DIR)) {
  console.log("check-sites: no sites/ directory (skipped)");
  process.exit(0);
}

const slugs = fs
  .readdirSync(SITES_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

for (const slug of slugs) {
  const dir = path.join(SITES_DIR, slug);
  for (const file of REQUIRED_FILES) {
    const full = path.join(dir, file);
    if (!fs.existsSync(full)) {
      fail(`${slug}: missing required file ${file}`);
      continue;
    }
    const text = fs.readFileSync(full, "utf8");
    if (!text.trim()) {
      fail(`${slug}/${file}: file is empty`);
    }
    const secretHit = text.match(SECRET_RE);
    if (secretHit) {
      fail(
        `${slug}/${file}: potential leaked session/cookie token detected (${secretHit[0].slice(0, 18)}...)`,
      );
    }
    if (file === "openapi.json") {
      try {
        const spec = JSON.parse(text);
        if (!String(spec.openapi || "").startsWith("3.0.")) {
          fail(`${slug}/openapi.json: expected openapi 3.0.x`);
        }
        if (!spec.info?.title || !spec.paths || typeof spec.paths !== "object") {
          fail(`${slug}/openapi.json: missing info.title or paths`);
        }
      } catch (e) {
        fail(`${slug}/openapi.json: invalid JSON (${e.message})`);
      }
    }
    if (file === "tokens.json") {
      try {
        const tok = JSON.parse(text);
        if ((!tok.retailer && !tok.site) || !tok.colors || !tok.typography) {
          fail(`${slug}/tokens.json: missing retailer/site, colors, or typography`);
        }
      } catch (e) {
        fail(`${slug}/tokens.json: invalid JSON (${e.message})`);
      }
    }
  }
}

if (errors > 0) {
  console.error(`check-sites: ${errors} error(s) across ${slugs.length} site(s)`);
  process.exit(1);
}
console.log(`check-sites: ok (${slugs.length} site(s) validated: ${slugs.join(", ") || "none"})`);
