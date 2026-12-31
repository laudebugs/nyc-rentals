# Component library

- **Status:** In progress
- **Date:** 2026-12-31
- **Baseline:** `main` at `ad2239f`, inspected 2026-12-31
- **Asked for by:** the owner
- **Builds on:** the [component standards](../standards/components.md), the [component list](../reference/component-list.md) and the [app plan](nyc-rentals-app.md)
- **Todos:** `U1`, `U2`, `U3`, `U4`, `U5`; `make todos PLAN=component-library` prints their state

## 1. Goal

Every page of the app draws its controls from one set of components, in one look, in light and dark. The library is done when each approved component is on the catalogue page and passes the browser checks. No page exists yet, so nothing has to move over.

## 2. What the system does today

On 2026-12-31 `src/routes/` held one page of plain text and no styles. There were no components, no themes and no browser tests. The [app plan](nyc-rentals-app.md) builds data first, and its map and building pages come later. They can start on these parts.

## 3. What others do

- [TanStack Table](https://tanstack.com/table/latest) keeps the state of a table and draws nothing, so the look stays ours. Read 2026-12-31.
- [Tiptap](https://tiptap.dev/docs) wraps ProseMirror, and its open packages are MIT. Read 2026-12-31.
- The [WAI-ARIA patterns](https://www.w3.org/WAI/ARIA/apg/patterns/) define the keys for lists, menus, tabs and dialogs. Read 2026-12-31.

## 4. Decisions

- **D1. The Components page of the [design canvas](https://claude.ai/artifact/Qit7BVDonAM2zmZpAiRBtR) is the spec.** The owner approved it on 2026-12-31: "Final, start building". The canvas is private to the owner.
- **D2. The editor uses Tiptap and the table uses TanStack Table.** The owner asked for "a rich text editor component based off of tip tap editor + customized table component based off tanstack table".
- **D3. The look is plain CSS on color roles.** Four sets of colors exist: light, dark, and each with more contrast. A unit test measures every pair of text and surface.
- **D4. The server draws the theme from a cookie.** The first paint is then right, and no wrong color flashes.
- **D5. A fact in a letter is a part of its own, not typed text.** The app fills in the rent or the address, and a changed fact changes everywhere. A letter with a missing fact cannot be approved.
- **D6. A phone shows table rows as short entries.** A wide table that scrolls sideways is hard to read at 360 px.
- **D7. All of it lands on one branch, in one commit for each todo.** The owner asked for one branch. That breaks the rule of 400 lines for each pull request. The commits let a reviewer read it in parts, or split it.
- **D8. The browser checks are our own code on Playwright.** The usual scanner, axe-core, has the MPL-2.0 licence, which `project-policy.json` does not allow. Our checks cover names, broken references, contrast, target size and sideways scroll. They find less than axe-core would.
- **D9. The fonts are Inter Tight and Geist Mono, from Fontsource.** Their licence is OFL 1.1, which the [font reference](../reference/font-sources.md) recommends. On 2026-12-31 the owner approved it for the policy list: "we'll allow it".
- **D10. The logo is a pigeon in a subway bullet.** The owner picked it on 2026-12-31, after asking for something more creative than the building with one light on ("let's do d6"). Nobody has checked it against existing trademarks yet. The web app manifest says `browser`, not `standalone`, until the app has an offline page, theme colours and start-up images.

### Parts of the component list that the app does not need yet

| Left out | Why |
|---|---|
| Sidebar, docked panels | The approved screens use a top bar, and a bottom bar on phones |
| Command palette | No screen has one |
| Chat and agent parts, except the letter card and its steps | The agent writes letters, and there is no chat |
| Calendar, file preview | No screen shows events or files |
| Corner setting | Every corner is square |
| Logo | Not drawn yet; the name stands in |

## 5. Order of work

| Todo | What | Depends on |
|---|---|---|
| `U1` | Themes, type, icons and the server-drawn theme | None |
| `U2` | Shared components: actions, fields, rows, messages, renting, maps and page parts | `U1` |
| `U3` | The letter editor | `U2` |
| `U4` | The data table | `U2` |
| `U5` | The catalogue page and its browser checks | `U3`, `U4` |

All five were built on 2026-12-31. The plan stays open until someone has tried the library on a real phone and with a screen reader.

## 6. Risks and open questions

- Nobody has tried the library with a screen reader, in Safari, on a real phone, or with text at 200%.
- The duplicate-style check from the standards does not exist yet. Until it does, review has to catch a second look.
- The catalogue is public to anyone who knows its address. Search engines are told to skip it.
