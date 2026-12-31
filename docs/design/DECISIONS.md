# Design and product decisions (round 8)

A copy, for this repo, of the decisions in the project's notes vault (kept outside the repo). Each decision has the same number as in the vault. The vault's copy wins if they ever differ. All were made by us (Amogh, Shashwat and Claude) on 2026-12-15. The firm has still to confirm them.

Rules that come from these decisions are also in [INSTRUCTIONS.md](../../INSTRUCTIONS.md). The look is in [DESIGN.md](DESIGN.md).

## 0009: build on Shashwat's app, not on an Excel copy

- A screen that copied Excel (grid, name box, sheet tabs, status bar) was rejected on sight. Excel is no longer a reference.
- We keep Excel's habits that people value: editing in place and moving with the keyboard. We drop its chrome.
- The design builds on the earlier "round 4" demo and on this app as it stands.
- Replaces decision 0008.

## 0010: four work statuses

- The statuses are **Not started**, **In progress**, **Submitted**, and **Reviewed and closed**. There are no others.
- In the database they are `not_started`, `in_progress`, `submitted` and `closed`.
- **Send back** returns work to In progress. The reviewer's comment says why.
- **Not applicable** closes the work and sets date filed to `NA`.
- Each status shows as a small coloured box:
  - Not started: grey.
  - In progress: blue.
  - Submitted: amber.
  - Reviewed and closed: sage green.
- Late work is shown in red on the due date. Late is not a status.

## 0011: team members see and change the team's work

- Members see all of their team's work, not only their own.
- Anyone in a team can change the name, due date, doer and reviewer of any open subproject in that team, one at a time or in bulk. Partners and the team's manager can too.
- Members still pick people only from the project's own team.
- Status actions keep their owners:
  - The doer submits.
  - The reviewer closes the work or sends it back.
  - The doer or a boss marks it Not applicable.
  - The reviewer or a boss reopens it.
- Every change is logged with who made it.
- The team page's filter has **Only work I do or review**.
- This replaces the earlier rule (0003) that members see and change only their own work.
- In the database, `supabase/migrations/20261215000600_team_wide_edits.sql` does this:
  - It widens `can_see_subproject`.
  - It adds `can_edit_subproject`, which `reassign_subproject`, `change_due` and the new `rename_subproject` and `change_due_many` use.

## 0012: edit in place, and the work window

### Team page

