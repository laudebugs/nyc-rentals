# Component library standards

Scope: how to design, approve and build the shared UI components a web app draws every control from, and the generic patterns those components must avoid. It covers the design board, the owner's picks, the build plan, the catalogue page and the duplicate-style check. It does not cover a page's layout or content, or the brand. `AGENTS.md` takes precedence.

These rules come from building one web app's component library in December 2026. Its first designs used the defaults every generated interface reaches for, and the owner rejected them one by one: a tinted box with a coloured bar down its left side, the browser's own dropdown, a soft blue focus glow. Each rule below records one of those calls, so the next project starts past them. In this file, "the owner" is the person who picks designs, and "the lead" is whoever assigns the work.

## 1. Ownership

| Concern | Source of truth (file) | Maintenance boundary |
|---|---|---|
| The rules and the banned patterns | this file | Change a rule in its own PR, with the reason |
| The look of each component | The Components page of the design canvas that the [plan](../plans/component-library.md) links | Changed only with the owner's pick, recorded in their words |
| Colour roles, type and spacing | `src/styles/tokens.css` | Components read tokens; they never hard-code a colour |
| The components | `src/components/` | One file per component the board names |
| Icons and licensed brand marks | `src/components/Icon.tsx` and `src/components/icon-paths.ts`; brand marks in `src/components/brand-marks/` | Icons are drawn once, in the set; brand marks are kept apart and used only as their licence allows |
| The logo | `src/components/Logo.tsx`; `public/icon.svg` is its browser-tab version | After a change, edit `public/icon.svg` by hand, then run `node scripts/draw-icons.mjs` to redraw the home-screen icons |
| The catalogue page | `src/routes/components.tsx`, with its samples in `src/catalogue/` | Draws every component in every state from fixture data |
| The duplicate-style check | Not built yet; every component rule lives in `src/styles/` | Fails on a new copy of a component's look; existing copies sit in a baseline that only shrinks |

## 2. Rules

### Design the library before building it

1. **Draw one Components board, and treat it as the spec.** Show every component in each state it can take:
   - rest, hover, focus and active;
   - open and selected;
   - disabled and error;
   - empty and loading.

   Show each in light and dark, at desktop width and at 360 px. Label each section with its target file and status: built, needs restyling, or not built. Where the board and older docs disagree, the board wins. The todo that builds the component corrects the doc. **(Target)**
   *Reason: a component nobody drew gets invented at build time, by whoever needs it first, in whatever style they reach for.*
2. **Offer the owner two to four real options for each open choice, and mark one recommended.** Each option must differ in idea, not in shade. Run a design review on the options before the owner sees them, and fix what it finds. **(Target)**
   *Reason: the owner can only react to what is drawn. One option is a decision made for them; ten is noise.*
3. **Record every pick in the owner's words, then mark the board final.** Quote the comment and its date in the plan (rule 15). Build nothing from the board until the owner says it is final. **(Target)**
   *Reason: a pick paraphrased by an agent drifts. In December 2026, a reviewer's reading of "remove this dot" had to be checked against the owner's exact words before anyone could build from it.*
4. **Split a board before the canvas cuts it off.** As of December 2026, one canvas tool clipped boards taller than 8000 px without warning. Group sections into boards of that height or less, for example foundations, fields and choices, record display, and layout and navigation. **(Target)**
   *Reason: the owner reviewed a clipped board and could not see half its sections.*

### Never ship these generic patterns

Each pattern below reads as a template default. When you reject one, name its replacement.

5. **No side-stripe callout.** Never draw a notice as a tinted box with a thick coloured border on its left, and never use a `border-left` 2 px or wider to mark a box. Draw a notice with no box: a heading line that starts with a state mark, then the state in words, then a hairline rule, then the text. The state mark is a 14 to 16 px glyph from the icon set, in the state's colour token, marked `aria-hidden`. Colour may support the words, but never carries the meaning alone. **(Target)**

   *Reason: it is the most common generated callout. Owner, 2026-12-10: "We don't want that anywhere in the app."*
6. **No native dropdown as the visible control.** Draw your own list, built as a WAI-ARIA listbox or combobox: arrow keys, Home and End, type to jump, Escape to close, focus returned to the trigger. On a phone, open it as a bottom sheet. Render a native `<select>` in the page and show it until the script replaces it, so the form works with scripts off. **(Target)**
   *Reason: the browser's popup differs on every platform and cannot take the app's type, spacing or states.*
7. **No generic focus ring.** Pick one focus look for every control, such as a 2 px ink frame, and use nothing else: no blue glow, no browser default, no second ring in the admin. Keep the gap between the frame and its content even on every side, and measure it. Frame a row in a menu or list edge to edge across the list, with padding inside. Remove the browser default only where your own focus look replaces it. **(Target)**

   *Reason: the default ring says nobody designed this, and an uneven gap reads as a bug. Owner, 2026-12-10: "spacing here in focussed state is not even".*
