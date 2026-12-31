// HTML, CSS, and client script builders for Gate Studio. Every function stays under 100 lines.

const DARK_VARS = [
  "--bg:#0d1015", "--surface:#141923", "--card:#161b26", "--border:#2c3547",
  "--hairline:#232b3a", "--fg:#eef2f8", "--muted:#9ba7bc", "--primary:#60a5fa",
  "--primary-fg:#09111f", "--success:#4ade80", "--warning:#fbbf24", "--error:#f87171",
].join(";");

const LIGHT_VARS = [
  "--bg:#f8fafc", "--surface:#f1f5f9", "--card:#ffffff", "--border:#cbd5e1",
  "--hairline:#e2e8f0", "--fg:#0f172a", "--muted:#475569", "--primary:#1d4ed8",
  "--primary-fg:#ffffff", "--success:#15803d", "--warning:#b45309", "--error:#b91c1c",
].join(";");

function renderStyles() {
  return `
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 14px; line-height: 1.5; }
    #app[data-theme="dark"] { ${DARK_VARS}; }
    #app[data-theme="light"] { ${LIGHT_VARS}; }
    @media (prefers-color-scheme: dark) { #app[data-theme="auto"] { ${DARK_VARS}; } }
    @media (prefers-color-scheme: light) { #app[data-theme="auto"] { ${LIGHT_VARS}; } }
    #app { min-height: 100vh; background: var(--bg); color: var(--fg); }
    .wrap { max-width: 1024px; margin: 0 auto; padding: 20px 16px 40px; }
    .row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .header { padding-bottom: 16px; border-bottom: 1px solid var(--border); margin-bottom: 16px; }
    h1 { margin: 4px 0; font-size: 22px; font-weight: 600; }
    .muted { color: var(--muted); font-size: 12px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
    .group { display: inline-flex; flex-wrap: wrap; border: 1px solid var(--border); border-radius: 4px; background: var(--card); overflow: hidden; }
    .btn { min-height: 44px; padding: 8px 12px; border: 1px solid var(--border); border-radius: 4px; background: var(--card); color: var(--fg); font-size: 12px; cursor: pointer; }
    .group .btn { border: 0; border-right: 1px solid var(--hairline); border-radius: 0; }
    .group .btn:last-child { border-right: 0; }
    .btn-active { background: var(--primary); color: var(--primary-fg); font-weight: 600; }
    .btn:focus-visible, input:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
    .tabs { display: flex; gap: 20px; border-bottom: 1px solid var(--border); margin-bottom: 16px; overflow-x: auto; }
    .tab { min-height: 44px; background: transparent; border: 0; border-bottom: 2px solid transparent; color: var(--muted); padding: 10px 0; font-size: 14px; font-weight: 500; cursor: pointer; white-space: nowrap; }
    .tab[aria-selected="true"] { color: var(--fg); border-bottom-color: var(--primary); }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(420px, 100%), 1fr)); gap: 12px; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 6px; padding: 14px; }
    .card h2 { margin: 0 0 8px; font-size: 15px; }
    .field { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 0; border-top: 1px solid var(--hairline); font-size: 13px; }
    .field input[type="number"], .field input[type="text"] { min-height: 36px; padding: 4px 8px; border: 1px solid var(--border); border-radius: 4px; background: var(--bg); color: var(--fg); }
    .field input[type="number"] { width: 92px; }
    .field input[type="text"] { width: 200px; max-width: 100%; }
    .tradeoff { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--hairline); font-size: 12px; color: var(--muted); }
    .trace { margin-top: 8px; padding: 8px; border: 1px solid var(--hairline); border-radius: 4px; background: var(--surface); font-size: 12px; }
    .badge { display: inline-block; padding: 2px 6px; border: 1px solid var(--border); border-radius: 4px; font-size: 11px; }
    .triggered { border-color: var(--warning); color: var(--warning); font-weight: 600; }
    .up-next { border-color: var(--primary); color: var(--primary); font-weight: 600; }
    .ok { border-color: var(--success); color: var(--success); }
    pre { background: var(--surface); border: 1px solid var(--border); border-radius: 6px; padding: 12px; overflow-x: auto; font-size: 12px; }
    .hidden { display: none; }
  `;
}

