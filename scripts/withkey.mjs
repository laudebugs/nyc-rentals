#!/usr/bin/env node
// Cross-OS per-command secret injector (zsh, bash, fish, PowerShell).
// Usage: node scripts/withkey.mjs [--backend <auto|keychain|secret-tool|pass|op|wincred>] [--user <name>] [--vault <name>] KEY [KEY ...] -- <cmd> [args...]
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const VALID_KEY_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const FORBIDDEN_KEY_NAMES = new Set(["__proto__", "constructor", "prototype"]);
const VALID_VAULT_NAME = /^(?!-)[A-Za-z0-9 ._+-]+$/;
const VALID_USER_NAME = /^(?!-)[^\x00-\x1f\x7f]+$/;
const VALID_BACKENDS = new Set(["auto", "keychain", "secret-tool", "pass", "op", "wincred"]);

const PLATFORM_BACKENDS = {
  darwin: [
    ["keychain", "security"],
    ["op", "op"],
    ["pass", "pass"],
  ],
  win32: [
    ["wincred", "pwsh"],
    ["wincred", "powershell.exe"],
    ["op", "op"],
  ],
};

const DEFAULT_LINUX_BACKENDS = [
  ["secret-tool", "secret-tool"],
  ["pass", "pass"],
  ["op", "op"],
];

const USAGE =
  "usage: node scripts/withkey.mjs [--backend <auto|keychain|secret-tool|pass|op|wincred>] [--user <name>] [--vault <name>] KEY [KEY ...] -- <cmd> [args...]";

function redactValues(text, secrets) {
  let out = String(text ?? "");
  // Redact longest secrets first so overlapping prefixes never leave a secret's tail exposed.
  const ordered = [...secrets].filter((v) => v && v.length >= 2).sort((a, b) => b.length - a.length);
  for (const val of ordered) {
    out = out.split(val).join("[REDACTED]");
  }
  return out;
}

export function parseWithkeyArgs(argv) {
  let backend = "auto";
  let user = null;
  let vault = "Private";
  const keys = [];
  let command = null;
  let commandArgs = [];

  let i = 0;
  while (i < argv.length) {
    const arg = argv[i];
    if (arg === "--") {
      if (i + 1 >= argv.length) {
        return { ok: false, exitCode: 2, error: `missing command after --\n${USAGE}` };
      }
      command = argv[i + 1];
      commandArgs = argv.slice(i + 2);
      break;
    }
    if (arg === "--backend") {
      if (i + 1 >= argv.length) {
        return { ok: false, exitCode: 2, error: `missing value for --backend\n${USAGE}` };
      }
      backend = argv[i + 1];
      if (!VALID_BACKENDS.has(backend)) {
        return {
          ok: false,
          exitCode: 2,
          error: `unknown backend "${backend}" (expected one of: ${[...VALID_BACKENDS].join(", ")})`,
        };
      }
      i += 2;
      continue;
    }
    if (arg === "--user") {
      const next = argv[i + 1]?.trim();
      if (!next || !VALID_USER_NAME.test(next)) {
        return { ok: false, exitCode: 2, error: `invalid value for --user\n${USAGE}` };
      }
      user = next;
      i += 2;
      continue;
    }
    if (arg === "--vault") {
      const next = argv[i + 1]?.trim();
      if (!next || !VALID_VAULT_NAME.test(next)) {
        return {
          ok: false,
          exitCode: 2,
          error: `invalid value for --vault (disallows /, \\, ?, #, control chars, or leading -)\n${USAGE}`,
        };
      }
      vault = next;
      i += 2;
      continue;
    }
    if (arg.startsWith("-")) {
      return { ok: false, exitCode: 2, error: `unknown option "${arg}"\n${USAGE}` };
    }
    if (!VALID_KEY_NAME.test(arg) || FORBIDDEN_KEY_NAMES.has(arg)) {
      return {
        ok: false,
        exitCode: 2,
        error: `invalid key name "${arg}" (must match ${VALID_KEY_NAME.source})`,
      };
    }
    keys.push(arg);
    i += 1;
  }

  if (command === null) {
    return { ok: false, exitCode: 2, error: `missing "-- <cmd>" separator\n${USAGE}` };
  }
  if (keys.length === 0) {
    return { ok: false, exitCode: 2, error: `at least one KEY is required before --\n${USAGE}` };
  }
  return { ok: true, backend, user, vault, keys, command, commandArgs };
}

