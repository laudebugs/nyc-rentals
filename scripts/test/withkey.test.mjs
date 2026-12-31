// Run: node --test scripts/test/
// Runs the withkey helper exactly as docs/guidelines/stop-and-ask.md prints it, with the Keychain replaced by a stub.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const GUIDELINE = fileURLToPath(new URL("../../docs/guidelines/stop-and-ask.md", import.meta.url));

function withkeySource() {
  const text = readFileSync(GUIDELINE, "utf8");
  // The sh fenced block that contains "withkey() {"; the match never crosses a closing fence.
  const block = text.match(/```sh\n((?:(?!```)[\s\S])*?withkey\(\) \{(?:(?!```)[\s\S])*?)```/);
  assert.ok(block, "no sh block defining withkey() in the guideline");
  return block[1];
}

// `security find-generic-password -a "$USER" -s KEY -w` prints the key; the stub prints "secret-KEY".
const KEYCHAIN_STUB = 'security() { echo "secret-$5"; }';

function runWithkey(args) {
  const script = `${KEYCHAIN_STUB}\n${withkeySource()}\nwithkey ${args}`;
  return spawnSync("bash", ["-c", script], { encoding: "utf8" });
}

test("withkey passes the key to the command after --", () => {
  const r = runWithkey("DEMO_KEY -- printenv DEMO_KEY");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "secret-DEMO_KEY\n");
});

test("withkey without -- refuses and prints no key", () => {
  const r = runWithkey("DEMO_KEY");
  assert.notEqual(r.status, 0);
  assert.doesNotMatch(r.stdout + r.stderr, /secret-/);
  assert.match(r.stderr, /usage: withkey/);
});

test("withkey with -- but no command refuses and prints no key", () => {
  const r = runWithkey("DEMO_KEY --");
  assert.notEqual(r.status, 0);
  assert.doesNotMatch(r.stdout + r.stderr, /secret-/);
  assert.match(r.stderr, /usage: withkey/);
});