function renderMarkup() {
  return `
  <div id="app" data-theme="auto">
    <div class="wrap">
      <header class="header row">
        <div>
          <div class="mono muted" id="repoLabel"></div>
          <h1>Gate Studio</h1>
          <div class="muted">Configure Day-0 policy tolerances, track triggered decisions, and triage docs gates.</div>
        </div>
        <div class="row">
          <div class="group" role="group" aria-label="View density">
            <button type="button" class="btn density-btn" data-density="concise">Concise</button>
            <button type="button" class="btn density-btn" data-density="verbose">Verbose Trace</button>
          </div>
          <div class="group" role="group" aria-label="Color theme">
            <button type="button" class="btn theme-btn" data-theme-choice="dark">Dark</button>
            <button type="button" class="btn theme-btn" data-theme-choice="light">Light</button>
            <button type="button" class="btn theme-btn" data-theme-choice="auto">Auto</button>
          </div>
        </div>
      </header>

      <nav class="tabs" role="tablist" aria-label="Gate Studio sections">
        <button type="button" class="tab" role="tab" data-tab="policy" aria-selected="true">Policy Sliders</button>
        <button type="button" class="tab" role="tab" data-tab="ledger" id="ledgerTabBtn" aria-selected="false">Decision Ledger</button>
        <button type="button" class="tab" role="tab" data-tab="docs" aria-selected="false">Docs Gates</button>
      </nav>

      <section id="panel-policy">
        <div id="conflictNotice" class="hidden card" style="margin-bottom:12px; border-color: var(--warning);"></div>
        <div id="policyGrid" class="grid"></div>
        <div class="card" style="margin-top:16px;">
          <div class="row" style="margin-bottom:8px;">
            <span class="mono">Exported project-policy.json</span>
            <div class="row">
              <button type="button" id="resetPolicyBtn" class="btn">Reset Defaults</button>
              <button type="button" id="copyPolicyBtn" class="btn btn-active">Copy project-policy.json</button>
            </div>
          </div>
          <pre id="policyExport" class="mono"></pre>
        </div>
      </section>

      <section id="panel-ledger" class="hidden">
        <div id="ledgerList" class="grid"></div>
      </section>

      <section id="panel-docs" class="hidden">
        <div class="row" style="margin-bottom:12px;">
          <span class="muted">Triage verdicts save locally in your browser.</span>
          <button type="button" id="copyVerdictsBtn" class="btn btn-active">Copy Gate Verdicts JSON</button>
        </div>
        <div id="docsList" class="grid"></div>
      </section>
    </div>
  </div>`;
}

