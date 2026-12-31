// Run: node --test scripts/test/withkey-cross-os.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchSecret, parseWithkeyArgs, resolveBackend, runWithkey } from "../withkey.mjs";

test("parseWithkeyArgs rejects missing -- separator with exit 2", () => {
  const res = parseWithkeyArgs(["API_KEY"]);
  assert.equal(res.ok, false);
  assert.equal(res.exitCode, 2);
  assert.match(res.error, /-- <cmd>/);
});

test("parseWithkeyArgs rejects missing command, invalid keys, and unsafe --vault/--user values", () => {
  assert.equal(parseWithkeyArgs(["API_KEY", "--"]).exitCode, 2);
  assert.equal(parseWithkeyArgs(["BAD-KEY", "--", "echo", "hi"]).exitCode, 2);
  assert.equal(parseWithkeyArgs(["__proto__", "--", "echo", "hi"]).exitCode, 2);
  assert.equal(parseWithkeyArgs(["--vault", "../other/item", "API_KEY", "--", "echo"]).exitCode, 2);
  assert.equal(parseWithkeyArgs(["--user", "--flag", "API_KEY", "--", "echo"]).exitCode, 2);
});

test("resolveBackend auto-detects OS backends and errors when none is available", () => {
  assert.deepEqual(
    resolveBackend({ platform: "darwin", commandExists: (b) => b === "security" }),
    { ok: true, backend: "keychain" },
  );
  assert.deepEqual(
    resolveBackend({ platform: "linux", commandExists: (b) => b === "secret-tool" }),
    { ok: true, backend: "secret-tool" },
  );
  assert.deepEqual(
    resolveBackend({ platform: "linux", commandExists: (b) => b === "pass" }),
    { ok: true, backend: "pass" },
  );
  assert.deepEqual(
    resolveBackend({ platform: "win32", commandExists: (b) => b === "pwsh" }),
    { ok: true, backend: "wincred" },
  );
  const missing = resolveBackend({ platform: "linux", commandExists: () => false });
  assert.equal(missing.ok, false);
  assert.match(missing.error, /no supported secret backend/);
});

test("fetchSecret invokes every backend adapter with exact binaries, args, and shell:false", () => {
  const calls = [];
  const fakeSpawn = (bin, args, opts) => {
    calls.push({ bin, args, shell: opts.shell, env: opts.env });
    const stdout = bin === "pass" ? "first-line-secret\nmeta: ignored\n" : "val-123\n";
    return { status: 0, stdout, stderr: "" };
  };

  for (const backend of ["keychain", "secret-tool", "pass", "op", "wincred"]) {
    const res = fetchSecret({
      backend,
      key: "OPENAI_API_KEY",
      user: "alice",
      vault: "Work",
      platform: backend === "wincred" ? "win32" : "linux",
      env: { PATH: "/usr/bin" },
      spawnFn: fakeSpawn,
    });
    assert.equal(res.ok, true, `expected ${backend} to succeed`);
    assert.equal(res.value, backend === "pass" ? "first-line-secret" : "val-123");
  }

  assert.equal(calls[0].bin, "security");
  assert.deepEqual(calls[0].args, ["find-generic-password", "-a", "alice", "-s", "OPENAI_API_KEY", "-w"]);
  assert.equal(calls[1].bin, "secret-tool");
  assert.deepEqual(calls[1].args, ["lookup", "--", "service", "OPENAI_API_KEY", "account", "alice"]);
  assert.equal(calls[2].bin, "pass");
  assert.deepEqual(calls[2].args, ["show", "OPENAI_API_KEY"]);
  assert.equal(calls[3].bin, "op");
  assert.deepEqual(calls[3].args, ["read", "op://Work/OPENAI_API_KEY/credential"]);

  // wincred probes `where pwsh` through injected spawnFn (no real host shell-out), then invokes pwsh with CredReadW.
  const winCall = calls[calls.length - 1];
  assert.equal(winCall.bin, "pwsh");
  assert.equal(winCall.env.WITHKEY_WINCRED_TARGET, "OPENAI_API_KEY");
  assert.match(winCall.args.join(" "), /CredReadW/);
  assert.ok(!winCall.args.join(" ").includes("OPENAI_API_KEY"));
  assert.ok(calls.every((c) => c.shell === false));
});

test("runWithkey injects secrets with spaces, quotes, and shell metacharacters safely", () => {
  const trickySecret = `s3cr3t "with spaces" 'quotes' $(whoami) ; echo pwn`;
  let childCall = null;
  let stderrBuf = "";

  const spawnFn = (bin, args, opts) => {
    if (bin === "security") {
      return { status: 0, stdout: `${trickySecret}\n`, stderr: "" };
    }
    childCall = { bin, args, opts };
    return { status: 0 };
  };

  const exitCode = runWithkey(["--backend", "keychain", "DEMO_TOKEN", "--", "node", "app.js"], {
    platform: "darwin",
    env: { USER: "alice", PATH: "/usr/bin" },
    spawnFn,
    writeStderr: (s) => {
      stderrBuf += s;
    },
  });

  assert.equal(exitCode, 0);
  assert.equal(stderrBuf, "");
  assert.ok(childCall);
  assert.equal(childCall.opts.shell, false);
  assert.equal(childCall.opts.env.DEMO_TOKEN, trickySecret);
});

test("runWithkey never calls backend or leaks secrets when -- is omitted", () => {
  let spawnCalls = 0;
  let stderrBuf = "";
  const code = runWithkey(["SECRET_KEY"], {
    spawnFn: () => {
      spawnCalls += 1;
      return { status: 0, stdout: "LEAKME\n" };
    },
    writeStderr: (s) => {
      stderrBuf += s;
    },
  });
  assert.equal(code, 2);
  assert.equal(spawnCalls, 0);
  assert.doesNotMatch(stderrBuf, /LEAKME/);
});

test("runWithkey redacts overlapping secrets longest-first on child launch or 2nd-key failure", () => {
  let stderrBuf = "";
  const code = runWithkey(["--backend", "op", "SHORT_KEY", "LONG_KEY", "--", "missing-bin"], {
    env: { PATH: "/usr/bin" },
    spawnFn: (bin, args) => {
      if (bin === "op" && args[1].includes("SHORT_KEY")) {
        return { status: 0, stdout: "tok\n" };
      }
      if (bin === "op" && args[1].includes("LONG_KEY")) {
        return { status: 0, stdout: "tok-suffix-secret\n" };
      }
      return { error: new Error("failed with tok-suffix-secret and tok") };
    },
    writeStderr: (s) => {
      stderrBuf += s;
    },
  });
  assert.equal(code, 127);
  assert.doesNotMatch(stderrBuf, /tok-suffix-secret/);
  assert.doesNotMatch(stderrBuf, /suffix-secret/);
  assert.match(stderrBuf, /\[REDACTED\]/);
});