function defaultCommandExists(binary, spawnFn = spawnSync, platform = process.platform) {
  const probe = platform === "win32" ? "where" : "which";
  const res = spawnFn(probe, [binary], { encoding: "utf8", shell: false, stdio: "pipe" });
  return res.status === 0;
}

export function resolveBackend({
  requested = "auto",
  platform = process.platform,
  commandExists = defaultCommandExists,
} = {}) {
  if (requested !== "auto") {
    return { ok: true, backend: requested };
  }
  const order = PLATFORM_BACKENDS[platform] ?? DEFAULT_LINUX_BACKENDS;
  for (const [name, bin] of order) {
    if (commandExists(bin)) {
      return { ok: true, backend: name };
    }
  }
  return {
    ok: false,
    error: `no supported secret backend found for platform "${platform}" (pass --backend explicitly)`,
  };
}

// Reads standard Windows Credential Manager generic credentials (CRED_TYPE_GENERIC = 1)
// via advapi32.dll CredReadW, compatible with both PowerShell 5.1 and PowerShell 7+ (pwsh).
const WINCRED_PS_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "$code = @'",
  "using System;",
  "using System.Runtime.InteropServices;",
  "using System.Text;",
  "public static class WinCredReader {",
  "  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]",
  "  struct CREDENTIAL { public uint Flags; public uint Type; public string TargetName; public string Comment; public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten; public uint CredentialBlobSize; public IntPtr CredentialBlob; public uint Persist; public uint AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName; }",
  '  [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]',
  "  static extern bool CredRead(string target, uint type, int reservedFlag, out IntPtr credentialPtr);",
  '  [DllImport("advapi32.dll", SetLastError = true)]',
  "  static extern void CredFree(IntPtr cred);",
  "  public static string ReadGeneric(string target) {",
  "    IntPtr ptr;",
  "    if (!CredRead(target, 1, 0, out ptr)) return null;",
  "    try {",
  "      var cred = (CREDENTIAL)Marshal.PtrToStructure(ptr, typeof(CREDENTIAL));",
  "      if (cred.CredentialBlob == IntPtr.Zero || cred.CredentialBlobSize == 0) return string.Empty;",
  "      var bytes = new byte[cred.CredentialBlobSize];",
  "      Marshal.Copy(cred.CredentialBlob, bytes, 0, bytes.Length);",
  "      return Encoding.Unicode.GetString(bytes);",
  "    } finally { CredFree(ptr); }",
  "  }",
  "}",
  "'@",
  "Add-Type -TypeDefinition $code | Out-Null",
  "$secret = [WinCredReader]::ReadGeneric($env:WITHKEY_WINCRED_TARGET)",
  "if ($null -eq $secret) { Write-Error 'credential not found'; exit 1 }",
  "[Console]::Out.Write($secret)",
].join("\n");

function buildBackendCommand(backend, key, { user, vault, platform, commandExists }) {
  switch (backend) {
    case "keychain":
      return {
        binary: "security",
        args: ["find-generic-password", "-a", user, "-s", key, "-w"],
      };
    case "secret-tool":
      return {
        binary: "secret-tool",
        args: ["lookup", "--", "service", key, "account", user],
      };
    case "pass":
      return {
        binary: "pass",
        args: ["show", key],
      };
    case "op":
      return {
        binary: "op",
        args: ["read", `op://${vault}/${key}/credential`],
      };
    case "wincred": {
      const shellBin =
        platform === "win32" && !commandExists("pwsh") ? "powershell.exe" : "pwsh";
      return {
        binary: shellBin,
        args: ["-NoProfile", "-NonInteractive", "-Command", WINCRED_PS_SCRIPT],
        extraEnv: { WITHKEY_WINCRED_TARGET: key },
      };
    }
    default:
      throw new Error(`Unsupported backend: ${backend}`);
  }
}

