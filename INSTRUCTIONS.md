# Acupro Practice: instructions and tags

The rules the app is built to. Keep to these when changing anything, and add new instructions here.
The design behind them (palette, screens, the decisions and why) is in [docs/design/DESIGN.md](docs/design/DESIGN.md) and [docs/design/DECISIONS.md](docs/design/DECISIONS.md).

## The four status tags

A subproject has exactly these four statuses. No others.

| Tag | Means |
| --- | --- |
| **Not started** | Nobody has worked on it yet. |
| **In progress** | The doer is working on it. |
| **Submitted** | The doer has submitted it to the reviewer. |
| **Reviewed and closed** | The reviewer has checked and closed it. |

- Each tag is a small coloured box: Not started grey, In progress blue, Submitted amber, Reviewed and closed sage green. Late is shown in red on the due date, not as a tag.
- **Send back:** when the reviewer sends work back, it goes to **In progress**. There is no "Sent back" tag.
- **Not applicable:** the subproject closes, and its date filed shows **NA**.
- **Starting work:** there is no Start work button. When the doer uploads a file, Not started becomes In progress.

## People and structure

- Work is organised as team → project → subproject.
- There are four levels:
  - **Partner** sees all teams.
  - **Admin** handles people, teams, client groups and projects (create, import, close). The admin does no client work: subprojects are view only.
  - **Manager** runs their team.
  - **Member** sees **all of their team's work** (not only their own), and their own work in any other team.
- **Anyone in the team can change any open subproject's name, due date, doer and reviewer**, on anyone's behalf, one at a time or in bulk. Partners and the team's manager can too. Every change goes to the activity log with who made it. Members still pick people only from the project's own team.
- Status actions stay with their owners: the doer submits, the reviewer closes or sends back; the doer or a boss marks Not applicable; the reviewer or a boss reopens.
- There are **no approvals anywhere**, except closing a project (see below). Projects and subprojects are live as soon as they are added.
- Manager and member screens look mostly the same.

## Look and feel

- Aesthetics, decluttering and simplicity come first. Nothing cluttered.
- Pop-ups are small and simple. Prefer editing in place, like Excel.
- Reference screenshots are for **inspiration** (layout and sorting), not to copy. Redesign in the app's own style.
- Remove anything that doesn't earn its place: labels, help text, extra buttons, extra counts.
- **Top bar:** a clean, light floating bar with the Acupro mark, the page links, and your name and role with a sign-out icon.
- **Palette: sage and linen** (decision 0014). Page `#F8F6F2`, cards white, project bands linen `#F1ECE4`, lines `#E2DBD0`, ink `#2E2B28`, muted `#6B655F`, accent dark sage `#56684C`. The CSS keeps the old token names (`--blue` is now the sage accent). Font: IBM Plex Sans, tabular figures.
- Accountants care about speed and function, not decoration: minimal, clean and fast comes first.
- **Edit where the value is shown.** Name, due date and doer → reviewer change in the row itself; no "Change" links behind menus.
- **Form controls are always light** (`color-scheme: light`, white backgrounds), even when the browser is in dark mode.
- **Date fields are the browser's own date picker**, and one click anywhere on the field opens the calendar (the picker indicator is stretched over the field; `showPicker()` is blocked inside frames).

## Teams page

