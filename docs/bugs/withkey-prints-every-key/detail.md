# withkey prints every key when the command is left out

Resolution: [resolution.md](resolution.md)

## What we saw

`withkey RESEND_API_KEY`, typed without `-- command`, printed every environment variable, the key from the Keychain included. The guideline that defines the helper says an agent must not print a secret.

## How to reproduce

1. Define `withkey` from [stop-and-ask.md](../../guidelines/stop-and-ask.md) as it stood before the fix.
2. Run `withkey RESEND_API_KEY` in zsh or bash.
3. The output lists `RESEND_API_KEY=<the key>` among the other variables.

## Measurements

| Call | Output |
|---|---|
| `withkey K -- printenv K` | the key only, as meant |
| `withkey K` | every variable, the key included |
| `withkey K --` | every variable, the key included |

## Cause

After the loop that fetches the keys, the helper ran `env "${pairs[@]}" "$@"` whether or not a command followed. `env` given only `NAME=value` pairs prints the whole environment.
