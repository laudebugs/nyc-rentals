# Component list: every shared part of an app

The shared parts of an app, in the groups that a catalogue page shows them in. The list comes from one finished app, as of December 2026. Use it to plan a component library, and to look up a part before you build one. How to design and build them is in the [component standards](../standards/components.md).

## How to use it

1. **Copy the names into the plan for your library.** Strike out what the app does not need, and say why. A part that nobody mentions gets invented later, in a second style.
2. **Draw the ones that you keep on the Components board,** in every state, before anyone builds them.
3. **Build in the order of the "When" column:**
   - **First:** before the first page. Every other part and page is made of these.
   - **Page:** with the first page that needs it.
   - **Some:** only for an app that has this feature.
4. **Search this list again before you write a new part.** "Use instead" names the better part for a nearby case. A cell that starts with "Not" names what this part replaces, which you should avoid.

The names are suggestions. Keep one name for each part in the board, the code and the catalogue.

**Every part has these states:** rest, hover, focus, pressed and disabled where they apply, in light and dark, at desktop width and at 360 px. The tables name only the states that come on top. For any part with text, also draw a very long word and an empty value.

## Foundations

These are files of styles and settings, not parts to place on a page.

| Part | When | For | Use instead | States to draw as well |
|---|---|---|---|---|
| Themes | First | Colours by role, such as page, card, text, line, accent, ok, warning and error | Not a colour value inside a component | Light, dark, following the system, high contrast. A test measures the contrast of each pair |
| Type and spacing | First | The few sizes of text, and the steps of space between things | Not a size made up for one page | Text at 200 % |
| Corners | First | How round buttons, fields and cards are, from one setting | Not a radius inside a component | Each step of the setting |
| Elevation | First | Two shadows: one for what opens beside a control, one for what covers the page | Not a shadow on a card that lies on the page | Light and dark, because a shadow hardly shows on dark |
| Focus frame | First | The one frame around whatever has the keyboard focus | Not a second frame of a component's own | On the page, on a card, on the accent colour, and beside an edge that could cut it off |
| Motion | First | How long things move, and the setting that turns it off | Not a duration inside a component | Reduced motion |
| `Icon` | First | One set of drawings that take the colour of the text around them | Not an `<svg>` written into a page, or an emoji | Each size in use |
| `Logo` | First | The mark of the app, in the colours of the theme | Not a picture file for each theme | Small and large, on each theme |
| `ServiceLogo`, `ModelName` | Some | The mark of another company beside its name | Not `Icon`: brand marks keep their own colours and licence | On each theme |

## Actions

| Part | When | For | Use instead | States to draw as well |
|---|---|---|---|---|
| `Button` | First | Does something. One primary button on each screen | `Link`, to go somewhere | Primary, quiet, danger, small, with an icon, busy, opens a menu |
| `IconButton` | First | An action whose icon everyone knows: close, back, next, more, send. Its name is always there for screen readers | `Button` with words, for any other icon | Pressed, busy |
| `Link` | First | Goes somewhere | `Button`, to do something | Inside a sentence, on its own, visited, leads out of the app |
| `Menu` | First | A short list of things to do, one level deep | `Select`, to pick a value | Open, a dangerous action last below a line, as a sheet on a phone |
| `ShortcutKeys` | Page | Shows the keys of an action, as the keyboard of the user has them | Not keys typed into a sentence by hand | Mac and other systems, two keys in a row |
| `CommandPalette` | Page | Finds any page or action by typing | `SearchField`, to search one list | Nothing typed yet, results, no result, recent ones |

## Fields and choices

Every field shows its label, its help and its error in the same places.

