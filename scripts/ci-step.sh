#!/usr/bin/env bash
# Reusable pipeline step wrapper with collapsible GitHub Actions log groups,
# verbosity switching (concise | verbose | debug), phase timings, and step summaries.
# Usage: scripts/ci-step.sh "<step-title>" <command> [args...]
set -euo pipefail

FAILURE_TAIL_LINES=40

if [ "$#" -lt 2 ]; then
  echo "usage: scripts/ci-step.sh <step-title> <command> [args...]" >&2
  exit 2
fi

title="$1"
shift

resolve_verbosity() {
  if [ "${RUNNER_DEBUG:-0}" = "1" ]; then
    printf 'debug'
    return
  fi
  if [ -n "${CI_LOG_VERBOSITY:-}" ]; then
    printf '%s' "$CI_LOG_VERBOSITY"
    return
  fi
  if [ -f "project-policy.json" ] && command -v node >/dev/null 2>&1; then
    local from_policy
    from_policy="$(node -e 'const fs=require("node:fs"); try { const p=JSON.parse(fs.readFileSync("project-policy.json","utf8")); process.stdout.write(String(p?.ci?.logVerbosity || "")); } catch {}' 2>/dev/null || true)"
    if [ -n "$from_policy" ]; then
      printf '%s' "$from_policy"
      return
    fi
  fi
  printf 'concise'
}

verbosity="$(resolve_verbosity)"
case "$verbosity" in
  concise|verbose|debug) ;;
  *)
    echo "ci-step: invalid verbosity '$verbosity' (expected concise, verbose, or debug)" >&2
    exit 2
    ;;
esac

# Strip line breaks and percent-encode workflow-command delimiters to prevent command injection.
sanitize_cmd_value() {
  local s="$1"
  s="${s//$'\r'/ }"
  s="${s//$'\n'/ }"
  s="${s//%/%25}"
  printf '%s' "$s"
}

sanitize_cmd_prop() {
  local s
  s="$(sanitize_cmd_value "$1")"
  s="${s//:/%3A}"
  s="${s//,/%2C}"
  printf '%s' "$s"
}

sanitize_md_cell() {
  printf '%s' "$1" | tr '\r\n|' '   '
}

append_summary() {
  local rc="$1"
  local elapsed="$2"
  if [ -z "${GITHUB_STEP_SUMMARY:-}" ]; then
    return
  fi
  local status_icon="✅ pass"
  if [ "$rc" -ne 0 ]; then
    status_icon="❌ fail (exit ${rc})"
  fi
  if [ ! -f "$GITHUB_STEP_SUMMARY" ] || ! grep -q '^### Pipeline Steps$' "$GITHUB_STEP_SUMMARY" 2>/dev/null; then
    {
      echo "### Pipeline Steps"
      echo ""
      echo "| Step | Status | Duration | Verbosity |"
      echo "|---|---|---|---|"
    } >> "$GITHUB_STEP_SUMMARY"
  fi
  printf '| %s | %s | %ss | `%s` |\n' "$(sanitize_md_cell "$title")" "$status_icon" "$elapsed" "$verbosity" >> "$GITHUB_STEP_SUMMARY"
}

safe_title="$(sanitize_cmd_value "$title")"
safe_prop_title="$(sanitize_cmd_prop "$title")"
start_ts="$(date +%s)"
rc=0

if [ "${GITHUB_ACTIONS:-false}" = "true" ] && [ "$verbosity" = "concise" ]; then
  tmp_root="${TMPDIR:-/tmp}"
  tmp_log="$(mktemp "${tmp_root%/}/ci-step.XXXXXX")"
  trap 'rm -f "$tmp_log"' EXIT INT TERM
  "$@" >"$tmp_log" 2>&1 || rc=$?
  elapsed=$(( $(date +%s) - start_ts ))
  if [ "$rc" -eq 0 ]; then
    echo "::group::✓ ${safe_title} (${elapsed}s)"
    cat "$tmp_log"
    echo "::endgroup::"
  else
    echo "::group::✗ ${safe_title} (${elapsed}s) — full output"
    cat "$tmp_log"
    echo "::endgroup::"
    echo "::error title=${safe_prop_title} failed::Exited with status ${rc} after ${elapsed}s (last ${FAILURE_TAIL_LINES} lines shown below)"
    tail -n "$FAILURE_TAIL_LINES" "$tmp_log" >&2
  fi
  append_summary "$rc" "$elapsed"
  exit "$rc"
fi

if [ "$verbosity" = "debug" ]; then
  node_ver="$(node -v 2>/dev/null || echo n/a)"
  pnpm_ver="$(pnpm --version 2>/dev/null || echo n/a)"
  echo "[debug] step=${safe_title} verbosity=debug cwd=$(pwd) node=${node_ver} pnpm=${pnpm_ver}"
  if [ "${GITHUB_ACTIONS:-false}" = "true" ]; then
    echo "::debug::step=${safe_title} verbosity=debug node=${node_ver} pnpm=${pnpm_ver}"
  fi
fi

# Print only the step label and executable name (never raw args) so secret arguments cannot leak.
if [ "$verbosity" = "verbose" ] || [ "$verbosity" = "debug" ]; then
  echo "▶ ${safe_title} [${verbosity}] (cmd: $1)"
else
  echo "▶ ${safe_title}"
fi

"$@" || rc=$?
elapsed=$(( $(date +%s) - start_ts ))

if [ "$rc" -eq 0 ]; then
  echo "✓ ${safe_title} (${elapsed}s)"
else
  if [ "$verbosity" = "debug" ]; then
    echo "--- runner disk snapshot (on failure) ---" >&2
    df -h . >&2 || true
  fi
  echo "✗ ${safe_title} failed with exit ${rc} (${elapsed}s)" >&2
fi
append_summary "$rc" "$elapsed"
exit "$rc"
