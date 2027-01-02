# Plans

A plan is the design: what we build and why, the current state, the decisions, and the order. It never holds task specs; those are [todos](../todos/README.md) that link back to the plan.

- File: `kebab-case.md`. Copy [TEMPLATE.md](TEMPLATE.md).
- Status line at the top: `Draft`, `In progress`, `Done`, `Abandoned`. A plan stays `In progress` until its acceptance evidence (including live or device checks) is recorded.
- **Name todos by ID**, such as `` `B4` ``, never by a link into `ready/`, `ongoing/` or `done/`: a todo moves between them, so the link breaks and every PR that finishes a todo would edit the plan. `make todos PLAN=<plan>` prints a plan's todos with their state and file.
- Rebaseline a plan against `main` before starting work from it (record the date and commit), so stale assumptions are caught.
- When two plans touch the same files, say which lands first.
- Add a row below in the same PR.

| Plan | Status |
|---|---|
| [bootstrap.md](bootstrap.md) | Done |
| [nyc-rentals-app.md](nyc-rentals-app.md) | Draft |
| [hpd-full-refresh.md](hpd-full-refresh.md) | In progress |
| [component-library.md](component-library.md) | In progress |
| [renter-accounts.md](renter-accounts.md) | In progress |