function renderClientCoreScript() {
  return `
    const DATA = JSON.parse(document.getElementById("gate-studio-data").textContent);
    const KEYS = { theme: "gate-studio-theme", density: "gate-studio-density", policy: "gate-studio-policy", verdicts: "gate-studio-verdicts" };
    function readStore(key, fallback) {
      try { const raw = localStorage.getItem(key); return raw === null ? fallback : raw; } catch (_) { return fallback; }
    }
    function writeStore(key, value) {
      try { localStorage.setItem(key, value); } catch (_) {}
    }
    function readJsonStore(key, fallback) {
      try { const raw = readStore(key, null); return raw ? JSON.parse(raw) : fallback; } catch (_) { return fallback; }
    }
    let policy = readJsonStore(KEYS.policy, structuredClone(DATA.policy));
    let verdicts = readJsonStore(KEYS.verdicts, {});
    let theme = readStore(KEYS.theme, "auto");
    let density = readStore(KEYS.density, "concise");

    document.getElementById("repoLabel").textContent = DATA.repoName + " / project-policy.json + decisions-ledger.jsonl";

    function escapeHtml(text) {
      return String(text).replace(/[&<>"']/g, ch => ({ "&":"&amp;","<":"&lt;",">":"&gt;","\\"":"&quot;","'":"&#39;" }[ch]));
    }
    function parseClampedNumber(raw, minValue, isInt, fallback) {
      const parsed = Number(raw);
      if (!Number.isFinite(parsed) || parsed < minValue) { return fallback; }
      return isInt ? Math.round(parsed) : parsed;
    }
    function makeEnumGroup(options, current, onPick) {
      const group = document.createElement("div");
      group.className = "group";
      options.forEach(opt => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn" + (opt === current ? " btn-active" : "");
        button.textContent = opt;
        button.addEventListener("click", () => { onPick(opt); });
        group.appendChild(button);
      });
      return group;
    }
    function updateConflictNotice() {
      const notice = document.getElementById("conflictNotice");
      const hasConflict = policy.testing.maxSuiteMinutes <= DATA.minFullE2eMinutes && policy.testing.e2eScope === "full";
      notice.classList.toggle("hidden", !hasConflict);
      if (hasConflict) {
        notice.textContent = "Tradeoff conflict: maxSuiteMinutes <= " + DATA.minFullE2eMinutes + " cannot hold e2eScope = full. Raise maxSuiteMinutes or choose critical-paths/none.";
      }
    }
    function syncPolicyOutput() {
      writeStore(KEYS.policy, JSON.stringify(policy));
      updateConflictNotice();
      document.getElementById("policyExport").textContent = JSON.stringify(policy, null, 2);
    }
  `;
}

