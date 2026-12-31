# The toast's close icon vanishes on hover, and the toast is below the screen

Resolution: [resolution.md](resolution.md)

## What we saw

On `/admin`, a finished run shows a toast. With the mouse on its Close button, the button and its icon are almost the same color. The toast itself sits at the end of the page, so the owner had to scroll to see it.

## How to reproduce

1. Open `/admin` with enough pipelines to fill the screen.
2. Press Run now on the first pipeline. No toast shows until you scroll to the end of the page.
3. Put the mouse on the toast's Close button. Its icon fades into the button.

## Measurements

A script put the mouse on every visible, enabled button in the component catalogue, in light and dark, each with normal and more contrast. It compared the color of the words or icon with the color behind them. Text needs 4.5.

| Button | Lowest contrast on hover |
|---|---|
| Toast: Undo, Close | 1.14 |
| Bar for chosen table rows: Compare, Choose none | 1.14 |
| Every other button | 4.5 or more |

A dialog's confirm button had the same fault while pressed: light words on the light hover color.

## Cause

**Hover.** The toast and the bar for chosen rows are the reverse of the page: dark in the light theme, light in the dark one. Each had its own hover rule for that. The general rule for line, text and quiet buttons in `actions.css` has more `:not()` parts, so it is more specific and won. It painted the page's hover color, which is close to the color of the words.

**Press.** The rule for a pressed red button also covered the filled red one, and gave it the pale hover color.

**Place.** `Toast` had no position of its own. Only `ShortlistToast` wrapped it in `.toast-place`, which fixes it to the screen. The admin page did not.