export function fetchSecret({
  backend,
  key,
  user,
  vault = "Private",
  platform = process.platform,
  env = process.env,
  spawnFn = spawnSync,
  commandExists = (bin) => defaultCommandExists(bin, spawnFn, platform),
}) {
  const cmd = buildBackendCommand(backend, key, { user, vault, platform, commandExists });
  const res = spawnFn(cmd.binary, cmd.args, {
    encoding: "utf8",
    shell: false,
    stdio: ["ignore", "pipe", "pipe"],
    env: cmd.extraEnv ? { ...env, ...cmd.extraEnv } : env,
  });

  if (res.error) {
    return {
      ok: false,
      error: `backend "${backend}" failed to run "${cmd.binary}" for key "${key}": ${res.error.message}`,
    };
  }
  if (res.status !== 0) {
    return {
      ok: false,
      error: `backend "${backend}" could not retrieve key "${key}" (exit ${res.status ?? "unknown"})`,
    };
  }
  const raw = String(res.stdout ?? "");
  // password-store puts the secret on line 1 and optional key:value metadata on subsequent lines.
  const secret = backend === "pass" ? raw.split(/\r?\n/)[0] ?? "" : raw.replace(/\r?\n$/, "");
  if (secret.length === 0) {
    return { ok: false, error: `backend "${backend}" returned an empty secret for key "${key}"` };
  }
  return { ok: true, value: secret };
}

export function runWithkey(argv, deps = {}) {
  const platform = deps.platform ?? process.platform;
  const env = deps.env ?? process.env;
  const spawnFn = deps.spawnFn ?? spawnSync;
  const commandExists = deps.commandExists ?? ((bin) => defaultCommandExists(bin, spawnFn, platform));
  const writeStderr = deps.writeStderr ?? ((msg) => process.stderr.write(msg));

  const parsed = parseWithkeyArgs(argv);
  if (!parsed.ok) {
    writeStderr(`withkey: ${parsed.error}\n`);
    return parsed.exitCode;
  }

  const resolved = resolveBackend({ requested: parsed.backend, platform, commandExists });
  if (!resolved.ok) {
    writeStderr(`withkey: ${resolved.error}\n`);
    return 1;
  }

  const rawUser = (parsed.user ?? env.USER ?? env.USERNAME ?? "owner").trim();
  if (!VALID_USER_NAME.test(rawUser)) {
    writeStderr(`withkey: invalid account user "${rawUser}"\n`);
    return 2;
  }

  const injected = Object.create(null);
  const secretValues = [];

  for (const key of parsed.keys) {
    const fetched = fetchSecret({
      backend: resolved.backend,
      key,
      user: rawUser,
      vault: parsed.vault,
      platform,
      env,
      spawnFn,
      commandExists,
    });
    if (!fetched.ok) {
      writeStderr(`withkey: ${redactValues(fetched.error, secretValues)}\n`);
      return 1;
    }
    injected[key] = fetched.value;
    secretValues.push(fetched.value);
  }

  // Execute with shell: false so secrets with spaces, quotes, or metacharacters are never shell-expanded.
  const child = spawnFn(parsed.command, parsed.commandArgs, {
    stdio: deps.childStdio ?? "inherit",
    shell: false,
    env: { ...env, ...injected },
  });

  if (child.error) {
    writeStderr(
      `withkey: failed to launch "${parsed.command}": ${redactValues(child.error.message, secretValues)}\n`,
    );
    return 127;
  }
  return child.status ?? 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(runWithkey(process.argv.slice(2)));
}
