# Acupro Practice: instructions and tags

The rules the app is built to. Keep to these when changing anything, and add new instructions here.

## The four status tags

A subproject has exactly these four statuses. No others.

| Tag | Means |
| --- | --- |
| **Not started** | Nobody has worked on it yet. |
| **Work in progress** | The doer is working on it. |
| **Sent for review** | The doer has sent it to the reviewer. |
| **Reviewed and closed** | The reviewer has checked and closed it. |

- **Send back:** when the reviewer sends work back, it goes to **Work in progress**. There is no "Sent back" tag.
- **Not applicable:** the subproject closes, and its date filed shows **NA**.
- **Starting work:** there is no Start work button. When the doer uploads a file, Not started becomes Work in progress.

## People and structure

- Work is organised as team → project → subproject.
- There are four levels:
  - **Partner** sees all teams.
  - **Admin** handles people, teams, client groups and projects (create, import, close). The admin does no client work: subprojects are view only.
  - **Manager** runs their team.
  - **Member** sees only their own work.
- There are **no approvals anywhere**, except closing a project (see below). Projects and subprojects are live as soon as they are added.
- Manager and member screens look mostly the same.

## Look and feel

- Aesthetics, decluttering and simplicity come first. Nothing cluttered.
- Pop-ups are small and simple. Prefer editing in place, like Excel.
- Reference screenshots are for **inspiration** (layout and sorting), not to copy. Redesign in the app's own style.
- Remove anything that doesn't earn its place: labels, help text, extra buttons, extra counts.
- **Top bar:** a clean, light floating bar with the Acupro mark, the page links, and your name and role with a sign-out icon.

## Teams page

- The header shows just the team name, with project search on the right. No name label, help text or summary counts.
- **Search** finds projects by name, code or client.
- By default each project shows only **Not started** and **Work in progress**.
- **Sent for review** and **Reviewed and closed** appear through the **Filter** button, which sits in each project's "Select all" line.
- A project's count shows only open work (Not started plus Work in progress), as "N open".

## Adding subprojects

- Add them like rows in Excel: open the row with **+ Add subproject**, type the name, Tab across, and press Enter to add. Esc clears the row, or closes it when it's empty.
- The row has name, due date, doer, reviewer, Add and ×. There is **no type picker**; new subprojects are saved as Statutory.

## Due dates

- A due date can be changed by clicking it and editing it in place, like an Excel cell. No pop-up.

## Filing pop-up (doer)

- **Date filed** is prefilled with today's date.
- **Tab** moves through the fields.
- On the paperclip, **Enter** opens the file upload. After the upload, **Enter** sends the work for review.
- The buttons are **Send for review** and **Not applicable**.
- For the reviewer, the buttons are **Reviewed, close** and **Send back**.

## My work

- Tabs: **To do** and **To review** only. No Submitted or Closed section.
- Sorted into three columns of cards: **This week**, **Next week** and **Later**.
- There is no "+ Subproject" button on this page.

## Activity log

- Grouped by project.
- Team members can read their own team's log.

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
- **Closing:** a project can go for closure **only when every subproject is reviewed and closed** (Billing and archive included; one closed as Not applicable counts as closed). Then the team's manager (or a partner) can **send the project to the admin to close**. Members see only their own subprojects, so the line is not shown to them. The admin reviews it, then either **closes the project** or **sends it back** with a note (the note shows only to the team, not to the admin or partners) (the project becomes active again and Billing and archive goes back to Work in progress).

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
