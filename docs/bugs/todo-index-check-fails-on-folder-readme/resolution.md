# Resolution: the todo index check fails on a state folder's README

Detail: [detail.md](detail.md)

## The fix

`lib/todos.mjs` exports one `isTodoFile`, and the board, the index and the watcher all use it.

## How it was checked

The test "a folder's README is not a todo, so the index check passes with a README in a state folder", in `.agents/skills/create-kanban/tests/build-todo-board.test.mjs`, fails without the fix and passes with it.

| Check | Before | After |
|---|---|---|
| `build-todo-index.mjs --check` with `ready/README.md` | exit 1, two problems | exit 0 |
| The skill's 19 tests | 18 pass (new test fails) | 19 pass |

## Left for later

None.
