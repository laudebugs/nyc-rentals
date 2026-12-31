# Bugs

One folder per diagnosed bug, named for the **symptom** (`viewer-blurry-at-zoom`), not the cause. A bug fix needs no todo: this folder is the record. Method: [guidelines/bug-triage.md](../guidelines/bug-triage.md).

Each folder holds two files that link to each other. Copy from [TEMPLATE-detail.md](TEMPLATE-detail.md) and [TEMPLATE-resolution.md](TEMPLATE-resolution.md). Add a row below in the same PR.

| Bug | Symptom | Cause | Fixed in |
|---|---|---|---|
| [withkey-prints-every-key](withkey-prints-every-key/detail.md) | `withkey KEY` with no command prints every variable, keys included | `env` with only pairs prints the environment | this PR |
| [todo-index-check-fails-on-folder-readme](todo-index-check-fails-on-folder-readme/detail.md) | The todo index check fails on `ready/README.md` | Three readers each had their own `.md` filter; only the board skipped README | this PR |
| [toast-close-icon-vanishes-on-hover](toast-close-icon-vanishes-on-hover/detail.md) | The toast's close icon vanishes on hover, and the toast is below the screen | A more specific hover rule won; only the saved-buildings toast was fixed to the screen | this PR |
