# Resolution: the toast's close icon vanishes on hover, and the toast is below the screen

Detail: [detail.md](detail.md)

## The fix

- The toast and the bar for chosen rows set `--hover` for everything inside them. The general button rule then paints the right color, so no second rule has to win over it.
- `AppPage` holds the one place for toasts, at the bottom of the screen. A page passes its toast in the `toast` property.
- The press rule for red buttons leaves the filled one its color.
- A long message wraps, and a very long one scrolls inside the toast. The Close button keeps its size.
- The tooltip of a toast's button shows above the button, not below the edge of the screen.

## How it was checked

`e2e/toast.spec.ts` fails in all three tests without the fix.

| Check | Before | After |
|---|---|---|
| Lowest contrast on hover, any catalogue button, four themes | 1.14 | 4.5 or more |
| Toast on `/admin` at 1280, 768 and 360 px wide, without scrolling | not on the screen | whole toast on the screen |
| Saved-buildings toast covers the bar of pages, 601 to 900 px wide | yes | no |

## Left for later

None.