function renderClientViewsScript() {
  return `
    function buildPolicyCards() {
      const E = DATA.enums;
      return [
        {
          title: "Spend Caps",
          tradeoff: policy.spend.tradeoff,
          trace: "Checked by scripts/check-policy.mjs and stop-and-ask.md before live paid calls.",
          fields: [
            { kind: "number", label: "Max pilot USD", value: policy.spend.maxPilotUsd, min: 0, onChange: v => { policy.spend.maxPilotUsd = v; } },
            { kind: "number", label: "Max single run USD", value: policy.spend.maxRunUsd, min: 0, onChange: v => { policy.spend.maxRunUsd = v; } },
            { kind: "number", label: "Require yes above USD", value: policy.spend.requireApprovalAboveUsd, min: 0, onChange: v => { policy.spend.requireApprovalAboveUsd = v; } }
          ]
        },
        {
          title: "Deploy & Worktrees",
          tradeoff: policy.deploy.tradeoff + " " + policy.worktrees.tradeoff,
          trace: "Lock log path: " + policy.worktrees.logPath + " (read by cross-worktree write checks).",
          fields: [
            { kind: "enum", label: "Deploy mode", options: E.deployMode, value: policy.deploy.mode, onChange: v => { policy.deploy.mode = v; } },
            { kind: "text", label: "Default runner", value: policy.deploy.defaultRunner, onChange: v => { policy.deploy.defaultRunner = v; } },
            { kind: "enum", label: "Write lock", options: E.writeLockPolicy, value: policy.worktrees.writeLockPolicy, onChange: v => { policy.worktrees.writeLockPolicy = v; } },
            { kind: "text", label: "Lock log path", value: policy.worktrees.logPath, onChange: v => { policy.worktrees.logPath = v; } }
          ]
        },
        {
          title: "Modularity & Dependencies",
          tradeoff: policy.modularity.tradeoff + " " + policy.dependencies.tradeoff,
          trace: "Matched against .github/dependabot.yml cooldown by scripts/check-policy.mjs.",
          fields: [
            { kind: "enum", label: "Appetite", options: E.modularityAppetite, value: policy.modularity.appetite, onChange: v => { policy.modularity.appetite = v; } },
            { kind: "number", label: "Max function lines", value: policy.modularity.maxFunctionLines, min: 10, isInt: true, onChange: v => { policy.modularity.maxFunctionLines = v; } },
            { kind: "number", label: "Max module lines", value: policy.modularity.maxModuleLines, min: 50, isInt: true, onChange: v => { policy.modularity.maxModuleLines = v; } },
            { kind: "number", label: "Min release age (days)", value: policy.dependencies.minReleaseAgeDays, min: 0, isInt: true, onChange: v => { policy.dependencies.minReleaseAgeDays = v; } },
            { kind: "bool", label: "Pin exact versions", value: policy.dependencies.pinExact, onChange: v => { policy.dependencies.pinExact = v; } }
          ]
        },
        {
          title: "Testing & CI Compute",
          tradeoff: policy.testing.tradeoff + " " + policy.ci.tradeoff,
          trace: "Drives test budget enforcement and .github/workflows/ci.yml PR triggers.",
          fields: [
            { kind: "number", label: "Max suite minutes", value: policy.testing.maxSuiteMinutes, min: 1, onChange: v => { policy.testing.maxSuiteMinutes = v; } },
            { kind: "number", label: "Max new browser tests/PR", value: policy.testing.maxNewBrowserTestsPerPr, min: 0, isInt: true, onChange: v => { policy.testing.maxNewBrowserTestsPerPr = v; } },
            { kind: "enum", label: "E2E scope", options: E.e2eScope, value: policy.testing.e2eScope, onChange: v => { policy.testing.e2eScope = v; } },
            { kind: "bool", label: "Require accessibility scan", value: policy.testing.requireA11y, onChange: v => { policy.testing.requireA11y = v; } },
            { kind: "enum", label: "PR CI trigger", options: E.prTrigger, value: policy.ci.prTrigger, onChange: v => { policy.ci.prTrigger = v; } },
            { kind: "enum", label: "CI log verbosity", options: E.logVerbosity, value: policy.ci.logVerbosity, onChange: v => { policy.ci.logVerbosity = v; } },
            { kind: "bool", label: "Cancel CI on review fixes", value: policy.ci.cancelOnReviewFindings, onChange: v => { policy.ci.cancelOnReviewFindings = v; } }
          ]
        }
      ];
    }
    function renderFieldControl(field) {
      if (field.kind === "enum") {
        const row = document.createElement("div");
        row.className = "field";
        const label = document.createElement("span");
        label.textContent = field.label;
        row.append(label, makeEnumGroup(field.options, field.value, picked => { field.onChange(picked); renderPolicy(); }));
        return row;
      }
      if (field.kind === "bool") {
        const row = document.createElement("div");
        row.className = "field";
        const label = document.createElement("span");
        label.textContent = field.label;
        row.append(label, makeEnumGroup(["on", "off"], field.value ? "on" : "off", picked => { field.onChange(picked === "on"); renderPolicy(); }));
        return row;
      }
      const row = document.createElement("label");
      row.className = "field";
      const label = document.createElement("span");
      label.textContent = field.label;
      const input = document.createElement("input");
      input.type = field.kind;
      input.value = String(field.value);
      if (field.kind === "number") { input.min = String(field.min ?? 0); }
      input.addEventListener("input", () => {
        if (field.kind === "number") {
          const next = parseClampedNumber(input.value, field.min ?? 0, Boolean(field.isInt), field.value);
          field.onChange(next);
          field.value = next;
        } else if (input.value.trim().length > 0) {
          field.onChange(input.value.trim());
        }
        syncPolicyOutput();
      });
      row.append(label, input);
      return row;
    }
    function renderPolicy() {
      const grid = document.getElementById("policyGrid");
      grid.innerHTML = "";
      buildPolicyCards().forEach(spec => {
        const card = document.createElement("div");
        card.className = "card";
        card.innerHTML = "<h2>" + escapeHtml(spec.title) + "</h2>";
        spec.fields.forEach(field => card.appendChild(renderFieldControl(field)));
        const tradeoff = document.createElement("div");
        tradeoff.className = "tradeoff";
        tradeoff.textContent = "Tradeoff: " + spec.tradeoff;
        card.appendChild(tradeoff);
        if (density === "verbose") {
          const traceBox = document.createElement("div");
          traceBox.className = "trace mono";
          traceBox.textContent = "Trace: " + spec.trace;
          card.appendChild(traceBox);
        }
        grid.appendChild(card);
      });
      syncPolicyOutput();
    }
  `;
}

