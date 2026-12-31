# Resolution: the toast's close icon vanishes on hover, and the toast is below the screen

Detail: [detail.md](detail.md)

## The fix

- The toast and the bar for chosen rows set `--hover` for everything inside them. The general button rule then paints the right color, so no second rule has to win over it.
- `AppPage` holds the one place for toasts, at the bottom of the screen. A page passes its toast in the `toast` property.
- A long message wraps on a phone, and the tooltip of a toast's button shows above it.

## How it was checked

`e2e/toast.spec.ts` fails in all three tests without the fix.

| Check | Before | After |
|---|---|---|
| Lowest contrast on hover, any catalogue button, four themes | 1.14 | 4.5 or more |
| Toast on `/admin`, 1280 by 720 and 360 by 740, without scrolling | not on the screen | whole toast on the screen |
| Phone's bar of pages | not covered | not covered |

## Left for later

None.