- The header shows just the team name, with project search on the right. No name label, help text or summary counts.
- **Search** finds projects by name, code or client.
- Each project opens to one tool line: **Select all**, a **search within the project's subprojects**, **Filter**, and **+ Add subproject**.
- By default each project shows only **Not started** and **In progress**.
- **Submitted** and **Reviewed and closed** appear through the **Filter** button. The filter also has **Only work I do or review** (both roles).
- Rows: subcode only (the project number is already in the project's band), name, due, doer → reviewer, status, and **›** to open the work window.
- **Click the name** to rename it in place (Enter saves, Esc cancels). **Click the due date** to get the calendar. **Click doer → reviewer** to get two pickers; each pick saves.
- **Selecting:** tick a box; **Shift-click** a box selects the range; **Ctrl/Cmd-click** a row adds or removes it. The bulk bar changes **doer, reviewer and due date** together.
- A project's count shows only open work (Not started plus In progress), as "N open".

## Adding subprojects

- Add them like rows in a sheet: **+ Add subproject** in the project's tool line opens the row **at the top** of the list. Type the name, Tab across, and press Enter to add. Esc clears the row, or closes it when it's empty.
- The due date is a date field that **starts at today**; one click opens the calendar.
- The row has name, due date, doer, reviewer, Add and ×. There is **no type picker**; new subprojects are saved as Statutory.

## Due dates

- A due date is changed in place: one click on it opens the browser calendar, and picking a date saves. No pop-up.
- Open work shows "4 days late" (red), "Today", a weekday within 12 days ("Fri 18 Jun"), or the date.

## Work window (filing pop-up)

- Top: the name, then client | code, then the status box and the due date (changeable).
- **Doer and reviewer** are two pickers with person and check icons, right in the window; each pick saves at once.
- **Only the latest comment shows** (first name and text). If there are more, a history icon with the count sits on it, and hovering or focusing it shows the whole history.
- **Date filed** is the browser's date picker, prefilled with today, and cannot be later than today.
- **Tab** moves through the fields.
- On the paperclip, **Enter** opens the file upload. After the upload, **Enter** sends the work for review.
- The buttons are **Submit for review** and **Not applicable**.
- For the reviewer, the buttons are **Reviewed, close** and **Send back**.

## My work

- One lean bar under the top bar (no page title): **To do** and **To review** as underline tabs with count badges on the left; on the right the project search (project view only) and a two-icon view switch.
- **By week:** three columns of cards: **This week**, **Next week** and **Later**. To do is my open work as doer; To review is Submitted work where I'm the reviewer.
- **By project:** the team page's project sections, limited to my work. The tab picks my role (doer or reviewer); the Filter picks statuses (To do starts at open work, To review at Submitted). Projects with nothing matching are hidden.
- There is no "+ Subproject" button on this page.

## Activity log

- Grouped by project.
- Team members can read their own team's log.
- Every change is logged: status actions, comments, renames, due dates, doer and reviewer.

## Technical rules

- All writes go through database functions. The activity log is append-only.
- No service-role key in the app.
- `ALLOW_TEST_LOGINS` must never be set in production.
- **Sign-in is Google, firm accounts only: `@acuproconsulting.com` and `@bb.associates`.** A new account gets no access until the admin gives it a level. The sample accounts (`@acupro.in`) are local test data only.
- Before finishing a change, run `npx tsc --noEmit`, `npx eslint src` and `npm run test:access`.

## Projects and closing

Design: the "Acupro admin: projects" canvas. Admin nav: Projects, Groups, To close (with a count), Teams, Activity log, People & teams.

- **The admin creates projects** (partners can too; a manager for their own teams). The form asks for: project name, group name, team, close date, renewal date, fee basis, fee status and fee. The project code is given automatically.
- **No payment schedule** in the form.
- **Close date** is the project's due date. **Renewal date** is when the engagement comes up for renewal. They replace start and end dates.
- **Every new project gets one subproject automatically: "Billing and archive"**, due on the close date. It is the last step of the project.
- **Where it shows:** clicking a project name on My teams opens the project page (details plus subprojects). When **all** subprojects are reviewed and closed, a line appears at the bottom of that project on My teams, and on the project page, with **Send to admin to close**. Before that, nothing extra shows.
- **Billing and archive and imported subprojects start with no doer or reviewer** ("Not set"). Anyone in the team can pick them up and set doer and reviewer.
- **Closing:** a project can go for closure **only when every subproject is reviewed and closed** (Billing and archive included; one closed as Not applicable counts as closed). Then the team's manager (or a partner) can **send the project to the admin to close**. Members see the team's work but cannot send a project to close, so the line is not shown to them. The admin reviews it, then either **closes the project** or **sends it back** with a note (the note shows only to the team, not to the admin or partners) (the project becomes active again and Billing and archive goes back to In progress).

## Importing subprojects from Excel

- **The admin can import subprojects from an Excel file** (.xlsx or .csv, one row per subproject). A template is downloadable.
- **The import page is one card with two steps:** 1) where the subprojects go (One project / Several projects), 2) add the file, with the columns listed in order. After the file is read, a preview replaces the drop area and the Import button sits at the bottom.
- **Pick the project at the top of the import page** (opening the import from a project page picks it for you). Then the file needs only two columns: subproject name, due date (DD-MM-YYYY).
- Or leave it on "From the file": the first column is the project code, so one file can fill several projects.
- **The team is set once, when the project is created.** Every subproject in that project, imported or added, goes to that team automatically. A row with an unknown project code is shown in red and skipped; the rest import as Not started.
- No separate assignment screen: the team sets doer and reviewer with the existing **Select all** bulk change.

## Client groups

- **The admin creates client groups** from a simple pop-up: the **group number is given automatically** (G-001, G-002, …; it is not shown before saving, since the number is only fixed then), then the **group name** and the **client category** (for example Individual, HUF, Partnership firm, LLP, Private or Public limited company, Trust or society).
- The Create project form has a **+ New group** link under Group name.
- **Groups page:** one row per group (number, name, category, active and closed project counts). **Clicking a group opens its projects** (code, project, team, close date, renewal, progress, fee), with **+ Create project** that pre-fills the group.
- Group numbers: code 5001 shows as G-001. Numbers are never reused, so gaps can appear.

## People & teams (admin)

- **Teams on top**, as cards: each shows the team name, its manager and every member. Click a card to edit it.
- Below, **one people table**: Name, Email, Team, Level, Access (an on/off switch).
- **Team is changed in the table itself**: click the Team cell and tick or untick teams. Each tick saves at once. A team the person manages stays ticked; change its manager from the team card.
- No extra labels or help text on this page.

## Matching the round 8 demo (Acupro demo artifact)
- Partners land on **Overview**: a headline ("N statutory filings are late" and today's date), then five counts (Late filings, Filings due in 7 days, Submitted, Fees not final, Renewals in 60 days). Each count opens its own list. Partner nav: Overview, Teams, Activity log.
- Members' nav says **Team**, a manager's says **My team**. Under the name the header shows the level and the team ("Team member, Team A").
- My work cards: work the reviewer sent back shows their comment in red ("Arjun: …") until it is submitted again. On To review the card says "from <doer>". Dates within 12 days show the weekday ("Fri 18 Dec").
- Not-started work due more than 30 days out stays hidden behind "Show N more due after <date>", on the My work board and in each project on the Team page. Search shows everything.
- The Team page's project band shows the project number as a green pill, the name with the client under it, and "N open".
- The Activity log has just its title, no subtitle.
- The demo's made-up data and its "Signed in as" switcher are demo-only. Never add them to the app.