function renderLedgerAndDocsScript() {
  return `
    function buildHorizonPresentation(entry) {
      if (entry.horizon === "triggered") {
        return { border: "var(--warning)", badge: '<span class="badge triggered">TRIGGERED</span>' };
      }
      if (entry.horizon === "up_next") {
        return { border: "var(--primary)", badge: '<span class="badge up-next">UP NEXT · ' + escapeHtml(entry.proximityLabel) + "</span>" };
      }
      if (entry.horizon === "later") {
        return { border: null, badge: '<span class="badge">' + escapeHtml(entry.proximityLabel) + "</span>" };
      }
      return { border: null, badge: '<span class="badge ok">' + escapeHtml(entry.status.toUpperCase()) + "</span>" };
    }
    function renderLedger() {
      const list = document.getElementById("ledgerList");
      list.innerHTML = "";
      const triggeredCount = DATA.ledgerEntries.filter(entry => entry.horizon === "triggered").length;
      const upNextCount = DATA.ledgerEntries.filter(entry => entry.horizon === "up_next").length;
      const parts = [];
      if (triggeredCount > 0) { parts.push(triggeredCount + " triggered"); }
      if (upNextCount > 0) { parts.push(upNextCount + " up next"); }
      const tabLabel = parts.length > 0 ? "Decision Ledger (" + parts.join(", ") + ")" : "Decision Ledger";
      document.getElementById("ledgerTabBtn").textContent = tabLabel;
      DATA.ledgerEntries.forEach(entry => {
        const card = document.createElement("div");
        card.className = "card";
        const presentation = buildHorizonPresentation(entry);
        if (presentation.border) { card.style.borderColor = presentation.border; }
        const pathText = (entry.remainingTodos && entry.remainingTodos.length > 0)
          ? "Path: " + entry.remainingTodos.join(" -> ")
          : "Trigger: " + entry.triggerLabel;
        card.innerHTML =
          '<div class="row"><span class="mono">' + escapeHtml(entry.id) + "</span>" + presentation.badge + "</div>" +
          '<h2 style="margin-top:8px;">' + escapeHtml(entry.action) + "</h2>" +
          '<div class="muted">' + escapeHtml(entry.decision) + "</div>" +
          '<div class="tradeoff mono">When: ' + escapeHtml(entry.triggerLabel) + " · Source: " + escapeHtml(entry.source || "n/a") + "</div>" +
          (density === "verbose" ? '<div class="trace mono">' + escapeHtml(pathText) + " · Recorded: " + escapeHtml(entry.recordedAt || "n/a") + "</div>" : "");
        list.appendChild(card);
      });
    }
    function renderDocs() {
      const list = document.getElementById("docsList");
      list.innerHTML = "";
      DATA.docGates.forEach(gate => {
        const card = document.createElement("div");
        card.className = "card";
        card.innerHTML =
          '<div class="mono muted">' + escapeHtml(gate.id) + "</div>" +
          '<h2 style="margin-top:4px;">' + escapeHtml(gate.title) + "</h2>" +
          '<div class="muted">' + escapeHtml(gate.summary) + "</div>";
        const bar = document.createElement("div");
        bar.style.marginTop = "10px";
        bar.appendChild(makeEnumGroup(["Keep", "Tighten", "Edit", "Defer", "Cut"], verdicts[gate.id] || "", picked => {
          verdicts[gate.id] = picked;
          writeStore(KEYS.verdicts, JSON.stringify(verdicts));
          renderDocs();
        }));
        card.appendChild(bar);
        list.appendChild(card);
      });
    }
  `;
}

