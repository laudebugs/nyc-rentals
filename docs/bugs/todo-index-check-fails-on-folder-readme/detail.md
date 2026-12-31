# The todo index check fails on a state folder's README

Resolution: [resolution.md](resolution.md)

## What we saw

With a `README.md` in `docs/todos/ready/`, `node scripts/build-todo-index.mjs --check` from the create-kanban skill failed with `ready/README.md: no ID in the table`. The skill's [reference](../../../.agents/skills/create-kanban/reference.md) says such a README is skipped without a warning, and the board does skip it.

## How to reproduce

1. Install the create-kanban scripts in a project, as the skill's step 4 does.
2. Add `docs/todos/ready/README.md` with no todo table.
3. Run `node scripts/build-todo-index.mjs --check`. It exits 1 and names the README twice: no ID, and a Status that differs from the folder.

## Measurements

| Script | Reads a state folder's README as a todo? |
|---|---|
| `build-todo-board.mjs` | no (fixed in #10) |
| `lib/todos.mjs` (`readTodos`, used by the index) | yes |
| `watch-todo-board.mjs` (change stamp) | yes |

## Cause

Two definitions of one thing. #10 taught `build-todo-board.mjs` that a README is not a todo through its own `isTodoFile`, but the other two readers kept their own `.md` filters.