- Each project has one tool line: Select all, a search within the project, Filter, and **+ Add subproject**. The add row opens at the top. (Replaced by 0021: the tools sit on the project's band; Select all is in the column header.)
- The number column shows only the subcode, because the project code is in the project's band.
- Name, due date and doer → reviewer are changed in the row. **›** opens the work window.
- To select rows:
  - Shift-click selects a range.
  - Ctrl or Cmd-click adds or removes one row.
- The bulk bar changes doer, reviewer and due date.
- In the add row, the due date is a date field that starts at today. One click opens the calendar.

### Work window

- At the top: the title, then the client and code, then the status box and the due date.
- Doer and reviewer are pickers with icons, right in the window. They are not behind a "Change" link.
- Only the latest comment shows, with the writer's first name.
  - A history icon shows how many comments there are.
  - Hovering over it or focusing it shows the full history.
- Date filed uses the browser's date picker. It cannot be later than today.
- The activity log records every change.

## 0013: My work by project

- My work has two views, **By week** (the board) and **By project**.
- By project reuses the team page's sections, limited to my work.
- The header is lean. There is no visible page title. One bar holds:
  - On the left, **To do** and **To review** as underline tabs with count badges.
  - On the right, the search (project view only) and a switch with two icons.
- The bar's bottom border separates the header from the work below.
- In the project view, the tab picks my role:
  - **To do**: I'm the doer. Open work by default.
  - **To review**: I'm the reviewer. Submitted work by default.
- The Filter can change the statuses shown. Projects with nothing matching are hidden.

## 0014: the sage and linen palette

**Replaced by 0016.**

The colours come from a palette the user supplied (soft beige, linen, sage green and warm grey). The palette's own sage, `#97A68E`, is too light for white text, so the accent is a darker sage. The tokens are in [DESIGN.md](DESIGN.md).

## 0015: admin screens use the member screens' template

- The admin's screens (Projects, Groups, a group, To close, People & teams, Create project, Import) are built from the same parts as My work and the team page.
- Views are underline tabs with count badges. Lists share one row style. A project's progress is words; status boxes are only for subproject statuses. Dates read "11 Jul", with the year when not this year.
- Pop-up buttons: primary first, then Cancel, on the left.
- People & teams: People and Teams tabs with search; Level edits in place; only the Access switch turns access off.
- The close review asks for a note only after Send back.
- Decided by us (Amogh and Claude) on 2026-12-15.

## 0016: the Legal Eminence palette

- Navy `#1F2E4A` is the accent. Cool greys replace the warm linen: page `#F3F4F6`, borders `#CED4DA`, quiet fills `#F8F9FA`. Text is `#212529`.
- Chosen from three reference palettes, each tried on the real screens. Lavender Haze was ruled out partly because its lavender gives white text only 2.3:1.
- The four status boxes keep their hues. Reviewed and closed has its own green tokens now that sage is no longer the accent.
- Every colour is a token in `:root` of `globals.css`; the values are in [DESIGN.md](DESIGN.md).
- Replaces 0014. Decided by us (Amogh and Claude) on 2026-12-16. The firm has still to confirm it.

## 0017: one team per team member; partners and admins in every team

- A new sign-in is a **team member** at once, in **no team**: the Team column reads "Unassigned". With no team they see no client work.
- A team member is in **one team** at most. A manager can lead and join several. Partners and admins are in every team, so they are never added to one, and a partner can be picked as doer or reviewer in any team.
- Enforced in the database: a trigger on `team_members`, `set_member_team`, and checks in `save_team` and `set_user_level`.
- Decided by Amogh on 2026-12-16. The firm has still to confirm it.

## 0018: Active and Left

- People & teams has **People** and **Teams** tabs. People shows **Active** and **Left**, with filters by team and level and a search by name or email.
- **Move to Left** (the last column on Active, after a confirm) takes away access and the team place, and keeps the person on record. **Bring back** restores access with no team.
- Open work stays assigned to the person who left until someone reassigns it; the confirm says how many subprojects. A team's manager cannot leave until the team has a new manager.
- The Access switch stays, for a pause. Left is for someone who has gone.
- Decided by Amogh on 2026-12-16. The firm has still to confirm it.


## 0020: Handover when someone leaves

- Move to Left is one step: last working day, a new manager for each team they manage, and a named person for every open subproject they do or review. All of it moves at once or nothing does, and each move is logged.
- Default: one person takes everything. Option: spread each project, whole where it can, to whoever in its team has the least open work. Any row can be changed, and no one can be both doer and reviewer of one subproject.
- Access ends when the last working day is over (India time). Until then they show on Active marked "Last day", with no team and no new work.
- Completed work keeps the leaver's name.

## Still open

- **The firm's own branding.** The firm has not yet given us a logo, colours or typeface. This palette stands until they do.
- **Partners and the admin menu.** Partners may open Projects, Groups and To close but have no menu links to them.
- **Firm sign-off.** The firm has to confirm three things: the four statuses, team-wide visibility and editing (0011), and the palette.
- **Shashwat's database changes.** Shashwat should check the new migration and run `npm run test:access` locally. It was written on a machine without Docker, so it has not been run.

## 0021: Subprojects for the admin, tools on the band, numbers from 101

- The admin edits subprojects like the team: name, due date, doer and reviewer in place (doer and reviewer from the project's team), add, bulk changes. Status actions stay with the doer, reviewer and bosses. Replaces "the admin does no client work" for these edits.
- Subprojects are numbered from 101 within a project (20015-101). Existing ones were renumbered; the activity log keeps the codes it was written with.
- No tool row under a project: once open, its band holds the search, Filter and + Add subproject; Select all is the column header's checkbox. On a project page they sit on the title line.
- The search at the top of Subprojects lists matching projects and subprojects across every team you can see as you type; a pick shows its team (keeping the number of columns), opens the project and the subproject's work window.
- Import subprojects is also on the Subprojects page.
- No visible heading that repeats a tab or menu name (the "Teams" heading under the Teams tab is gone; a single team's name is no longer a title, since the team picker shows it).

## 0022: One top bar layout; search fixed on the right

- Actions on the left; pickers, then the search, on the right. The search is always last and 320 px wide, so it does not move between pages. `html{scrollbar-gutter:stable}` keeps long and short pages aligned.
- Subprojects: older numbers never change; new ones start at 101 and continue from the highest (amends 0021).
- The bulk bar is tinted (`--pick`) with a firmer edge, so it shows over white rows.
- Narrow columns: band title smaller, tools on one line ("+ Add"), names wrap.

## 0023: Small consistency fixes after the merge

- **Empty values:** an empty value shows "–" everywhere. `fdy`, `dmy` and `inr` return `NONE` from `lib/labels.ts`; use it for any other empty cell, not "None", "Not set" or a blank.
- **Import and Export** are one pill (`.split`) with a divider between them.
- **Button hover:** the general link hover is `a:where(:hover)`, so a link styled as a button keeps its own colours (Create project stayed navy on navy before).
- **Bulk bar:** it sits flush with the bottom of its card (sticky, full width, the card's bottom corners).
- **My work:** the view switch is at the far right; the search (by project only) sits left of it.
- **Subprojects:**
  - no project opens by default; one opens from a search, a link or a click;
  - Open | Closed are underline tabs with counts, like To do | To review.
- **Project page:**
  - the status sits under the title;
  - the "Team" line shows only to admins and partners; members and managers see their team in the top bar.
- **Subprojects without actions:** where there are no actions (members), the team picker and the search sit on the Open | Closed line instead of a row of their own.

## 0024: Light, quick motion; a consistency pass

- **Motion tokens:** `--ease-out`, `--t-hover` (110 ms), `--t-pop` (140 ms), `--t-enter` (170 ms), `--rise` (6 px).
- **What moves:**
  - dialogs fade in and rise; the dim behind them fades;
  - menus, the search list and the group list drop 4 px;
  - toasts, the bulk bar and an opened project rise 6 px;
  - the arrow turns;
  - buttons press 1 px.
- **Hover:** controls ease their colour on hover. Rows don't; ticking and filtering stay instant.
- **No exit motion.** Reduced motion turns everything instant.
- **Consistency fixes:**
  - "No subprojects" wherever a project has none (group page progress, Subprojects band);
  - leftover "Not set" became "–";
  - the overview table uses the same card as every other table;
  - Waiting to close has "← Projects";
  - Import's Projects | Subprojects are underline tabs;
  - the Activity log team filter sits on the right.

## 0025: Seniors, partners only in their teams, doer and reviewer rules (21-12-2026)

From the firm's review (P1-01, P1-02, P1-04). Replaces the team rules of 0017 and the manager parts of 0018 and 0020.
- **Manager is renamed Senior.** A Senior can do what a manager could, in the teams they are in.
- **Teams have no manager.** A team is a set of people; anyone but an admin can be in several. Admins are in every team.
- **Partners see only the teams they are in**, their archive and log included.
- **Doer:** a Team member or a Senior. **Reviewer:** a Senior or a Partner. Both from the project's team, never the same person (a database constraint as well as the pickers).
- Existing work that broke the new rules keeps its people; only changes are checked.
- Moving live data across: each team's manager became a Senior in that team, and every partner was put in every existing team (so nobody lost sight of anything). The admin takes partners out of teams that are not theirs.
- Handover on leaving: no "new manager" step; each row goes to someone in that project's team who may hold it.

## 0026: Every job has a doer and a reviewer, picked at random when blank (21-12-2026)

From the firm's review (P1-05). The review suggested the team's longest-serving people; the firm keeps no record of
that, so a blank doer or reviewer is **picked at random** from the project's team instead.
- One database trigger (`fill_blank_people`) does it for every way work is made or changed: Billing and archive, imports, the Add row on Random, a cleared picker. It follows the same rules as a hand pick (0025).
- A side already given is kept, even a person from before the rules; only the blank side is picked.
- Each pick is logged under whoever caused it ("System" for the move-across of live data).
- A check constraint (`open_work_has_people`) makes it a rule for all open work. Closed work is left as it was.
- If a team has nobody who can take the blank side, the action is refused with the reason ("Put a senior or partner in the team first").

## 0027: Edit project, and a fee on every project (21-12-2026)

- **Edit project** is a dialog on the project's page, for whoever may create the project (the admin, or a senior or partner in its team), while it is active and not waiting to close. It changes name, group, close and renewal dates, fee and fee status, through `edit_project`.
- **The team is not editable.** Moving a project to another team would leave its doers and reviewers outside it; that needs its own flow if the firm asks.
- An open Billing and archive due on the old close date follows a new close date; one moved by hand stays where it is.
- **The fee is required** everywhere a project is made or edited, and `projects.fee` is NOT NULL. Every live project had a fee when this was made. Zero is allowed (a free engagement is still a decision someone made).

## 0028: Edit and deactivate groups, new client categories, send-back reasons, log buttons (21-12-2026)

From the firm's review (P1-05, P1-05A, P1-14, P1-19).
- **Groups** get Edit (name and category; the number is fixed) and Deactivate/Reactivate, for the admin and partners, through `edit_group` and `set_group_active`. Every change is logged with old and new values; a save that changes nothing is not logged.
- **Deactivating is refused while the group has an active project.** A partner is told when some of those projects are in teams they are not in, since they cannot see them.
- **An inactive group** is left out of the group pickers and refused by `create_project`, `edit_project` (when moving into it) and imports. It lists under the Inactive tab on Groups.
- **Categories:** the five from the review. The 27 live groups with an old category (Private limited company, Public limited company, LLP) and the 32 with "Not set" are **not remapped**: an old category does not say which new one is right. They show as "(old)", the filter "Not set or old" finds them, and editing such a group asks for a new one. The category is in the export.
- **Send back needs a reason of 15 characters or more**, counted after trimming spaces.
- **Activity log buttons** read the existing log, narrowed to one project or subproject, under the same row rules. A new index (`activity_log_subproject_at`) keeps a subproject's log quick.


## 0029: Edit project can change the team; app numbers from 4000 (22-12-2026)

From the firm's review (question 48) and the owner.
- **Team in Edit project**, through `edit_project` (it now takes `_team`). Admin: any team. Senior or partner: only between teams they are in, so nobody moves work out of sight of the people who can still change it.
- **Open work is re-staffed only where needed.** People who fit the new team stay; the rest are left blank and `fill_blank_people` picks from the new team. This keeps the rule that doer and reviewer always come from the project's team without asking the mover to re-pick every row. Closed work keeps its names, like a handover.
- **Numbers from 4000.** The counter restarts at 4000 and `next_project_code()` skips numbers already taken by imported projects. No live project had a number of 20000 or more, so nothing was renumbered.

## 0030: IP addresses on changes, and a sign-in log (29-12-2026)

The owner asked for IP tracking and login logs, for security.
- **Column defaults, not new arguments.** The app sends the person's address as a header on every database request, and `activity_log.ip` / `gateway_ip` default to reading it. Every existing function logs it with no change.
- **Column rights, not a second table.** `authenticated` may select every `activity_log` column except the two addresses. The admin reads them through `change_ips()`. A new column on `activity_log` must be granted by hand, or the app cannot read it.
- **One line per session and event** (a unique key), taken from the signed token, so nobody can fill the log or write as someone else.
- **Indexes:** the two lists on `sign_events`, and `activity_log (actor_id, at)` for "what did this person do". The other seven unindexed link columns (`created_by`, `decided_by`, ...) are never searched on and people are never deleted, so an index would only slow saving.
- **Not decided:** how long to keep addresses. Nothing removes old ones yet.

## 0031: Group import, and project numbers from the file (29-12-2026)

The user asked for an Excel import for groups, and for imported projects to keep a number they already have.
- **A choice, not a changed template.** Files made for the old project template must still work, so the number column appears only when "Yes, use our numbers" is picked.
- **Group codes from a file must be 9000 or more.** The app's own numbers stop at 8999, so the two can never meet.
- **Project numbers from a file may be any from 1 to 99999.** `next_project_code()` already steps over a number in use.
- **`create_project` took one more optional input** instead of a second function, so every rule stays in one place. It refuses a number from anyone but the admin or a partner.
- **The group lists are read in pages now.** The database returns at most 1,000 rows at a time, and import could take the firm past that.

## 0032: Only the admin creates projects; tidy project names (30-12-2026)

The user: "Senior can create the project in the current system. But, it should be allowed only to Admin."
- **Partners lose it too, and project import with it.** "Only to Admin" leaves no one else, and an import that partners could still run would be a way round the rule.
- **The database refuses, not only the screens.** `create_project` and `import_projects` check the level; hiding a button is not a rule.
- **Names are tidied by a trigger on `projects`**, so Create, Import and Edit all give the same result.
- **Only the first letter is changed.** Capitalising every word would turn "services for FY" into "Services For FY" and could break clients' own spellings.

## 0033: Partners can do work; fees in dollars; old numbers with letters (30-12-2026)

The user asked for the waiting open projects to go in with a partner as the doer (some teams have only partners), for "fees in USD, but mention USD there", and for the old lettered numbers to stay as written.
- **A partner may be chosen as doer, but is picked at random only as a last choice.** In a team with members, blank work must not start landing on partners.
- **The doer and the reviewer are still never the same person**, partners included.
- **A currency beside the fee, not a converted amount.** The app has no exchange rate, so it never adds dollars to rupees.
- **`code` stays a whole number, with the letters in `code_suffix`** (unique together). Sorting, the next number and imports keep working, and no screen offers the letters.
- **IP addresses left the Activity log screen but are still recorded.** They were asked for as a security record; hiding is not deleting.

## 0034: Screens hold up with too much data, or too little (30-12-2026)

The user asked for every cut-off list and similar bug to be found and fixed. Checked with 34 teams, over 300 people, very long names and empty projects, at laptop, tablet and phone widths.
- **Every menu has a height limit and scrolls**, and stays inside the screen on a phone.
- **`overflow: clip`, not `hidden`, on project boxes.** `hidden` stops the bulk-edit bar from sticking to the bottom of the screen.
- **Long names wrap anywhere.** Names from the old sheets are joined by underscores, so the browser sees one word and prints it over the next column.
- **One filter menu** (`components/shared/FilterMenu.tsx`) for Subprojects and My work. It closes on a click elsewhere or Escape.
- **An empty My work list offers "Show all".** The filter sits on the projects' bands, so with no project shown there was no way to change it.

## 0035: People's names in the usual formats (30-12-2026)

The user asked for names to show as "Shashwat Bansal" whatever the person typed in their Google account, then for all the general name formats to be covered.
- **Tidied by a trigger on `profiles`** (`person_name()`), not on each screen, so lists, sorting, search and the activity log all agree.
- **A name in both capitals and small letters keeps its properly written words**: its owner has shown what they mean. A name all in one case is worked out by rules.
- **The rules are a best guess.** APJ ABDUL KALAM all in capitals gives "Apj", since three letters with a vowel are usually a name (RAM, DEV). Every rule has an example in `access_test.sql`; add one there before changing a rule.
- **Short names on screens** (`firstName`) leave out titles and keep initials with the next word: "S.K. Sharma", not "S.K.".
- **Past activity log lines are not rewritten.** The log is a record of what was written then.

## 0036: Bug reports inside the app (30-12-2026)

The user asked for a way for staff to report bugs in the app, instead of by screenshots and messages.
- **A form over the page, not a page of its own**, so nobody loses their place and the page is known. What was typed stays if the form is closed by accident.
- **One required box.** Staff often cannot say what a developer needs, so the app collects what it can.
- **Our own table and bucket, not an outside service**: the screenshots show client data.
- **Developers handle reports; the admin only reads them** (the user, same day, replacing a version where the admin did it). Feedback is last in the admin's top bar, without a count. A developer removes client details before a report goes into the fix file.
- **The report button is only a small flag filled red**, without text or a box (the user: simple, minimal, in nobody's way). Its name shows on hover and is read by screen readers.
- **Statuses are words, not coloured boxes**; the boxes stay for the four subproject statuses.

## 0037: The subproject file names the doer and reviewer (30-12-2026)

The user: "The template to upload sub project codes does not have column for doer and reviewer."
- **Optional, at the end.** Files made for the old template still work, and an empty cell keeps the random pick.
- **Names in the file, ids to the database.** The browser finds the person in the project's team and the preview shows who was found; the database checks the id again with `check_pick`, the same rule as adding one by hand.
- **A name that does not fit is never replaced by a random person.** The row turns red with the reason and is skipped.
- **One reader for both places** (`subproject-rows.ts`): the Import page and Create project had their own copies.

## 0038: Only the admin closes projects (30-12-2026)

The user: "Project code closure right can be given only to admin", confirmed when asked.
- **Sending back goes with closing.** Both are the same decision on a waiting project, so a partner keeps neither.
- **Partners now see the send-back note**, since they are on the receiving side with the team.
- **The database refuses** (`decide_close`), as well as the page and its links.

## 0039: A closure request needs an acknowledgement number and a final fee (30-12-2026)

The user: "Project closure request must have acknowledgement number. Project can be sent for closure only if the fee is at final status."
- **The sender types the number**, like the Ack. no. on a subproject. After a send-back the last one is filled in again.
- **The button says what is missing** (open work first, then the fee) instead of hiding.
- **Projects already waiting stay waiting**, without a number, so nothing in progress is undone.

## 0040: Only the admin creates client groups (30-12-2026)

The user: "admin only has right to make new group no one else".
- **Import goes with creating.** A file of groups makes new groups, so partners lose both the button and the Import page's Groups tab.
- **Partners keep Edit, Deactivate and Reactivate.** The user spoke only of new groups.
- **The database refuses** (`create_group`, `import_groups`), as well as the screens.

## 0041: Pages left open during an update (30-12-2026)

A senior and a partner could not send reports on live. Their pages were opened before an update went out, and the server no longer knew the "send" action behind the button. The form blamed their connection.
- **Reports skip server actions** and go straight to the database function, which does the same checks.
- **For all other changes the error screen says what happened**: the app was updated, the change was not saved, reload.

## 0042: Page outlines while loading (31-12-2026)

The user asked for skeleton loading screens, so the app feels quicker.
- **They follow the click, not Next.js's `loading.tsx`**, which delayed every page to about 0.3 seconds.
- **Still shapes, no shimmer**: nothing on screen moves to get attention (0024). They fade in once, like everything else that appears.
- **In the real page's boxes**, so the list does not jump when it arrives. The admin and partners get the extra line of buttons they have on the page.
- **The clicked tab is marked at once**, and the word "Loading…" is left to screen readers where an outline shows.

## 0043: Sign-in page (31-12-2026)

The user picked a mix of two drawn options: the form centred on plain white with an outlined Google button, above one long shelf with someone at work on a stack of registers.
- **The shelf is drawn in code** (`Shelf.tsx`), in the app's own colours, so there is no picture to load or license. Screen readers skip it.
- **Red appears once**, for the register being sat on, after the tip of the firm's pyramid. It has its own token, `--brand-red`, because `--red` means late or destructive.
- **The form and the shelf never overlap.** A long message or a short window makes the page scroll instead.
- **Nothing moves**, and how sign-in works is unchanged.