8. **One mark, one meaning.** If a dot means "the current page", never also use it for focus, selection or decoration. When you remove a mark, also remove the gutter it needed, so every control starts on the text edge of its column again. **(Target)**
   *Reason: in December 2026, a dot reused for focus spread to every control. Owner, 2026-12-10: "let's remove this dot - why did we add it?" Its removal left 10 to 24 px gutters behind until a second pass measured every left edge.*
9. **No pill-shaped controls.** Never give a button, chip, switch or tab fully rounded ends: no `border-radius` of 999 px, and no 50% on a box that is not square. Draw a view switch or tabs as links, with the current-page marker, not as a filled segmented control. **(Target)**
   *Reason: the filled pill is a template default. The owner's board replaced the filled view switch with links on 2026-12-10.*
10. **No stock icon set.** Draw your own icons on one grid (16 px, with 20 and 24 px variants), one line width, round caps and `currentColor`. Serve them through one `Icon` component with a typed list of names. Mark icons `aria-hidden`, and put a word beside every icon that means something.

    The exception is an `IconButton` with an icon that everyone knows: it carries its name as a label for screen readers. Keep licensed brand marks, such as a partner's product icon, in their own folder and use them only as their licence allows. **(Target)**
    *Reason: widely used icon sets make every app look alike, and icons drawn ad hoc in each component drift in weight and alignment.*
11. **Centre chevrons and icons on the text, and measure it.** Use one shared chevron, drawn as a shape rather than a "⌄" character. Centre it on the label's x-height, within 0.5 px at every size in use, and turn it to show open. **(Target)**
    *Reason: a text chevron sits where the font puts it. Owner, 2026-12-10: "let's align these arrows with the text"; the menu's chevron had sat 2.1 px low.*
12. **No Apply, Show or Go button on filters.** A choice applies when the reader makes it. Typed text applies once typing pauses for 300 ms. Announce the new result count in a polite live region. The button stays only as the fallback when scripts are off. Settings, such as the theme, also apply on change. **(Target)**
    *Reason: owner, 2026-12-08: "the filters should run as the user is filtering, so we don't need to have this Show Events Button".*
