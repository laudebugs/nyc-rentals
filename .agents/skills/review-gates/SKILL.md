---
name: review-gates
description: Load on Day 0 or when auditing project-policy.json tolerances, docs gates, or triggered commitments in decisions-ledger.jsonl.
---

# Gate Studio (`review-gates`)

Generate an offline, self-contained HTML **Gate Studio** from `project-policy.json`, `decisions-ledger.jsonl`, and `docs/` rule files. Checked against Node 22+ on 2026-12-23.

## Generate the studio with one command

```sh
make gates-review
# or target a custom HTML path:
node .agents/skills/review-gates/build.mjs --out /tmp/gate-studio.html
```

## Review policy sliders, triggered decisions, and docs gates in one view

1. **Policy Sliders (Gap Discovery):** Tune spend limits, deploy mode, worktree locks, modularity bounds, dependency age, test/a11y budgets, and CI triggers with explicit tradeoffs beside each card. Copy the exported JSON into `project-policy.json`, then run `node scripts/check-policy.mjs`.
2. **Decision Ledger:** Inspect `TRIGGERED` and `PENDING` commitments from `decisions-ledger.jsonl` (also printed by `make todos`).
3. **Docs Gates:** Triage every guideline, standard, and agent rule file in `docs/` (`Keep`, `Tighten`, `Edit`, `Defer`, `Cut`) and copy the JSON verdict map.

Every generated **Gate Studio** includes Dark/Light/Auto theme switching (`M`), Concise/Verbose Trace density (`V`), arrow-key tab navigation, `localStorage` persistence, and 360 px mobile reflow.

## Reuse the Day-0 Liquid Glass and PWA templates

- `templates/liquid-glass.css`: framework-agnostic Dark/Light Liquid Glass CSS tokens (`--glass-surface`, `--glass-blur`, `--glass-border-specular`, `--glass-shadow-float`) with WCAG AA contrast and `prefers-reduced-transparency: reduce` opaque fallbacks.
- `templates/pwa-checklist.md`: Day-0 manifest, maskable icons, safe offline shell, and browser installability checklist.
