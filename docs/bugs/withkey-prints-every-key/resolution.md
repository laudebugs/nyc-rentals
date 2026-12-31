# Resolution: withkey prints every key when the command is left out

Detail: [detail.md](detail.md)

## The fix

The helper now refuses with a usage line and status 2 unless `--` is followed by a command.

## How it was checked

`scripts/test/withkey.test.mjs` runs the helper as the guideline prints it, with a stub in place of the Keychain. Two of its three tests fail without the fix. The same calls were also tried in zsh.

| Check | Before | After |
|---|---|---|
| `withkey K` | prints every variable, the key included | usage line, status 2 |
| `withkey K --` | prints every variable, the key included | usage line, status 2 |
| `withkey K -- printenv K` | the key | the key |

## Left for later

None.