13. **No decorative depth or ad-hoc blur.** No `linear-gradient` or `radial-gradient` fills, and no inline or component-level `backdrop-filter`. Use `box-shadow` only on layers that float over the page: menus, sheets and dialogs. Apply Liquid Glass translucency only through `.agents/skills/review-gates/templates/liquid-glass.css` or a declared theme sheet that maps its exact tokens (rule 22). No emoji as icons, and no rounded card inside a rounded card. Show structure with type, rules and space. **(Target)**

    *Reason: untokenized gradients and blur read as generated templates and break legibility; routing Liquid Glass through one contrast-tested token sheet keeps hierarchy sharp (owner's decision, 2026-12-23).*

### Build it in an order that holds

14. **Build the foundations first.** Focus, links and the catalogue page come first, then field and button, then everything else in parallel. A todo that would rebuild what another todo already builds, such as a dropdown, points at that todo instead. **(Target)**
    *Reason: every component draws its focus and links from the foundations, and two people building one dropdown waste a day and produce two looks.*
15. **Write a plan with one todo per component before any code.** Each todo names its board section, files, current state, and test budget. It also sets acceptance covering every state across themes and widths, keyboard focus, and accessibility. List the dependencies and sizes, and leave the assignee column for the lead. **(Target)**
    *Reason: one todo per component keeps each PR under 400 changed lines and lets four people build at once.*
16. **Restyle in place where callers need no change.** A component whose look changes but whose markup does not keeps its file and API. Add a new file only where the board names one. **(Target)**
    *Reason: restyling a shared error line in place changed 49 call sites without editing any of them.*
17. **Keep one catalogue page that draws every component in every state.** Fill it from fixture data, never the database. Mark it `noindex`, link it from nowhere, and leave it out of the sitemap. Check that your framework routes its file name: Astro, for example, skips files whose names start with `_`. **(Target)**
    *Reason: the catalogue is where the owner and the tests see every state at once, without hunting for a page that shows it.*
18. **Test the catalogue from one table.** Build one browser test per group from a table of groups. Each test runs an accessibility scan on its section, checks for sideways scroll, measures the focus gap on the samples drawn in their focus state, and attaches a screenshot. Skip golden images, because font hinting differs between machines. Each new group adds a row, not a new test, within the [testing standard](testing.md)'s budgets. **(Target)**
    *Reason: one looping test over 20 groups breaks a per-test time limit, and 20 hand-written tests repeat each other.*
19. **Adopt on next touch, and let a check hold the line.** Each todo migrates the callers it names and no more. Any other page switches to the shared component when a PR next changes it. The duplicate-style check flags new copies in page-level styles:
    - a focus ring;
    - a `border-left` 2 px or wider;
    - a pill radius (rule 9);
    - an ad-hoc `backdrop-filter` outside the declared Liquid Glass token sheet (rule 13);
    - an inline `<svg>` icon outside the `Icon` component and the brand-mark folder;
    - the colours of a retired component.

    Today's offenders go in a baseline that only shrinks, per the [maintainability guideline](../guidelines/maintainability.md). **(Target)**
    *Reason: without a check, the next page copies the old look from the page next to it.*

### Render page-wide settings on the server

20. **Draw a page-wide setting, such as the theme, on the server first.** Read it from a cookie, so the first paint is already right and nothing flashes. A script applies a change at once and saves it in the background. A page served from a shared cache cannot carry one reader's setting: by default, vary the cache on that cookie. If that costs too much, ask the owner before choosing another way. **(Target)**
    *Reason: a theme applied by script after load flashes the wrong colours on every page view.*

### Ship Day-0 table-stakes UI defaults

21. **Include table-stakes preferences in every new UI shell from Day 0.** Do not ask the owner to request basic ergonomics on every project. **(Current)** Every reusable web view and app shell ships with:
    - **Dark, Light, and Auto theme toggle (`M`):** respects `prefers-color-scheme` by default and switches immediately without reload.
    - **Concise and Verbose Trace toggle (`V`):** defaults to scannable summaries while letting the reader expand full pipeline steps, receipts, or logs in place.
    - **Keyboard triage and instant filters:** arrow keys or single-key shortcuts navigate cards and tables, and filter changes apply immediately with a polite live-region count (rule 12).
    - **Local persistence and 360 px reflow:** theme and density choices persist across reloads, and every view works at 360 px width without horizontal scroll.
    - **PWA setup checklist:** installable web apps follow `.agents/skills/review-gates/templates/pwa-checklist.md` (manifest, icons, offline shell, and theme-color sync) before launch.

    *Reason: repeating theme, density, and keyboard requests on every prototype wastes review time on solved defaults (owner's decision, 2026-12-23).*

### Use Liquid Glass strictly through contrast-tested tokens

22. **Adopt Liquid Glass only via the named token pack and reduced-transparency fallback.** Import `.agents/skills/review-gates/templates/liquid-glass.css` (or map its exact CSS variables in your theme sheet): `--glass-surface`, `--glass-blur`, `--glass-border-specular`, and `--glass-shadow-float`. Every surface must hold at least 4.5:1 text contrast and 3:1 border contrast in both Dark and Light modes. Provide `@media (prefers-reduced-transparency: reduce)` and `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))` fallbacks that switch to opaque surfaces with `--glass-blur: none`. **(Current)**

    *Reason: tokenized glass lets teams adopt translucent surfaces cleanly without sacrificing WCAG AA legibility or leaking inline blur rules across components (owner's decision, 2026-12-23).*

Known exceptions to remove when touched: <!-- FILL IN: today's side stripes, native selects, second focus rings and stray inline icons, from the check's baseline -->

### Start from the complete list

21. **Go through the [component list](../reference/component-list.md) before you draw the board and before you write a new part.** It names the parts of a finished app, what each one is for, and which part to use instead. Say for each one whether the app needs it. **(Target)**
    *Reason: the parts that nobody listed, such as progress, tags and panels that open, were built late in that app. By then, several pages had their own.*

## 3. Budgets and bounds

| Bound | Value | Measured by | Last measured |
|---|---|---|---|
| Focus frame gap | Equal on every side, within 0.5 px | The catalogue test, over the samples drawn in their focus state | 2 px on every button and link of the actions group, 2026-12-31 |
| Chevron centre against the label's x-height centre | Within 0.5 px at each size in use | The catalogue test | <!-- FILL IN --> |
| Touch targets | At least 44 by 44 px | The catalogue test at 360 px | Passes at 360 px, 2026-12-31. The trail of links above a page is exempt |
| Contrast | 4.5:1 for text, 3:1 for the focus frame and control borders, in both themes | The accessibility scan | Passes in four themes, 2026-12-31 |
| Scripts per content page | <!-- FILL IN, e.g. one; interactive components ride in the page's existing script --> | A build-output check | <!-- FILL IN --> |
| Copies of component styles | The baseline only shrinks | The duplicate-style check | <!-- FILL IN --> |

## 4. Change checklist

Adding a new component:

1. Draw it on the Components board in every state, both themes and both widths, with its file and status.
2. If its look is open, offer two to four options with one recommended, run a design review, and get the owner's pick in their words, with the date.
3. Check it against the banned patterns in section 2.
4. Write its todo: board section, files, acceptance, test budget and dependencies.
5. Build it from tokens, add it to the catalogue page, and add its group to the catalogue test's table.
6. Move the callers the todo names; leave the rest for next touch.
7. Record what you checked by hand: browser, version, width, theme and keyboard.

## 5. Verification

Gate commands: `make check`, `make test` and `make test-browser`.

| Scenario | Check |
|---|---|
| Keyboard only | Every control is reachable, shows the one focus look with an even gap, and works with the keys its pattern defines |
| Scripts off | Filters, dropdowns and settings still submit through their native fallback |
| 360 px, light and dark | Nothing scrolls sideways; dropdowns open as bottom sheets; targets are 44 px |
| Screen reader | Lists, options and states are announced with their names and counts, and a filter change announces the new count. Record which reader and browser; an accessibility-tree snapshot is a stand-in, not a substitute |
| A new page | It draws its controls from the shared components, and the duplicate-style check passes |

Record what was actually tested: browser, version, width, theme and keyboard. A screenshot proves a look, not behaviour; say what you could not verify.
