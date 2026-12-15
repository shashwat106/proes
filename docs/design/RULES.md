# Design rules

The full rulebook for how this app looks and behaves, down to the pixel. **Read it before you design, build or change any screen**, and check your work against the checklist at the end. When the existing screens and this file disagree, ask; don't pick one silently.

**Which source wins:**
1. `INSTRUCTIONS.md`: the product rules.
2. `docs/design/DECISIONS.md`: what was decided, and why.
3. This file and `DESIGN.md`.
4. Advice from any design skill.

Skills give general taste. This file is what this app has actually settled on.

All values below are taken from `src/app/globals.css` as of the admin redesign (PR #2). If you change a value there, change it here in the same commit.

---

## 1. What we are building, in one breath

An internal work tracker for about 500 accountants who file returns and chase deadlines all day. They want speed and function, not decoration.

- **Minimal, clean and fast comes first.**
- When a screen feels crowded, remove or merge before you add.
- Nothing on screen should need explaining.

## 2. Colour

### Tokens (`:root`)

| Token | Value | Job |
|---|---|---|
| `--bg` | `#F8F6F2` | Page background |
| white | `#FFFFFF` | Cards, dialogs, inputs, menus |
| `--linen` | `#F1ECE4` | Project bands (parent rows) |
| `--line` | `#E2DBD0` | Card borders, header-row underlines, dividers between sections |
| `--soft` | `#EFEAE2` | Row dividers inside a card, hover fill, quiet chips, inactive badges |
| `--ink` | `#2E2B28` | All main text |
| `--mut` | `#6B655F` | Secondary text, column headers, icons at rest |
| `--blue` | `#56684C` | **The accent (dark sage).** Primary buttons, links, focus ring, selected state, codes. The name is historical; it is not blue. |
| `--blue2` | `#45553D` | Accent hover; text on `--pick` |
| `--pick` | `#E6ECE0` | Selected / current fill (active nav pill, active badge, "You" chip) |
| `--red` | `#B3261E` | Late, errors, destructive. Nothing else. |

### Fixed values used across screens

These are not tokens yet. Use exactly these values, never a near match. Add a new one only by adding a token.

| Value | Job |
|---|---|
| `#D3CBBF` | Border of inputs, selects, search boxes and outline buttons |
| `#CBC3B7` | Hover border on cards; dashed borders (drop zone, files) |
| `#FAF8F4` | Quiet fill: row hover in tables, the add row, footers, inactive board cards |
| `#F1F4EC` | Selected row (`.srow.on`), drop zone on hover |
| `#F3EFE8` | Hover fill in the top bar |
| `#857E76` | Placeholder text, struck-through old values, faint meta |
| `#A39B91` | Arrows and chevrons at rest |
| `#9C9388` | Checkbox border |
| `#F7EDD9` / `#7A5518` | Amber: "needs attention" (sent back, "Pick a level", due today chip) |
| `#FBEDEB` / `#EFCFCB` | Red fill / red border (late chip, bad import row) |
| `rgba(46,43,40,.38)` | Dialog overlay |

### Status boxes (subprojects only)

| Status | Class | Background | Text | Border |
|---|---|---|---|---|
| Not started | `.tag` | `#F0ECE6` | `#5C564F` | `#E2DBD0` |
| In progress | `.tag.p` | `#E5EBF1` | `#38567A` | `#CCD8E5` |
| Submitted | `.tag.s` | `#F7EDD9` | `#7A5518` | `#EBD8B2` |
| Reviewed and closed | `.tag.d` | `#E6ECE0` | `#3F5636` | `#CBD7C0` |

### Colour rules

- **Each colour has one job.**
  - Sage means "act here" or "selected".
  - Red means late or error.
  - Amber means "needs your attention".
  - Status colours mean subproject status.
- **Status boxes are only for the four subproject statuses.** Never use them for a project's state, a level, a count or a label. A project's progress is words ("3 of 5 closed", "Waiting to close", "Closed", "No subprojects").
- **Late is red text on the due date, never a status box.** "Today" is bold ink.
- **Never show meaning by colour alone.** There is always a word too.
- **One filled sage button per view.** Everything else is outline, quiet, or a link.
- **Test contrast; don't judge it by eye.** Text must reach 4.5:1. The palette's light sage `#97A68E` fails with white text, which is why the accent is `#56684C`.
- **Form controls stay light**, even in a dark-mode browser: `color-scheme: light`, white background, ink text. This is already set globally; don't override it.
- **No gradients. No coloured page sections. No decorative colour.**

## 3. Type

- **One face: IBM Plex Sans**, weights 400, 500, 600 and 700. It is loaded in `src/app/layout.tsx` as `--font-plex`.
- **Tabular figures everywhere** (`font-variant-numeric: tabular-nums` is set on `body`).
- **Never** use a monospaced face, all-caps labels, letter-spacing on text (the only exception is the logo, at `-.01em`), or a second "characterful" font.

| Use | Size / line height | Weight | Colour |
|---|---|---|---|
| Page title (`h1`) | 30px / 1.15, margin `4px 0 0` | 700 | ink |
| Dialog title (`.dlg .hd h2`) | 20px | 700 | ink |
| Column / team heading (`.colhd h2`) | 18px | 700 | ink |
| Section heading (`h2`) | 17px | 700 | ink |
| Board column, import step heading | 16px | 700 | ink |
| Body | 15px / 1.5 | 400 | ink |
| Rows, tables, menus, buttons in tool lines | 14px | 400; names 500–600 | ink |
| Secondary (`.sm`), meta, hints | 13px | 400 | mut |
| Second line under a name (`.reg`) | 12px, block | 400 | mut |
| Column headers (`.srow.hd`, `.tbl th`) | 12px | 500 | mut |
| Status box, chip | 12px | 500 (tag), 600 (chip) | per table |
| Count badges | 11–12px | 600–700 | per section 6 |
| Inputs in forms and dialogs | **16px** (stops phones zooming) | 400 | ink |
| Inputs inside a row (in-place editors) | 13–14px | 400 | ink |

**What each weight is for:**
- 700: titles only.
- 600: names that open something, links, buttons, the active tab, codes.
- 500: inactive tabs and nav, column headers, quiet emphasis.
- 400: everything else.

A row uses at most **three levels**: the name (600), the plain value (400), and muted (400 mut). If you reach for a fourth, cut something.

## 4. Space, size and shape

### Page
- **Page width:** `.wrap.wide`, max 1320px; padding `20px 20px 64px`. Forms and the import page sit in `.narrow` (max 760px).
- **Top bar to content:** 30px (`.pillnav` margin-bottom).
- **Page header to content:** 22px (`.head.mb`). If tabs follow, the tab bar sits directly under it, with 22px below the bar.
- **Detail pages:**
  - The back link sits 10px above the eyebrow.
  - Below the title, the meta line (`.pmeta`) has a 10px top and 20px bottom margin.

### Control heights (keep to these exactly)

| Height | Used for |
|---|---|
| 44px | Primary controls: `.btn`, `.in`, `select.in`, `.search` in headers |
| 36px | Small buttons (`.btn.s`), segment buttons, bulk-bar selects, dialog close `×`, pickers in the work window (38) |
| 34px | Tool-line controls: `.search.sm2`, `.btn.add2`, the open button `.ob`, the view switch |
| 32px | In-place editors (`.ein`, `.duein`, `.pe select`), avatar in the top bar |
| 30px | Filter button (`.fbtn`) |
| 46px | Underline tabs (`.wtabs a`), "+ Add" bar (`.addbtn`) |

### Radius

| Radius | Used for |
|---|---|
| 16px | Top bar |
| 14px | Dialogs, board columns |
| 12px | Cards, bulk bar, drop zone |
| 10px | Buttons (44), inputs, search, menus, inner boxes (`.inset`, `.closeln`, `.lc`), toasts |
| 8px | Small buttons, tool-line controls, the view switch, `.ob` |
| 6–7px | Status boxes, menu items, in-place editors, filter button |
| 999px | Pills: chips, "You", "Manager", count badges |
| 50% | Avatars |

### Padding and gaps

| Where | Value |
|---|---|
| Header row (`.head`) | gap 16, bottom-aligned (`align-items: flex-end`) |
| Groups of controls (`.bar`) | gap 12 |
| Tool line inside a project (`.ltools`) | gap 8 |
| Subproject rows (`.srow`) | padding `9px 14px`; grid `28px 52px minmax(160px,1fr) 128px 200px 150px 40px`, column gap 12 |
| Project band (`.row.pband`) | padding `15px 20px`, gap `8px 16px` |
| Inset under a band (`.inset`) | margin `0 20px 16px 54px`, border 1px soft, radius 10 |
| Tables (`.tbl`) | `th` padding `8px 14px`; `td` padding `10px 14px`; 10px sideways on phones |
| Dialog | header `20px 20px 0`; body `16px 20px 20px`; fields 14 apart; width `min(460px, 100%)` |
| Form card (`.form`) | padding 24, two columns, gap `18px 20px`; one column below 640px |
| Field label | 13px/600, 6px under it; hint 12px mut, 5px above it |
| Empty state | padding 28, centred, 14px mut |

### Shadows (only these)

| Shadow | Used on |
|---|---|
| `0 6px 20px rgba(46,43,40,.06), 0 1px 2px rgba(46,43,40,.04)` | Top bar |
| `0 2px 8px rgba(46,43,40,.06)` | Card on hover |
| `0 8px 24px rgba(46,43,40,.12)` | Menus |
| `0 8px 24px rgba(46,43,40,.14)` | Bulk bar, toast |
| `0 12px 30px rgba(46,43,40,.18)` | Comment history pop-over |
| `0 24px 60px rgba(46,43,40,.25)` | Dialog |
| `0 1px 2px rgba(46,43,40,.12)` | Selected segment |

Cards at rest have **no shadow**, only a 1px `--line` border. Anything that floats (top bar, menus, bulk bar, toast, dialog) has both an edge and a shadow.

## 5. Page anatomy

Every page is built from one of three headers. Don't invent a fourth.

**A. List page** (Projects, Groups, To close, People & teams, Teams):
- `.head.mb`: the `h1` on the left; on the right, `.bar` holding, in this order, the **search**, then **secondary** actions (outline), then **the one primary** action (filled, last).
- If the page has views, `.wbar` follows with `.wtabs`: underline tabs with count badges. Extra info, such as "2 new people need a level", sits at the right end of that bar in amber 13px.
- Then one `.card` holding the list.

**B. Personal page** (My work):
- No visible title (`h1.sr` for screen readers).
- One lean `.wbar`: the tabs on the left; the search and the view switch (`.vsw`, two icons) on the right.

**C. Detail page** (a project, a group):
- `.back` link ("← Projects", 14px mut).
- An eyebrow line (`.eyebrow`): the code in sage 600, then the client or category in mut.
- The `h1`, with actions or state on the right.
- `.pmeta`: "Label **value**" pairs, 14px, gap `8px 22px`.
- Then the card.

**Rules for every header:**
- At most **three** things on the right of a header. If you need more, one of them belongs in the list's tool line instead.
- The primary action is the **rightmost** item in a header, and the **first** item in a dialog or form.
- No subtitles, help lines or summary counts under the title. Counts live in tab badges.
- **Left is "what this is", right is "what you can do".** Never centre page content, except empty states and the sign-in card.

## 6. Components

Use the existing class or component. If none fits, add one shared part, not a one-off. One button style, one dialog, one toast, one list.

### The four "pill-like" controls are deliberately different

Three controls drawn as identical grey pills read as clutter. Each job has its own form:

| Job | Form | Class |
|---|---|---|
| Go to another page | Pill in the top bar; active is `--pick` fill with sage 600 text | `.pillnav .navl` |
| Switch a view of the same list | Underline tab: 16px, 500 mut; active is ink 600 with a 2px sage underline; count badge after the label | `.wbar .wtabs` |
| Switch layout (week / project) | Two-icon switch, 38×34; active is `--pick` fill | `.vsw` |
| Pick one option inside a form | Segmented control on a `--soft` track; active is white with a shadow | `.seg` |

- **Count badges:**
  - In tabs: 12px/600, padding `0 7px`, radius 9, on `--soft` with mut text; on the active tab, `--pick` with `--blue2`.
  - In the top bar (`.nbadge`): 18px round, sage with white text, used only for work waiting on you (To close).
- Never use pill tabs inside a page (the old `.ptabs` was removed).

### Buttons
- **`.btn`, primary:** sage fill, white 14px/600, height 44, padding `0 18px`, radius 10. Hover is `--blue2`. One per view.
- **`.btn.o`, secondary:** white, `#D3CBBF` border, ink text. Hover is `--soft`.
- **`.btn.q`, quiet:** no fill, mut text (Not applicable, Clear).
- **`.btn.s`:** the small size (36 high, 13px, radius 8). Use it inside rows, lines and bars.
- **`.btn.add2`:** the tool-line add button (34 high).
- **`.lnk`:** a text button in sage 600, for minor actions in running text ("+ New group", "Download template").
- **Disabled:** opacity .5, default cursor, no hover change. A required field keeps its button disabled until it is filled, so the requirement is visible before the click.
- **Labels:**
  - A verb plus an object, in sentence case: "Create project", "Send back to the team", "Import 12 subprojects".
  - "+ " is the prefix for creating something: "+ Create project", "+ Add subproject".
  - Never write "Submit", "OK" or "Yes".

### Search
- **In headers (`.search`):** 44 high, 260 wide, magnifier icon, white, `#D3CBBF` border. Focus gives a sage border and a `rgba(86,104,76,.15)` outline.
- **In tool lines (`.search.sm2`):** 34 high, 210 wide.
- **Behaviour:**
  - Filters as you type (250 ms delay).
  - Esc clears it.
  - The search term stays in the address (`?q=`), so it survives reloads and back.
  - The placeholder says what it searches: "Search projects", "Search groups", "Search people".
- **Every list that can grow past one screen has a search.** Build for 500 people and hundreds of projects, not for the seed data.

### Filter
- `.fmenu` is a `<details>` with `.fbtn`: a funnel icon and "Filter".
- When the filter is not on its default, the button reads the active filter ("Submitted, Mine") and turns `--pick` with sage text.
- The menu: `.menu` holding `.mitem` links. The current item is sage 600 with a ✓.

### Lists

There are two shapes, and they share one rhythm:

**Subproject rows** (`.srow`, `SubList`):
- A grid with a header row (`.srow.hd`).
- The columns, in order:
  1. Checkbox
  2. Subcode
  3. Name
  4. Due
  5. Doer → reviewer
  6. Status box
  7. `›`
- Selected rows are `#F1F4EC`.

**Every other list** (`.tbl`, `ProjectTable`):
- Header: 12px/500 mut, `--line` underline.
- Rows: `--soft` dividers, `#FAF8F4` on hover.
- First column is the code or number, in sage 600 (`.num`).
- The name is the link: ink 600, sage on hover (`.pl2`). A second line under it (`.reg`) holds the client or email.
- Numbers and money are right-aligned (`.r`).
- On phones, columns marked `.hide` disappear.
- Switched-off rows (`tr.off`) turn mut.

**Rules for all lists:**
- **Column order** goes from what it is to what to do:
  1. Code
  2. Name (with client under it)
  3. Team
  4. Dates
  5. Progress or status
  6. Money
  7. Action (`›` or one small button)
- **Don't repeat what the context shows.** Inside a project band, rows show only the subcode, because the project code is in the band.
- **A parent must look different from its children.** Project bands are linen, 15px/600, padded `15px 20px`, with a ▸/▾ chevron. Subproject rows are white, 14px, and indented in an `.inset` box.
- **The last column** is a 34×34 ghost button (`.ob`) with a chevron, or a single `.btn.s` ("Review"). Never more than one action per row; everything else is edited in place.

### In-place edit cells
- At rest: plain text in a button (`.ecell`). On hover, it gets a `--soft` fill and an underline (3px offset), so it reads as clickable without looking like a field.
- When editing: a 32px field (`.ein`) with a sage border and a `rgba(86,104,76,.15)` ring.
- A value that still needs setting shows the action in amber ("Pick a level", `.ecell.need`). "Not set" is for optional values.

### Status box (`.tag`)
12px/500, padding `3px 9px`, radius 6, 1px border, colours from section 2. One per row, in the status column.

### Chips and small labels
- **`.chip`** (999px radius, 12px/600, `--soft` background) holds counts in a preview ("12 ready"). `.chip.ok` is sage; `.chip.no` is red.
- **"Manager" and "You" (`.tmgr`, `.you`):** 11px/600 sage on `--pick`, 999px radius.

### Cards
White, 1px `--line` border, radius 12, no shadow. A list lives in exactly one card. **No cards inside cards**: the only exception is the `.inset` box under a project band.

### Dialogs (`.ov` + `.dlg`)

Small and simple: max 460px wide.

- **Layout:**
  - Header: the title (20px/700), with a 13px mut line under it ("Client | code"), and `×` (36px) at the right.
  - Body: the fields, 14px apart.
- **Buttons:**
  - One row at the bottom, **left-aligned**, in this order: primary, then outline (Cancel or the alternative).
  - This matches the work window: "Reviewed, close" then "Send back".
- **Opening and closing:**
  - Clicking the overlay, Esc, or `×` closes it.
  - The first field is focused, or the primary button when there is no field.
- **Fields that only one action needs appear only for that action.** The note box appears after "Send back", not before.
- **Long pickers get their own search and a fixed height:** 240px scroll (`.mlist`).
- **Never use the browser's `alert` or `confirm`.**

### Forms
- `.form`: two columns, with labels above the fields. Group sections with `.sec`: a top divider and a 13px/600 mut label.
- **Date fields** are the browser's own picker, with the calendar icon (`.datef`). One click anywhere opens the calendar: the native indicator is stretched over the whole field, because `showPicker()` is blocked inside frames. They start at a sensible default (today) where one exists.
- **Money input** is right-aligned (`.in.r`) and displayed as `₹ 4,50,000` (`inr()`, en-IN grouping).
- **Required fields:** say what's missing next to the field, in red 13px (`.err`, `role="alert"`), and keep the button disabled until it's filled.
- **No helper text under every field.** Add a hint only where a value is not obvious ("The project is due by this date").

### Messages
- **Saved and done:** a quiet toast at the bottom centre (`.toast.fl`), 14px, white with an edge and a shadow. It names what changed ("Saved Riya Shah."), leaves after 4 seconds, and has a Close link.
- **Small results inside a list:** a 13px mut line under the list (`role="status"`).
- **Errors:** red 13px, right next to the thing that failed.
- **Project lines** (`.closeln`): a radius-10 band at the bottom of a project, with a tick icon.
  - Sage-green: ready to close.
  - `--pick`: waiting.
  - Amber: sent back.
  - At most one action button, `.btn.s`, on the right.

### Empty states
They say **what is empty and why**, naming the filter or search:
- "No project matches "gst"."
- "Nothing in Waiting to close matches…"
- "Nothing submitted."

Never just "No data". If there is a next step, name it: "No groups yet. Create one to start adding projects."

### Other parts
- **Bulk bar** (`.bulk`): sticks to the bottom (16px) while rows are selected. It shows "N selected", then Doer, Reviewer, Due, **Change**, **Clear**.
- **Menus** (`.menu`): white, radius 10, padding 6, 12% shadow. Items are 9px × 12px with radius 6, and get a `--soft` hover.
- **Checkbox** (`.ck`): 16px, radius 4, `#9C9388` border. Checked is sage with a white tick.
- **Switch** (`.sw`): 38×22, sage when on, with a 0.15s thumb slide. It needs a spoken label ("Access for Riya Shah").
- **Avatars:**
  - Top bar: 32px, ink background, white 12px/600 initials.
  - Lists: 36px (`.av.s`), `--pick` background with sage initials.

## 7. Every click: how things behave

| You click / press | What happens |
|---|---|
| A top-bar link | Goes to the page. The current page is the filled pill. |
| A tab | Changes the address (`?show=`, `?tab=`) and the list; the search term is kept. Instant, no animation. |
| A project band | Opens or closes it (`<details>`). On the team page the first one opens by default, and all open while searching. |
| A project name | Opens the project page. |
| A subproject name you can edit | Turns into a field with the text selected. **Enter or clicking away saves; Esc puts the old name back.** |
| A subproject name you can't edit | Opens the work window. |
| A due date | The calendar opens straight away. Picking a date saves it. No pop-up, no Save button. |
| Doer → reviewer | Two pickers appear. Each pick saves at once. Enter, Esc or clicking away closes them. |
| Level (People) | A picker appears. A pick saves at once. Esc or clicking away closes it. |
| Team cell (People) | A checklist menu. Each tick saves at once. A team the person manages stays ticked and greyed. |
| `›` at the end of a row | Opens the work window (or the edit dialog for a team). |
| A row checkbox | Selects the row. **Shift-click** selects a range; **Ctrl/Cmd-click on a row** adds or removes it. The bulk bar appears. |
| Select all | Selects every editable row that is shown (respecting search and filter). |
| + Add subproject | Opens the add row **at the top** of the list, focused on the name. Tab moves across: name → due (starts at today) → doer → reviewer → Add. **Enter adds** and keeps the row open for the next one. Esc clears the row, or closes it when empty. |
| Search | Filters as you type. Esc clears. |
| Filter | Opens the menu. A pick applies to the whole page and closes the menu. |
| Primary button in a dialog | Does the thing, closes the dialog, refreshes the page, and shows a toast where useful. |
| Esc / overlay / × on a dialog | Closes without saving. |
| Enter in a dialog form | Submits it (the form has an `onSubmit`). Enter in a search inside a dialog does nothing. |
| A disabled button | Nothing. It looks faded, so you knew before clicking. |

**General rules:**
- **Edit where the value is shown.** If a value can change, clicking it changes it. No "Change" links, no ✎ icons, no second menu.
- **Every in-place change saves immediately and is logged.** No Save buttons for single values.
- **Repeated actions are instant.** Ticking, sorting, filtering, moving between cells and switching tabs have no animation.
- **Keyboard flow matters as much as the look.** Tab order follows the visual order. Enter confirms, Esc backs out, everywhere.
- **A popup or menu never traps the page.** Clicking outside, scrolling (for floating menus) or Esc closes it.
- **The address holds the view:** tab, filter, search and picked teams. A reload or a shared link shows the same thing.

## 8. Hierarchy and balance on a single page

- **One focal point per view:**
  - The title on list pages; the tab bar on My work.
  - Only one filled sage button is visible in a view (a dialog counts as its own view).
- **Three levels of emphasis, no more:**
  - Strong: the title, names, the primary button.
  - Normal: values.
  - Quiet: muted meta, column headers.
  - Colour is extra meaning, not extra emphasis.
- **Align to columns:**
  - Every row in a list uses the same grid, so dates line up under dates and statuses under statuses.
  - Header labels sit exactly over their columns.
  - Codes have a fixed width (70–84px).
- **Right side of a row = state and action** (status, progress, `›`). **Left side = identity** (code, name).
- **Numbers line up:** tabular figures and right alignment for counts and money.
- **Group by space and lines before boxes:**
  - Use a `--soft` divider between rows and a `--line` border around a card.
  - Add a background (linen) only to mark a parent.
- **Spacing between sections is bigger than spacing inside them:** 30 (bar to page) > 22 (header to content) > 14–16 (within a card) > 8–12 (within a line).
- **Remove before adding.** Before adding a label, count, hint or button, look for one to remove or merge. Every element must earn its place.
- **Different jobs, different looks** (section 6). Two things that look the same must behave the same.

## 9. Words

- **Sentence case everywhere.** Plain, short, specific.
- **Terms:** subproject, project, team, group, doer, reviewer, close date, renewal date. Use exactly these.
- **The four statuses, exactly as written:** Not started, In progress, Submitted, Reviewed and closed.
- **Dates:**
  - "11 Jul" (`fd`), or "31 Mar 2027" when not this year (`fdy`).
  - For open work: "4 days late" (red), "Today" (bold), "Fri 18 Jun" within 12 days (`whenDue`).
  - DD-MM-YYYY only for import files.
- **Money:** `₹ 4,50,000` (en-IN grouping).
- **Codes:** project 20015; subproject 20015-003, shown as 003 inside its project; group G-001.
- **People:**
  - First name in rows ("Riya → Arjun"), full name in tables and dialogs.
  - "Not set" when nobody is picked.
- **No help text, no instructions on the page, no exclamation marks, no emoji.** Show text when something is wrong or empty.

## 10. Motion

The rules (from the project's Motion Rules):
- Motion only explains (where something came from, or what changed).
- **Repeated work is instant.**
- Ease out for entering and leaving, `cubic-bezier(0.23, 1, 0.32, 1)`; ease in-out for moving, `cubic-bezier(0.77, 0, 0.175, 1)`.
- Leaving takes about two thirds of entering.
- No bounce.
- Animate only transform and opacity.
- Every animation has a `prefers-reduced-motion` version (instant, or a short fade).

What exists today:
- The switch thumb: 0.15s.
- Hover colour changes: instant.
- Dialogs and menus: they appear without animation.

If you add motion:
- Name the durations as tokens; never write the numbers inside a screen.
- Start short: dialog about 150 ms in and 100 ms out; toast about 200 ms.
- Ask before shipping it. Fast, bouncy or long motion was rejected before.

## 11. Screen sizes

Desktop is the main screen. Phones are for reading and quick changes. Check every screen at **1366px, 1000px and 375px**.

| Breakpoint | What changes |
|---|---|
| ≤1000px | Team columns side by side stack into one |
| ≤860px | Subproject rows reflow to two lines; the header row hides |
| ≤760px | The top bar hides your name and the wordmark |
| ≤700px | Two-column grids become one |
| ≤640px | Forms go to one column; table columns marked `.hide` disappear; tabs tighten to 18px gaps and scroll sideways; header search fills the width |
| ≤480px | The top bar tightens further |

- Long names truncate with an ellipsis **only where the full text is available another way** (on hover, or on the page it opens).
- Tables scroll sideways inside their card (`.tblwrap`); the page itself never scrolls sideways.
- Check at 200% browser zoom.

## 12. Accessibility

- **Labels:**
  - Every control has a visible label or an `aria-label`.
  - Icon-only buttons have both `aria-label` and `title`.
  - Switches use `role="switch"` and `aria-checked`.
- **Focus:** a 2px sage outline with a 2px offset (`:focus-visible`), on everything. Inputs in dialogs use a 0 offset with a sage border.
- **State:**
  - The current page and tab get `aria-current`.
  - Dialogs get `role="dialog"`, `aria-modal` and `aria-labelledby`.
  - Errors get `role="alert"`; saved messages get `role="status"`.
- **Hidden things** take no clicks and are hidden from screen readers.
- **Everything works by keyboard.**

## 13. Code habits that keep it consistent

- **Styles live in `src/app/globals.css`**, in the section for their screen (comments mark each section). Use the existing classes before writing new ones.
- **Avoid inline `style={{…}}`** except a true one-off; if you write the same inline style twice, make it a class. A few inline styles remain from earlier screens; don't copy them.
- **New colours, sizes or durations become tokens** in `:root` first.
- **Reuse the shared parts:**
  - `SubList`, `ProjectTable`, `Tag`, `ProjectSearch` (takes a `label`)
  - `NameCell`, `DueCell`, `PeopleCell`, `TeamCell`, `AddRow`
  - `ProjectClose`, `GroupDialog`
  - The helpers in `src/lib/labels.ts`: `TAG`, `whenDue`, `fd`, `fdy`, `projectState`, `inr`, `groupNo`
- **Never compute a label or a date format inside a screen.** Add it to `labels.ts`.
- **Admin and member screens use the same parts.** A new screen for any role starts from section 5's anatomy.

## 14. Mistakes already made and fixed. Don't repeat them.

| Mistake | Rule it broke | Fix |
|---|---|---|
| Copying Excel's grid, name box, sheet tabs and status bar | A familiar tool is a reference, not a template | Keep its habits (in-place edits, keyboard), drop the chrome |
| Status boxes used for project states (blue "Waiting to close") | Each colour has one job | Progress in words via `projectState()` |
| Pill tabs, underline tabs and segments used for the same job | Different jobs, different looks | Section 6 table |
| Progress shown as text, a bar and a box on three pages | One way to show one thing | `ProjectTable` everywhere |
| DD-MM-YYYY on some pages, "11 Jul" on others | One date format | `fd` / `fdy` / `whenDue` |
| No search on lists of people and groups | Build for 500 people | Search on every growing list |
| 500 people as bare checkboxes in a dialog | Same | Picker with its own search and a fixed height |
| "No access" as a level and an Access switch | One job, one control | The switch alone removes access |
| A note box shared by Close and Send back | Ask only for what the action needs | The box appears after Send back |
| Buttons with no disabled look | Disabled must look disabled | `.btn:disabled` |
| Cancel before primary, buttons right-aligned | One button order | Primary first, left |
| A separate calendar button that did nothing in a frame | Let the click open the calendar | Stretch the native picker over the field |
| Inputs turning dark grey in a dark-mode browser | Fix controls to the light theme | `color-scheme: light` |
| Help lines under every field | Don't explain every step | Text only for errors and empties |
| Saved messages at the top of a long page | Feedback where the eye is | Bottom toast that leaves by itself |
| An action offered where it can't work (import on a waiting project) | Don't show what doesn't work | Hide it |

## 15. Checklist before you say a screen is done

1. **Header:** it uses anatomy A, B or C, and has at most three things on the right with the primary last.
2. **Primary button:** exactly one filled sage button in the view.
3. **Colours:** only token or listed values; status colours only in status boxes; red only for late and errors.
4. **Type:** IBM Plex Sans only, sizes and weights from section 3, three levels per row at most.
5. **Heights and radii:** from section 4, with nothing "nearly" 44 or "nearly" 10.
6. **Lists:**
   - The same grid and column order as the other lists.
   - Code in sage, name as the link.
   - Numbers right-aligned.
   - Empty states name the filter or search.
7. **Editing:** every editable value is edited where it's shown, saves at once, and supports Enter and Esc.
8. **Dialogs:**
   - Primary button first, on the left.
   - Esc, the overlay and `×` close it.
   - Fields appear only when needed.
   - The primary button is disabled until the form is valid.
9. **Words:** dates, money and codes use the helpers; sentence case; no help text.
10. **Search:** every list that can grow has one, and the address holds the tab, filter and search.
11. **Screen sizes:** checked at 1366, 1000 and 375px; nothing scrolls the page sideways.
12. **Light theme:** checked with the browser in dark mode; controls stay light.
13. **Keyboard:** Tab order is right; focus rings are visible; icon buttons have labels.
14. **Seen running:** you looked at it as **each role** that can see it (member, manager, partner, admin), with realistic data (long names, many rows, late items). "Built" is not "seen".
15. **Commands:** `npx tsc --noEmit`, `npx eslint src` and `npm run test:access` pass.
16. **Docs:** any new rule or value is added to this file and to `INSTRUCTIONS.md` in the same commit.

---

## 16. Skills and plugins to install

Install these so your Claude has the same tools as ours. **This file wins over any skill.** Skills give general advice; when a skill suggests a different font, colour, layout or animation, follow this file instead.

### Plugins for this repo (set up for you)

The repo's `.claude/settings.json` lists these plugins. When you open the repo in Claude Code and trust the folder, it offers to install them; say yes.

| Plugin | From | Use it for |
|---|---|---|
| `frontend-design` | `claude-plugins-official` (Anthropic) | Building and reshaping screens with intent |
| `ui-design-skills` (`ui-web`) | `rshzrh/ui-design-skills` | Building UI in React without the generic "AI" look |
| `ui-ux-pro-max` (`ui-ux-pro-max`, `design-system`, `ui-styling`, `design`, `brand`, `banner-design`, `slides`) | `nextlevelbuilder/ui-ux-pro-max-skill` | Checking a screen against UX rules (contrast, spacing, states) |

To install them by hand instead:

```
claude plugin marketplace add rshzrh/ui-design-skills
claude plugin marketplace add nextlevelbuilder/ui-ux-pro-max-skill
claude plugin install frontend-design@claude-plugins-official
claude plugin install ui-design-skills@ui-design-skills
claude plugin install ui-ux-pro-max@ui-ux-pro-max-skill
```

### Skills (user-level, in `~/.claude/skills`)

Install from GitHub with the skills CLI, for example:

```
npx skills add anthropics/skills
```

When it asks, pick the skills marked **Use** below. Copy the rest only if you want our full set.

**Use these on this app:**

| Skill | From | Why |
|---|---|---|
| `frontend-design` | `anthropics/skills` | Same as the plugin; either one is enough |
| `webapp-testing` | `anthropics/skills` | Drive the running app with Playwright to check a screen |
| `apple-design`, `review-animations` | `emilkowalski/skills` | Before adding or reviewing any motion |
| `code-review`, `tdd`, `diagnosing-bugs`, `prototype`, `domain-modeling`, `codebase-design`, `grilling` | `mattpocock/skills` | Reviewing changes, tests, hard bugs, trying a layout before building it, keeping terms straight |
| `ponytail-review` | `DietrichGebert/ponytail` | Catching over-built code before review |
| `find-skills` | `vercel-labs/skills` | Finding more skills |

**Installed on our side, but not for this app's look.** Don't use them on these screens; they bring their own styles or target other platforms:

| Skills | From | Why not |
|---|---|---|
| `design-taste-frontend`, `gpt-taste`, `high-end-visual-design`, `minimalist-ui`, `industrial-brutalist-ui`, `redesign-existing-projects`, `stitch-design-taste`, `image-to-code`, `imagegen-frontend-web`, `imagegen-frontend-mobile`, `brandkit`, `full-output-enforcement` | `Leonxlnx/taste-skill` (an older version; the repo now ships one `taste-skill`) | Agency and landing-page styles that fight our minimal look |
| `genjutsu`, `motion-design`, `design-dna` | genjutsu.athevon.dev, `LottieFiles/motion-design-skill`, `zanwei/design-dna` | Expressive motion and brand systems; we keep motion minimal |
| `gsap-*` (8), `threejs-*` (10), `remotion-*` (12) | `greensock/gsap-skills`, `CloudAI-X/threejs-skills`, `remotion-dev/skills` | Animation, 3D and video, none of which this app uses |
| `animate-expo` | `emilkowalski/skills` | React Native only |
| `algorithmic-art`, `canvas-design`, `theme-factory`, `slack-gif-creator`, `web-artifacts-builder`, `internal-comms`, `doc-coauthoring`, `mcp-builder`, `academy-guide`, `discernment-nudge` | `anthropics/skills` | Art, documents and other tools, not app screens |
| The rest of `mattpocock/skills` (`to-spec`, `to-tickets`, `triage`, `handoff`, `research`, `writing-*` and others) | `mattpocock/skills` | Planning and writing; useful, but not design |
| `ponytail`, `ponytail-audit`, `ponytail-debt`, `ponytail-gain`, `ponytail-help` | `DietrichGebert/ponytail` | Optional; the review skill above is the one that matters |
| `material-3`, `flutter-mobile-design`, `react-native-mobile-design`, `agent-skills-android`, `claude-android-ninja` | Project plugins in our notes folder | Android and mobile apps |
