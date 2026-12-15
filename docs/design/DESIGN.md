# Design guide

How the app should look and behave, and the lessons behind it. The exact values, components, click behaviour and the done checklist are in [RULES.md](RULES.md). Read this before changing any screen. Product rules are in [INSTRUCTIONS.md](../../INSTRUCTIONS.md); the decisions and why are in [DECISIONS.md](DECISIONS.md).

## Who it is for

Accountants at an Indian CA firm (about 500 people) who file returns and track deadlines all day. They care about speed and function, not decoration. **Minimal, clean and fast comes before anything else.** When a screen feels crowded, remove or merge before adding.

## Tokens (`src/app/globals.css`, `:root`)

The old token names are kept so existing screens keep working; their values changed.

| Token | Value | Use |
| --- | --- | --- |
| `--bg` | `#F8F6F2` | Page |
| (white) | `#FFFFFF` | Cards, dialogs, inputs |
| `--linen` | `#F1ECE4` | Project bands (`.pband`) |
| `--line` | `#E2DBD0` | Borders and dividers |
| `--soft` | `#EFEAE2` | Hover fills, quiet chips |
| `--ink` | `#2E2B28` | Text |
| `--mut` | `#6B655F` | Secondary text |
| `--blue` | `#56684C` | **The accent (dark sage).** Buttons, links, focus, selected. The name is historical. |
| `--blue2` | `#45553D` | Accent hover |
| `--pick` | `#E6ECE0` | Selected or current fill |
| `--red` | `#B3261E` | Late, errors, destructive |

Status boxes (`.tag`, from `TAG` in `src/lib/labels.ts`):

| Status | Class | Background / text |
| --- | --- | --- |
| Not started | (none) | `#F0ECE6` / `#5C564F` |
| In progress | `.p` | `#E5EBF1` / `#38567A` |
| Submitted | `.s` | `#F7EDD9` / `#7A5518` |
| Reviewed and closed | `.d` | `#E6ECE0` / `#3F5636` |

Late shows in red text on the due date (`whenDue()` in `labels.ts`), never as a status.

Type: **IBM Plex Sans** (400 to 700) for everything, numbers with tabular figures. No monospaced faces, no all-caps labels.

## Screens

- **Team page** (`src/app/(app)/teams/page.tsx`, `src/components/SubList.tsx`): projects as linen bands; inside, one tool line (Select all, search, Filter, + Add subproject), then rows: subcode, name, due, doer → reviewer, status box, ›. Everything but the status edits in place.
- **Work window** (`src/components/SubDialog.tsx`): name; client | code; status and due chips; doer and reviewer pickers with icons; latest comment with history on hover; date filed, ack. no., files, comment box; Submit for review / Not applicable (doer), Reviewed, close / Send back (reviewer).
- **Admin screens** (Projects, Groups, a group, To close, People & teams, project page): built from the same parts as My work and the team page. Title and actions in `.head.mb`; views as `.wbar`/`.wtabs` underline tabs with count badges; lists as `.tbl`, styled like `.srow` (quiet header, sage code, name as link, `.reg` line under it). `ProjectTable.tsx` is the one project list (Projects and a group's page). Project progress comes from `projectState()` in `labels.ts`, as words. Dates use `fdy()`.
- **My work** (`src/app/(app)/work/page.tsx`): one bar with underline tabs and count badges, and on the right the search and a two-icon view switch. By week is the board (`WorkBoard.tsx`); By project reuses `SubList` inside project bands.

## Lessons (hold beyond one screen)

- **A familiar tool is a reference, not a template.** Copy the habits people value (editing in place, keyboard flow), not the chrome.
- **Edit where the value is shown.** If a value can change, clicking it changes it. No "Change" link, no second menu.
- **Show the latest, reveal the rest.** One line for the newest comment; the full history on hover or focus, with an icon and a count so people know it's there.
- **Fix form controls to the light theme.** In a dark-mode browser, unstyled inputs and selects turned dark on a light page. Set `color-scheme: light` and white backgrounds.
- **Let the click open the calendar itself.** `showPicker()` is blocked inside cross-origin frames, so a separate calendar button did nothing there. Stretch the native `::-webkit-calendar-picker-indicator` over the whole field, invisibly. Date fields start at a sensible default (today).
- **Different jobs need different looks.** My work (personal list) and the team page (shared grid) share rows and colours, but their headers differ to fit their job.
- **Give each colour one job.** Sage means "act here" or "selected". Red means late or error. Status colours appear only in status boxes.
- **Check contrast, don't judge it.** The palette's own sage (`#97A68E`) fails with white text, which is why the accent is the darker `#56684C`.
- **Status boxes mean subproject status only.** The first admin screens used the In progress blue box for "Waiting to close" and the closed green for a closed project. Read as subproject statuses, they mislead; a project's state is words.
- **One job, one control.** A "No access" level and an Access switch both took access away. The switch keeps that job; the level picker only sets levels.
- **Build for the firm's size, not the seed.** Lists of people, groups and projects need a search, and a member picker needs its own search: 500 people as bare checkboxes in a pop-up is unusable.
- **Disabled must look disabled.** Buttons had no disabled style, so a required note looked optional until the click failed.
- **CSS specificity bites.** A type selector like `input[type=date]` can override a class on the same element. Scope with a parent class (`.dwrap input.dpick`).