| Part | When | For | Use instead | States to draw as well |
|---|---|---|---|---|
| `TextField` | First | Words of the user, on one line or several | `Select` or `ShortChoice`, when the answers are known | With help, with an error, several lines, read only |
| `Select` | First | One choice from a list of more than about five | `ShortChoice` or `BoxChoice`, for a few | Nothing chosen, open, empty list, error, long list |
| `Checkbox` | First | One thing that is on or off, or several of a group | `ShortChoice`, for one out of several | On, off, some of a group on |
| `ShortChoice` | First | A few short words side by side, one of them chosen | `Tabs`, to change what the page shows | Each choice, narrow place |
| `BoxChoice` | Page | A few choices that each need a sentence | `ShortChoice`, for single words | Each choice, one that cannot be chosen, with the reason |
| `SearchField` | First | Searches a list by words | `ChipSearchField`, for several kinds of things at once | Empty, with a result count that is read out, no result |
| `ChipSearchField` | Some | A search whose picks become chips and stay as filters | `TextListField`, for the words of the user | Suggestions open, several chips, chips over two lines |
| `TextListField` | Page | A short list of the user's own words, such as skills | `ChipSearchField`, to search | Empty, with suggestions, a word that is there already |
| `Suggestions` | Page | The list under a field that offers likely answers | `Select`, when only the listed answers count | Waiting, none, failed. The field works on without them |
| `CheckMenu` | Page | Things to turn on and off, behind one button | `Menu`, for things to do | Some on, all on |
| `ChoiceMenu` | Page | How a list shows, such as its grouping, behind one button | `Select` in a form | Each choice |
| `AmountField` | Some | A sum of money or another number with a unit. The user's own typing stays as it is | `TextField`, for a number without a unit | Not a number, lowest and highest |
| `FilePicker` | Some | Chooses files from the computer | Attached files, to show those already added | Nothing chosen, several, wrong kind, too large, failed |
| `DateField`, `TimeField` | Some | A day or a time, typed or picked | `Calendar`, to look at events | Empty, not a date, out of range, open, other date orders |
| `GreyTextInArea` | Some | The likely end of the sentence in grey, which Tab accepts | `Suggestions`, for whole answers | Shown, accepted, dismissed with Escape |
| `AppearanceChoices` | First | Light, dark or the same as the system, a theme, and how round corners are. In a menu and in Settings | Not two copies of the same choices | Each choice applied at once |

## Words about a thing

The smallest parts, and the ones that are confused most often.

| Part | When | For | Use instead | States to draw as well |
|---|---|---|---|---|
| `Badge` | Page | What a thing is, in a word or two: a tag, a kind | `StateLine`, for how it stands. `Count`, for how many | Long word, on a card, on a chosen row |
| `BadgeList` | Page | The tags of one record, and how many more there are | `TextListField`, to change them | None, one, too many for the line |
| `Count` | Page | How many there are, beside a name | `Badge`, for a word | 0, 9, "99+" with the full number read out |
| `StateLine` | First | How a thing stands: a mark, words, and what to do next | `Notice`, for news about the whole page | Plain, ok, warning, error |
| `Avatar` | Page | The photo or the initials of a person | `ServiceLogo`, for a company | Photo, initials, no name |
| `PlainText` | First | Text from outside the app, with hidden characters shown and links not live | Not text placed into the page as HTML | Right-to-left text, hidden characters |

## Lists and tables

| Part | When | For | Use instead | States to draw as well |
|---|---|---|---|---|
| `RecordList` | First | Rows that open something, with the arrow keys between them | `DataTable`, to compare by columns | One, many, chosen, open |
| Row of a record | First | One record on one or two lines. Write one for each kind of record, all on the shared frame of `RecordList` | Not a card for each record | Unread, chosen, open, long title, missing values |
| `ListHead` | Page | The title of a list, with a note and one link | `PageHead`, for the page | Each heading level |
| `DataTable` | Page | A long list that people compare, with search, filters, sorting and columns | `RecordList`, when nobody compares | Loading, empty, no match, failed, one row, thousands of rows |
| `TableRows`, `NarrowRows` | Page | The two layouts of a table: columns, and rows for a narrow place | Not a table that scrolls sideways on a phone | Each width, and the change from one to the other |
| `TableWithoutRows` | Page | What a table shows without rows, below its headings | Not an empty table | Loading, empty, no match with a way back |
| `ColumnMenu`, `ColumnEdge` | Some | Which columns show, which stay in view, and how wide they are | Not a setting far from the table | All shown, one pinned, narrowest, by keyboard |
| `RowBox` | Some | Ticks rows for an action on several. Shift ticks all between | `Checkbox`, in a form | None, some, all, over several pages |
| `SelectionBar` | Some | What can be done with the ticked rows, and how many are ticked | `Menu`, for one row | One, many, some on other pages, working, done, failed |
| `FilterPanel`, `ActiveFilters` | Page | All filters behind one button that counts them, and a button to turn off each | Not filters that need an Apply button | None on, several on, no match |
| `Pager` | Page | Goes through a long list page by page | Not endless scrolling, where people look for a place again | First, last, one page, narrow |
| `ScrollMark` | Some | A mark beside the scroll bar, where a list has something to see | Not a second scroll bar | None, several, close together |
| `AnswerList` | Some | Questions and answers, one under the other | `DataTable`, for answers that people compare | Missing answer, long answer |

## Waiting, news and failure

