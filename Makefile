# One task entry point. CI runs exactly these targets, so "green locally" means "green in CI".
# Swap the stubbed targets for your stack's commands (pnpm, cargo, uv, ...) when you start a project.

.PHONY: help check check-docs check-boundaries review-context check-code fmt test test-browser todos gates-review ci-cancel doctor ci

STEP := bash scripts/ci-step.sh

help: ## List targets
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-16s %s\n", $$1, $$2}'

check: check-docs check-code ## Everything CI runs on a pull request

check-docs: ## Todo board, policy/ledger, doc index, fact-check log, 5Cs prose, and conflict-marker checks (no network, no build)
	@$(STEP) "check-todos" node scripts/check-todos.mjs
	@$(STEP) "check-policy" node scripts/check-policy.mjs
	@$(STEP) "check-doc-indexes" node scripts/check-doc-indexes.mjs
	@$(STEP) "check-fact-log" node scripts/check-fact-log.mjs
	@$(STEP) "check-prose" node scripts/check-prose.mjs
	@$(STEP) "check-sites" node scripts/check-sites.mjs
	@# A merge's conflict markers start a line, e.g. "<<<<<<< HEAD". git grep exits 1 when it finds none.
	@git grep -nIE '^(<{7}|>{7}) ' -- .; status=$$?; \
	if [ $$status -eq 0 ]; then echo "check-docs: a merge left conflict markers in the files above"; exit 1; fi; \
	if [ $$status -ne 1 ]; then echo "check-docs: git grep failed (status $$status), so conflict markers were not checked"; exit 1; fi

check-boundaries: ## Enforce project-policy.json bundle boundaries, import cycles, and module size limits
	@$(STEP) "check-boundaries" node scripts/impact-and-boundaries.mjs --check-boundaries

review-context: ## Build a token-scoped review bundle (usage: make review-context AXIS=standards|spec|readability|prose BASE=origin/main)
	@node scripts/review-context.mjs --base "$(or $(BASE),origin/main)" --axis "$(or $(AXIS),standards)"

check-code: ## Build (generates routeTree.gen.ts), typecheck, lint, dead-code, duplication, and boundary gates
	@$(STEP) "build" env WORKER_INSPECTOR=off pnpm run build
	@$(STEP) "typecheck" pnpm run typecheck
	@$(STEP) "lint" pnpm run lint
	@$(STEP) "dead-code" pnpm run dead-code
	@$(STEP) "duplication" pnpm run duplication
	@$(STEP) "check-boundaries" node scripts/impact-and-boundaries.mjs --check-boundaries

fmt: ## Format code with Biome
	pnpm run fmt

# CI sets RUN_TODO_TESTS=false when a PR leaves the todo tooling alone, and RUN_TOOLING_TESTS=false when it leaves the
# rest of scripts/ and .agents/skills/ alone (docs/standards/testing.md, "A test of repository tooling runs only when
# that tooling changes"). The todo paths here and in scripts/ci-classify.mjs change together.
TODO_TESTS := $(wildcard scripts/test/todo-plans.test.mjs .agents/skills/create-kanban/tests/*.test.mjs)
TOOLING_TESTS := $(filter-out $(TODO_TESTS),$(wildcard scripts/test/*.test.mjs .agents/skills/*/tests/*.test.mjs))
test: ## Scaffold script tests + Vitest app tests
	@if [ "$(RUN_TOOLING_TESTS)" = false ]; then echo "test: tooling tests skipped (RUN_TOOLING_TESTS=false)"; \
	else $(STEP) "tooling tests" node --test $(TOOLING_TESTS); fi
	@if [ "$(RUN_TODO_TESTS)" = false ]; then echo "test: todo tests skipped (RUN_TODO_TESTS=false)"; \
	else $(STEP) "todo tests" node --test $(TODO_TESTS); fi
	@$(STEP) "vitest" pnpm run test

test-browser: ## Playwright checks of the component catalogue, in the Chrome on this machine
	@$(STEP) "build for the browser" env WORKER_INSPECTOR=off pnpm run build
	@$(STEP) "browser tests" pnpm run test:browser

todos: ## Print the derived todo board and triggered decision ledger; PLAN=<plan> filters by plan
	node scripts/check-todos.mjs $(if $(PLAN),--plan "$(PLAN)",--board)
	node scripts/check-policy.mjs --print-ledger

gates-review: ## Generate the self-contained Gate Studio HTML for reviewing policies, ledger, and docs gates
	node .agents/skills/review-gates/build.mjs --out /tmp/gate-studio.html

ci-cancel: ## Cancel active GitHub Actions runs on a PR (usage: make ci-cancel PR=<number>)
	@node scripts/ci-cancel.mjs --pr "$$PR"

doctor: ## Check that required tools are installed
	@command -v git  >/dev/null || (echo "missing: git" && exit 1)
	@command -v gh   >/dev/null || (echo "missing: gh (GitHub CLI)" && exit 1)
	@command -v node >/dev/null || (echo "missing: node (needed by scripts/)" && exit 1)
	@command -v pnpm >/dev/null || (echo "missing: pnpm (needed by app stack)" && exit 1)
	@echo "ok"

ci: check test test-browser ## The whole fast lane locally