function renderClientBootScript() {
  return `
    function applyTheme(next) {
      theme = next;
      writeStore(KEYS.theme, next);
      document.getElementById("app").setAttribute("data-theme", next);
      document.querySelectorAll(".theme-btn").forEach(button => {
        const active = button.dataset.themeChoice === next;
        button.classList.toggle("btn-active", active);
        button.setAttribute("aria-pressed", String(active));
      });
    }
    function applyDensity(next) {
      density = next;
      writeStore(KEYS.density, next);
      document.querySelectorAll(".density-btn").forEach(button => {
        const active = button.dataset.density === next;
        button.classList.toggle("btn-active", active);
        button.setAttribute("aria-pressed", String(active));
      });
      renderPolicy();
      renderLedger();
      renderDocs();
    }
    function switchTab(next) {
      document.querySelectorAll(".tab").forEach(tab => {
        tab.setAttribute("aria-selected", String(tab.dataset.tab === next));
      });
      ["policy", "ledger", "docs"].forEach(name => {
        document.getElementById("panel-" + name).classList.toggle("hidden", name !== next);
      });
    }
    document.querySelectorAll(".theme-btn").forEach(button => button.addEventListener("click", () => applyTheme(button.dataset.themeChoice)));
    document.querySelectorAll(".density-btn").forEach(button => button.addEventListener("click", () => applyDensity(button.dataset.density)));
    const tabs = Array.from(document.querySelectorAll(".tab"));
    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => switchTab(tab.dataset.tab));
      tab.addEventListener("keydown", event => {
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          const delta = event.key === "ArrowRight" ? 1 : -1;
          const nextTab = tabs[(index + delta + tabs.length) % tabs.length];
          nextTab.focus();
          switchTab(nextTab.dataset.tab);
        }
      });
    });
    document.getElementById("resetPolicyBtn").addEventListener("click", () => {
      policy = structuredClone(DATA.policy);
      renderPolicy();
    });
    document.getElementById("copyPolicyBtn").addEventListener("click", async () => {
      const button = document.getElementById("copyPolicyBtn");
      try {
        await navigator.clipboard.writeText(JSON.stringify(policy, null, 2));
        button.textContent = "Copied";
        setTimeout(() => { button.textContent = "Copy project-policy.json"; }, 1500);
      } catch (_) {
        button.textContent = "Copy manually below";
      }
    });
    document.getElementById("copyVerdictsBtn").addEventListener("click", async () => {
      const button = document.getElementById("copyVerdictsBtn");
      try {
        await navigator.clipboard.writeText(JSON.stringify(verdicts, null, 2));
        button.textContent = "Copied Verdicts";
        setTimeout(() => { button.textContent = "Copy Gate Verdicts JSON"; }, 1500);
      } catch (_) {
        button.textContent = "Clipboard unavailable";
      }
    });
    window.addEventListener("keydown", event => {
      if (event.metaKey || event.ctrlKey || event.altKey) { return; }
      if (event.target && (event.target.tagName === "INPUT" || event.target.tagName === "TEXTAREA")) { return; }
      const key = event.key.toLowerCase();
      if (key === "m") {
        event.preventDefault();
        applyTheme(theme === "dark" ? "light" : "dark");
      }
      if (key === "v") {
        event.preventDefault();
        applyDensity(density === "concise" ? "verbose" : "concise");
      }
    });
    applyTheme(theme);
    applyDensity(density);
  `;
}

export function renderGateStudioDocument(titleText, escapedPayload) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Gate Studio — ${titleText}</title>
  <style>${renderStyles()}</style>
</head>
<body>${renderMarkup()}
  <script id="gate-studio-data" type="application/json">${escapedPayload}</script>
  <script>${renderClientCoreScript()}${renderClientViewsScript()}${renderLedgerAndDocsScript()}${renderClientBootScript()}</script>
</body>
</html>
`;
}