| Part | When | For | Use instead | States to draw as well |
|---|---|---|---|---|
| `LoadingArea` | First | Holds the place of a list with grey rows until it comes | `BusyLine`, for work. `Notice`, for a load that failed | Loading, arrived, arrived empty |
| `BusyLine` | Page | Work whose end nobody knows, after half a second | `ProgressBar`, for a known share | Before it shows, shown, done |
| `ProgressBar` | Page | Work that ends, with a share that the app knows | `BusyLine`, when the share is not known. Never show a guess | 0, part, done, stopped |
| `Meter` | Some | How much of a limit is used up | `ProgressBar`, for work | Low, near the limit, over it |
| `Notice` | First | News about the page: what happened, what it means, what is safe | `Card` that asks, for a yes or no | Plain, ok, warning, error, new and read out |
| `EmptyState` | First | What is missing, how something gets here, and one next step | Not an empty page | First visit, after a search, after deleting all |
| `UndoLine` | Page | Says what was done, with Undo | `ConfirmDialog`, when a step cannot be undone | Shown, undone, too late |
| Failed change | Page | A change that was not saved, with the words of the user kept and "Try again" | Not a message that goes away by itself | One, several, tried again |
| Failed page | First | What shows when a page breaks or its address leads nowhere, with a way back | `Notice`, when the rest of the page still works | Broken, not found, no access |
| Reminder card | Some | A notice over the edge of every page, at its time | `Notice`, for news of one page | One, several, late |
| Working figure | Some | A small moving figure while an agent works | `BusyLine`, for other work | Each action, stopped, reduced motion as a still picture with words |

## Containers and overlays

| Part | When | For | Use instead | States to draw as well |
|---|---|---|---|---|
| `Card` | Page | One thing that stands on its own, with what can be done with it. Never a card in a card | A list or a table, for many of a kind | Asks for an answer, long content |
| `ExpansionPanel` | Page | What few people need, or need once | The page itself, for anything to act on. `Tabs`, for one of several | Closed with a summary, open, found by the browser's search |
| `ConfirmDialog` | First | Asks before a step that cannot be undone | `UndoLine`, when a step can be undone | Danger, needs a tick first, busy, failed |
| `OptionsPopover` | First | Holds the list of a `Select`, `Menu` or field: beside its button, or as a sheet on a phone | Not a second popover | Above and below, near each edge, sheet |
| `Tooltip` | Page | The name of a control that shows only an icon, on hover and on focus | Help under the field, for anything people need to read | Near each edge, by keyboard, dismissed with Escape |
| `DockedPanel` | Page | A tool or a record that stays open beside the page | `ConfirmDialog`, for a question | Open, narrow window, over the page on a phone |
| `PanelSwitcher` | Some | The strip of tools at the edge, with the open one beside it | `Tabs`, for views of the page itself | None open, one open, with a count |
| `PanelEdge` | Some | The edge that makes a panel wider, by mouse, finger or keys | Not a fixed width | Narrowest, widest, back to usual |

## Page and navigation

| Part | When | For | Use instead | States to draw as well |
|---|---|---|---|---|
| `Sidebar` | First | The pages of the app, down the left edge, in groups that can close | `Tabs`, for the parts of one page | Chosen page, closed group that holds it, only icons, counts |
| `PageRow` | Page | The same pages in one line, for a window without room for the `Sidebar` | Not a menu that hides every page, when some fit in the line | Chosen, too many for the line |
| `TabBar` | Page | The main pages along the bottom of a phone | `Sidebar`, on a wide window | Chosen, with a count |
| `PageHead` | First | The name of the page, its summary, search and main button. It stays in view | Not a heading of each page's own | One line, with tabs, with a trail, narrow |
| `Breadcrumbs` | Page | The way to a page that lies inside another | Nothing, on a page that the side menu already lists | One step, long names, narrow |
| `Tabs` | Page | Views of one page without an address | `PageTabs`, when each has an address | Chosen, too many for the line |
| `PageTabs` | Page | Parts of one page with an address each, so that Back works | `Tabs`, for views without an address | Chosen, narrow |
| `ProfileMenu` | Some | Who is using the app, and the way to another profile | `Menu`, for things to do | One, several, long name |
| `ThemeMenu` | First | The button that opens `AppearanceChoices` | Not a button that only switches between light and dark | Open, narrow |
| Skip link | First | Jumps past the navigation to the page, as the first stop of the Tab key | `Link`, inside a page | Hidden, focused |

## Writing

| Part | When | For | Use instead | States to draw as well |
|---|---|---|---|---|
| `TextEditor` | Some | Text with formatting, saved as Markdown | `TextField` with several lines, for plain text | Empty, long, pasted text, read only |
| `EditorToolbar` | Some | The formatting tools, pressed while the cursor is in their formatting | Not shortcuts alone | Each tool on, too narrow for all |
| `EditorLinkForm` | Some | Adds or changes a link in the text | Not a browser prompt | New, existing, not an address |
| `ChangedWords` | Some | Old words beside new ones, with the reason | Not colour alone | Added, removed, no reason given |

## Chat and agents

For an app where an AI answers or acts. What the agent may do alone is a decision for the owner, not for a component.

| Part | When | For | Use instead | States to draw as well |
|---|---|---|---|---|
| `ChatLog` | Some | The conversation, which follows the newest line until the reader scrolls up | `RecordList`, for the list of earlier chats | Empty, answering, stopped, failed, long |
| `ChatComposer` | Some | Where the user writes. Enter sends, and Shift with Enter adds a line | `TextField`, for text that is not sent | Empty, attached files, answering with Stop, no AI connected |
| `ChatTabs` | Some | Several chats, and the way to earlier ones | `Tabs`, for views of a page | One, too many for the line, one still answering |
| `ChatAction` | Some | What the AI did in the app, with Undo | Not a sentence of the AI that says so | Done, undone, failed |
| Records in an answer | Some | Records that an answer names, as rows that open them | Not links in the text | One, several, one that is gone |
| `ApprovalCard` | Some | The frame of every question that an agent must ask before a step | `ConfirmDialog`, for a step of the user | Waiting, yes, no, out of date |
| Message approval | Some | A whole message and who gets it. Nothing is sent before the yes | Not a summary of the message | Long, attachments, changed since |
| Submit approval | Some | A filled-in form before it is sent. A yes counts once, for the form as it is now | Not a yes for all forms | Missing answer, changed since, sent |
| `AgentRunHeader` | Some | Where the work of the agent stands, and Stop, always in view | `BusyLine`, for work that nobody has to stop | Working, waiting for the user, stopped, done, failed |
| `HandoffCard` | Some | A step that only the user can do, such as signing in, and the button to go on | `Notice`, for news without a step to do | Waiting, done, given up |
| `MissingAnswer` | Some | A question of a form that the user answers once, for the agent to fill in | Not a guess of the agent | Each kind of field, kept for next time |
| Engine line | Some | Which AI answers, what it costs, and the way to change it | Not a setting out of sight | None, on this computer, with a key, limit reached |

## Calendar, files and history

| Part | When | For | Use instead | States to draw as well |
|---|---|---|---|---|
| `Calendar` | Some | Month, week, day and list, with the same events | `DataTable`, when dates are not the point | Empty, today, many on one day, narrow |
| `CalendarEvent` | Some | One event, as tall as it is long, and at least 44 px on a phone | `Badge`, for a word about a thing | Short, overlapping, past, being moved |
| `FilePreview` | Some | Shows a picture or a PDF inside the app | Not a download, to look at once | Loading, several pages, cannot be shown |
| Attached files | Some | Files beside a text, with their kind and size | `FilePreview`, to look into one | One, several, too large, being read |
| `Timeline` | Some | What happened to one record, newest or oldest first | `RecordList`, for records that open | One entry, long, a gap in time |
| Step map | Some | The steps of a process, and where the record stands | `ProgressBar`, for one share | Current, skipped, waits for the user, narrow |

## Behaviour that several parts share

Build each of these once, beside the components, and let every part use it.

| Behaviour | Why it is shared |
|---|---|
| Reading a changed count out | Search, filters and tables all need it, and each one alone reads it twice or never |
| Moving between rows with J and K | Every list has the same keys, and none of them may take a letter from a field |
| Keeping the focus when the layout changes | A focused row goes away when columns turn into narrow rows |
| Keeping the reader's place | Opening a panel changes the height of every row above |
| The height of the page's head | Table headings and focused fields must stay clear of it |
| Knowing the width of a place | A part beside an open panel is narrow in a wide window |
| Drawing only the rows in view | A list with thousands of rows is slow without it |
| Keeping what the user chose | Filters, columns, widths and open panels come back on the next visit |

## Parts that belong to one app

Rows and approvals for a certain kind of record are made from the parts above. For example, a shop could have rows for orders, customers and returns, each a short file on the frame of `RecordList`. Give such a part the name of its record, and keep it out of the shared list.

## Keep the list true

- A new shared part gets a row here in the pull request that adds it, with "Use instead" filled in.
- A part that was built and never used is removed from the code and from the list.
