# MonksTracker feature inventory

Every feature the app has today, where it currently lives on screen, and whether a browser test checks it.

**Why this exists.** The design phase will move things around (for example, the left sidebar becoming a floating header). The design may change *where* a feature sits and *how it looks*, never *whether it exists*. After each redesigned screen, this list is ticked off and `pnpm e2e` is run.

**Test column.** `e2e: m4` means a step in `e2e/suites/m4-workday.mjs` uses this feature through the real interface. `server` means it is covered by the API tests only (`pnpm test`). `none` means no automated check yet: verify it by hand after a redesign.

Last updated: version 0.8.2 (Phase 2 complete, Phase 3 Google Calendar; changes from real use are listed in the 0.2.0 to 0.4.1 sections below).

## App frame

| Feature | Where it is now | Test |
|---|---|---|
| Navigation: Home (Dashboard), Plan, Projects, Time, Calendar, Notes, Reports, Settings | Black icon rail, far left (labels under the icons) | e2e: m2–m5 (by URL and links) |
| Company switcher (All companies / one company filter) | Project sidebar, top | e2e: gate-phase1 |
| Quick add button and the **Q** shortcut | Project sidebar bottom; key Q anywhere | e2e: m2 |
| Theme by time of day (light from / dark from), or fixed light/dark | Automatic; set in Settings → Theme | none |
| Offline banner when the local server cannot be reached | Top of content | none |
| Heartbeat every 30 s; "timer kept running while you were away" review bar with Keep it all / Stop at … | Top of timer bar | server |
| Sounds (chime, alarm) and optional Windows notifications | Lunch flow | none (needs a real PC) |

## Timer bar (top of every screen)

| Feature | Where it is now | Test |
|---|---|---|
| Page title and workday chip: "Workday not started" / "Working since 9:07 AM" / "Ended at 6:05 PM" | Top bar, left | e2e: m4 (indirect) |
| Running timer chip: task · project, today's time on it, time left or over the estimate, Done, Revision, start time, Huly, Pause | Top bar, purple chip | e2e: m3, gate-phase1 |
| Pause | Timer bar | none (server: stop) |
| Done (complete the running task); "Finished 20m early / 45m over" message for tasks with an estimate | Timer bar; message bottom left | e2e: gate-phase1; server |
| Revision mode (switch to a revision round and back; "Revision on") | Timer bar → dialog "Revision mode" | e2e: m3 |
| Edit start time ("When did you start?"), refuses overlaps incl. lunch | Timer bar, clock button | e2e: m3; server |
| Open the task in Huly | Timer bar, link icon | none |
| Start lunch / Start a short break | Top bar, Break ▾ | e2e: m3 (via lunch prompt), v020 |
| On a break: "until 14:41", Back to {task} | Timer bar | e2e: m3 |
| Resume the last stopped task | Timer bar when idle | none |
| Stays on one line at 1440 px, even with Revision on | Timer bar | e2e: m3 |

## Dashboard

| Feature | Where it is now | Test |
|---|---|---|
| Three states: before work, during work, after work | Dashboard | e2e: m4 |
| Before work: Start Workday button, carried-over tasks preview | Dashboard | e2e: m4 |
| During work: active timer card with estimate progress bar and Pause | Dashboard | none |
| Before work: From This Week card, add a task to Today with one click | Dashboard | e2e: m5 |
| Before work: Deadlines, Alerts, Today's meetings (placeholder until Phase 3) | Dashboard | e2e: m5 |
| During work: Quick switch (recent open tasks, one-click timer switch) | Dashboard | e2e: m5 |
| During work: Revisions due (open rounds across projects) | Dashboard | e2e: m5 (present); server |
| During work: Productivity (tracked today, this week, focus done) | Dashboard | e2e: m5 |
| During work: Alerts (overlapping entries, Today over capacity, overdue deadlines, timer over estimate, morning message not copied) | Dashboard | e2e: m5 (morning); server |
| During work: Completed today, Deadlines this week, Quick notes (placeholder until Phase 2) | Dashboard | e2e: m5 (present); server |
| During work: workday card (length, check-in with **Edit**, tracked time) | Dashboard, right card | e2e: m4 (edit in wizard) |
| During work: "Morning message copied at …" / Open, or "not copied yet" / Morning setup | Workday card | e2e: m4 |
| During work: End Workday | Workday card | e2e: m4 |
| Today's focus list: start timer (play), mark done (check), "x of y done" | Dashboard | none (server) |
| Tasks completed on earlier days leave Today's focus | Dashboard | none |
| After work: workday, tracked, lunch and breaks, untracked, balance today and total | Dashboard | e2e: m4 |
| After work: Write / Open evening message | Dashboard | e2e: m4 |
| After work: Reopen workday | Dashboard | e2e: m4 |
| After work: Completed today, For tomorrow (open focus tasks), Today's messages | Dashboard | none (server) |

## Start Workday wizard (flow 1)

| Feature | Where it is now | Test |
|---|---|---|
| Check-in saved the moment the wizard opens | Dialog "Start Workday" | e2e: m4 |
| Correct the check-in time | Wizard header, **Edit** | e2e: m4 |
| Step 1 Carry over: unfinished Today tasks, all ticked; unticked move to This Week | Wizard | e2e: m4; server |
| Step 2 Today's focus: reorder by drag or up/down arrows, remove, add from This Week, show Backlog | Wizard | e2e: m4 (arrows, add) |
| Step 3 Blocker (empty = "None") | Wizard | e2e: m4 |
| Step 4 Message: morning report in your format, live from your choices | Wizard | e2e: m4; server |
| "Later" closes the wizard; the workday stays started | Wizard | none |

## End Workday wizard (flow 8)

| Feature | Where it is now | Test |
|---|---|---|
| Running timer: stop at check-out / stop at an earlier time / keep running | Dialog "End Workday", step 1 (only if a timer runs) | e2e: m4 (stop at check-out); server |
| Check-out time (default: the moment you pressed End Workday) | Review step | e2e: m4; server (no future check-out) |
| Numbers: workday, tracked, lunch and breaks, untracked, balance today and total | Review step | e2e: m4 (visible) |
| Completed today / Still in progress (with time) / Not started / Revisions today | Review step | e2e: m4; server |
| Blocker prefilled from the morning | Review step | e2e: m4 |
| Evening message, then **End workday at HH:MM** | Message step | e2e: m4 |

## Message composer (morning and evening)

| Feature | Where it is now | Test |
|---|---|---|
| Change a project's status right in the message (updates the project) | Composer, "Project statuses in this message" | e2e: m4 |
| Merge grouped projects on/off for this message (DM & DevM Blog) | Composer checkbox | server |
| Overtime note in the first line on/off (evening) | Composer checkbox | e2e: m4; server |
| Edit the text freely; "Edited" badge; Back to generated | Composer | e2e: m4 |
| Copy message → clipboard and saved to history (locked) | Composer | e2e: m4 |
| Send to Discord | Composer (disabled until Phase 3) | — |

## Lunch flow (flow 11)

| Feature | Where it is now | Test |
|---|---|---|
| 13:20 heads-up toast ("Lunch in 10 minutes"), Also notify in Windows | Bottom-right toast | none |
| 13:30 prompt: Take lunch break / Cancel | Dialog "Time for lunch" | e2e: m3 |
| "Taking lunch break" / "Back from lunch!" messages, Copy, saved to history | Dialogs "Enjoy your lunch" / "Welcome back" | e2e: m3 (start message) |
| Alarm 1 minute before the end: Off, +5, +10, +15 (saved on the server) | Dialog "Lunch ends in 1 minute" | e2e: m3 (+10); server |
| Off ends lunch and resumes the paused task | Alarm dialog | server |
| Short break uses the break length (10 min default) | Timer bar | server |

## Plan board

| Feature | Where it is now | Test |
|---|---|---|
| Three columns: Backlog, This Week, Today, across projects (company switcher applies) | Plan page | e2e: m5 |
| Card: company colour, parent › name for subtasks, project, status, Huly key, open subtasks, scheduled date, estimate | Plan cards | e2e: m5 |
| Today total against your working hours (9h day − 1h lunch = 8h); amber when over | Plan header | e2e: m5 |
| Drag between columns and reorder (top of Today = first focus) | Plan | e2e: m5 |
| Multi-select and move together | Plan, selection toolbar | e2e: m5 |
| More menu: move to another column, move up/down, schedule for a date, open in Huly | Plan card | e2e: m5 (move down, move column) |
| Moving a task with open subtasks asks whether to move them too | Plan | e2e: m5; server |
| Start timer and mark done from a card | Plan card | none |
| Filter by task, project or Huly key | Plan header | e2e: m5 |
| Add to a column (opens Quick add set to that column) | Bottom of each column | e2e: m5 |
| A failed move puts the board back and says so | Plan | none |

## Projects

| Feature | Where it is now | Test |
|---|---|---|
| Project list with search, List / Board (by status) views, show archived, completion, Huly link | Projects page | e2e: m2 (list) |
| New project (only a name required; company, category, type, report name, estimate, Huly link optional) | Dialog "New project" | e2e: m2 |
| Project header: company, category, status, completion, tracked, estimate, remaining, Track project time | Project page | e2e: m2 (completion) |
| Tasks tab: add task (Enter keeps the field open), "1h 30m" estimates, pasted Huly links | Project page | e2e: m2 |
| Subtasks: indent / outdent, add subtask, collapse | Task rows | e2e: m2 (indent, collapse) |
| Task row: done checkbox, rename, status, estimate, start timer, archive | Task rows | e2e: m2 (done, estimate) |
| Overview tab: all project fields incl. name in reports and report group | Project page | e2e: m2 (report name) |
| Time tab: entries by day | Project page | none |
| Revisions tab: request a round, change its status | Project page | none (server) |
| Archive project | Project page bottom | none |

## Time screen

| Feature | Where it is now | Test |
|---|---|---|
| Week navigator (previous, this week, next), kind filter | Time page header | e2e: m3 (view) |
| Opened from Reports: that week, only that project, with a chip to show all | Time page header | e2e: m5 |
| Entries grouped by day with day totals; overlaps highlighted | Time page | e2e: m3 |
| Add forgotten time (project, task, kind, revision round, date, start, end, note) | Dialog "Add time" | e2e: m3 |
| Inline 24-hour start/end editing | Entry rows | e2e: m3 |
| Split an entry | Row → dialog "Split entry" | e2e: m3; server |
| Restart a past entry | Row | server |
| Edit (move to another project/task, change kind) | Row → dialog | server |
| Delete with Undo | Row | e2e: m3 |

## Reports

| Feature | Where it is now | Test |
|---|---|---|
| Message history: every copied message, grouped by day, filter by type, Edited badge, Show all, Copy again | Reports page | e2e: m4 |
| Period: day / week (Monday start) / month, previous / next / this period | Reports → Hours | e2e: m5 |
| Filters: company, project, category, tag | Reports → Hours | e2e: m5 (category); server (tag) |
| Totals: workday time, tracked work, lunch and breaks, revision share, completed and still planned, finished tasks over estimate | Reports → Hours | e2e: m5 |
| Tracked work per day (click a day to open that week in Time) | Reports → Hours | e2e: m5 |
| By company, Client vs internal, By project, Top tasks | Reports → Hours | e2e: m5 |
| Clicking a project or task bar opens its time entries in Time | Reports → Time with "Only {project}" | e2e: m5 |
| Kind of work: first-pass work vs revisions vs meetings | Reports → Hours | none (server) |
| Time balance per day and running total | Reports → Hours | e2e: m5 |
| Estimate vs actual for finished tasks | Reports → Hours | server |
| Show table for every chart | Each chart | e2e: m5 (daily chart) |

## Settings

| Feature | Where it is now | Test |
|---|---|---|
| Companies: add, rename, short name, colour | Settings | none (server) |
| Statuses: name, emoji, report text, counts as open/done/rejected, add, delete | Settings | e2e: m2 (report text) |
| Report groups (e.g. DM & DevM Blog) | Settings | server |
| Huly codes → project (BLOG_ → DM Blog) | Settings | server |
| Theme: auto / light / dark, light from, dark from | Settings | none |
| Backups: folder, daily time, keep days, Back up now, list, Restore (saves a copy first) | Settings › Backups | e2e: gate-phase1; server |
| Security: set / change / remove PIN, auto-lock minutes, Lock now; unlock screen | Settings › Security (PIN) | e2e: gate-phase1; server |

## Added in 0.2.0 (from your first real workdays)

| Feature | Where it is now | Test |
|---|---|---|
| Check-in cannot be set later than now; warning with "Move check-in to HH:MM" when check-in is later than now or than your first timer | Check-in Edit; Dashboard, Start and End Workday | server: v020; warning: none (the state can no longer be created) |
| Estimate picker: one-click lengths, −15m / +15m, typing still works | New project, project Overview, task rows (click the estimate) | e2e: v020, m2 |
| Adding a task: Add and Discard buttons; unfinished text stays as a greyed Draft, also after a restart | Project › Tasks (tasks and subtasks) | e2e: v020 |
| Focus suggestions show main tasks; "N subtasks" dropdown adds subtasks one by one or all | Start Workday › Today's focus | e2e: v020 |
| Blocker buttons: None, Fever, Headache, Cold, Add your own (kept as a button); Mild / Moderate / Severe; several at once | Start Workday › Blocker; End Workday › Review | e2e: m4 |
| Paused state with Resume and Done (instead of "Nothing running") | Dashboard Active timer card; timer bar | e2e: v020 |
| Timer shows today's total on the task, so it carries on after a pause; "this session" in small text | Timer bar, Dashboard | e2e: v020; server |
| Break menu: Lunch (1 hr, "Taking lunch break") or Short break (length, then a reason or your own message), copy and save | Timer bar › Break | e2e: v020 |
| During a break: +5m, +15m, Cancel break (removes a mistaken break; the timer carries on as one entry) | Timer bar | e2e: v020; server |
| "Welcome back" message after a break whose start message you copied | Timer bar › Back to work | none |
| End Workday: Now / 15m ago / 30m ago for check-out; clear error with the fix when check-out is before check-in | End Workday › Review | e2e: v020 |
| "You worked X extra / X short today" banner with the overall balance | End Workday › Review | e2e: v020 |
| Leaving early: how long, Tonight / Tomorrow / Another office day, reason; goes into the evening first line; saved and reminded until marked made up | End Workday › Review; Dashboard "Time to make up" | e2e: v020; server |
| In progress lists everything you touched (time on tasks, project time, tasks you changed); remove with ×, add with "+ Add a task you worked on"; the evening message follows | End Workday › Review | e2e: v020 (listed); server (add/remove) |
| Break messages in Message history | Reports › Message history | server |

## Added in 0.3.0

| Feature | Where it is now | Test |
|---|---|---|
| Messages in Discord formatting: **bold** Started my day / Today's Focus / Ending my day, each project as a quote, status in `code` with the emoji after the word, **Blocker:**; a Plain text option | Settings › Messages; all messages | server: v030, core; e2e: v030 |
| "How it looks in Discord" preview under the message | Message composer | e2e: v030 |
| 12-hour clock everywhere (6:54 PM), with a 12 / 24-hour switch; time fields accept 6:54 pm, 654p or 18:54 | Settings › Theme and clock; every time on screen | web test (parseClock); e2e: v030 |
| Break messages: edit (✎) or remove (✕) in the break menu; your own message can be saved for next time, its length adapts | Timer bar › Break › Short break | e2e: v030 |
| Settings › Messages: message style, break messages (edit, reorder, delete, add), blocker buttons (rename, "asks how bad", reorder, delete, add) | Settings › Messages | e2e: v030 (style) |
| Dialogs keep what you entered when closed by a click outside (or a restart): Start Workday, End Workday, New project, Add time, Quick add, break menu. "Draft · Start over" shown when continuing; Cancel discards | Those dialogs | e2e: v030 (End Workday) |
| Reset data: work data, or everything (backup folder and PIN kept); a full safety copy first; type RESET | Settings › Backups and reset | server: v030 |
| Backup folder suggestions: Google Drive (Drive for desktop) and OneDrive folders found on this computer | Settings › Backups and reset | none (depends on the PC) |
| Narrower estimate field | Project Overview, New project | none |

## Added in 0.4.0 (design pass: styleguide v3, layout Option A)

| Feature | Where it is now | Test |
|---|---|---|
| New look: ClickUp's system in Designmonks colours, Inter only (bundled, works offline); ink primary buttons, purple for anything that runs the timer; solid status pills, pastel tags, coloured due dates; dark theme keeps its colours | Everywhere | all e2e suites (same names and labels) |
| Option A frame: black icon rail; project sidebar; top bar with page title, workday chip, search, timer chip and Break | Every screen | all e2e suites |
| Project sidebar: + Create (Task or Project), Today's focus / This week / Revisions due with counts (red badge for revisions), Find a project, Pinned, companies that fold, each showing its 5 most active projects with "Show N more" | Left of every screen | server: v040 (activity, pins) |
| Pin a project (hover a project in the sidebar, or "Pin to sidebar" on the project page) | Sidebar; project page | server: v040 |
| Search (Ctrl K): pages, projects and open tasks; arrows and Enter to open | Top bar, centre | none |
| Plan: List view (TODAY / THIS WEEK / BACKLOG groups that fold, columns Name, Project, Huly, Status, Due, Estimate) and Board view (tinted columns); the view is remembered; floating black bar for selected tasks, with Mark done | Plan | e2e: m5-plan (List view) |
| Project page: brand-gradient cover, icon tile, properties in two columns (Status, Company, Category, Client, Estimate, Deadline, Huly, Tracked, Tasks), estimate bar (coral when over), Tasks / Overview / Time / Revisions tabs | Projects › a project | e2e: m2, v020 |
| Projects list: icon tile per project, category tags, aligned columns; Board view with tinted status columns | Projects | e2e: gate-phase1, m2 |
| Quick add like ClickUp's Create Task: big name field, Project and Plan for chips, black Add | Q anywhere | e2e: m2, m5-plan |
| Dark toasts; marking a task done offers Undo (button or Ctrl Z) | Bottom left | server: v040 (previous statuses) |
| Settings sections with a title and one grey line, Notion style | Settings | e2e: m2, v030 |

## Added in 0.4.1 (your comments on 0.4.0)

| Feature | Where it is now | Test |
|---|---|---|
| Click a task (card, row or its name) to open it in its project, scrolled to and highlighted, with its subtasks; edit it there | Plan (List and Board), Home › Today's focus | e2e: v041 |
| The running task's card is tinted purple with a Running badge, today's time, time left and a moving estimate bar; it pulses when you press play | Plan (List and Board); project task list (tinted row) | e2e: v041 |
| Starting a timer on a To Do task moves it to In Progress (other statuses are left alone) | Everywhere a timer starts | server: v040; e2e: v041 |
| Alerts in brand colours by type: urgent coral (overdue, overlapping time), warning amber (over estimate, over capacity), reminder purple (message not copied); the card's top edge takes the most serious colour; green when all clear | Home › Alerts | e2e: v041 |
| Project properties edit in place: name, Status, Company, Category, Client, Estimate, Deadline, Start date, Huly link, Report name, Assigned by | Project page | e2e: v041 (client, deadline) |

## Added in 0.5.0 (Phase 2, part A)

| Feature | Where it is now | Test |
|---|---|---|
| Command palette (Ctrl K, or click the search field): actions that fit the moment (Pause, Resume, Mark done, Start or End Workday, Take a break, Back to work, Add a task, New project, Write a note), pages, projects, open tasks and notes; ↑↓ and Enter; Shift+Enter on a task starts its timer | Top bar; Ctrl K anywhere | e2e: v050 |
| Task panel on the right: click a task (Plan, Home, project task list "Open details", palette, activity) to see and edit it without leaving the screen: name, status, Start timer / Pause, Done, time against estimate, estimate, due date, scheduled date, plan column, description, subtasks (open or add), notes and activity; Open in project; Esc closes | Right side, over any screen | e2e: v050, v041 |
| Activity log: created tasks, field changes (status, estimate, dates, name…), completed, archived, moved, revision rounds, notes, added / edited / deleted time; grouped by day | Project › Activity tab; task panel › Activity | server: v050; e2e: v050 |
| Notes: on their own or on a project or task; edit, delete, search; "Make task" turns one into a task (a subtask when the note was on a task), with an estimate from "1h" at the end | Notes screen; Project › Notes tab; task panel › Notes | server: v050; e2e: v050 |

## Added in 0.6.0 (Phase 2, part B)

| Feature | Where it is now | Test |
|---|---|---|
| Workday settings: office hours, working days, full and half day length, lunch length and reminder times, short break length, forgotten-timer and auto-lock times | Settings › Workday, leave and sounds | server: v060; e2e: v060 |
| Leave: days per year for each type, add a day, a range or a half day with a note, remove; used and left this year | Settings › Workday › Leave | e2e: v060 |
| Sounds on/off with a Test button; celebrations on/off; Windows notifications status | Settings › Workday | e2e: v060 (sounds) |
| Calendar: month view of task due dates (solid) and scheduled dates (dashed), project deadlines and start dates, leave, and the hours you tracked each day (amber when short); click a task to open its panel, a day to see its list | Calendar | server: v060; e2e: v060 |
| Focus mode: the running task full screen with a big clock, estimate bar, Pause / Resume and Done | Timer chip (target icon), Home timer card, Ctrl K › Focus mode | e2e: v060 |
| Pomodoro: focus rounds and short / long breaks (lengths in Settings); a chime and notification when a phase ends; Start break pauses the work timer as a break, Back to focus resumes it; a small card shows the countdown outside focus mode | Focus mode; bottom right | e2e: v060 |
| Celebrations: a short burst of brand-coloured confetti when you finish a task, a bigger one when you end the day on target; never with "reduce motion" | Anywhere | none (visual) |
| Idle detection (Windows app): if the computer was idle longer than "Away counts after" while a timer ran, you are asked on your return: remove the time and keep working, remove it and stop, or keep it | Dialog "You were away" | server: v060; e2e: v060 (simulated idle) |

## Added in 0.7.0 (Phase 2, part C: Gantt)

| Feature | Where it is now | Test |
|---|---|---|
| Task start date (with due date it makes the task's bar); set in the task panel or by dragging | Task panel; Gantt | server: v070; e2e: v070 |
| Gantt timeline: companies, projects and their tasks and subtasks; bars from start to due (project: start to deadline, or the span of its tasks); the days you tracked time filled in, darker for longer days; a dashed bar when a task has no dates yet but a schedule or tracked days; a coral tail for an open task past its due date; deadline flags; today line; weekends shaded; Days / Weeks / Months zoom; earlier, later, Today | Plan › Gantt; Project › Timeline | server: v070; e2e: v070 |
| Drag a bar to move it, drag its ends to change the start or due date (project: start date and deadline); click a bar to open the task panel; with "Show tasks without dates", click a day on an undated row to schedule it there | Gantt | e2e: v070 |

## Added in 0.8.0 (Phase 3: Google Calendar)

| Feature | Where it is now | Test |
|---|---|---|
| Sign in with Google using your own Google Cloud client (read-only calendar access, PKCE, return to this computer); setup steps on screen and in docs/GOOGLE-CALENDAR.md; Disconnect revokes access | Settings › Google Calendar | server: v080 (fake Google); e2e: v080 |
| Choose which calendars to show; meetings read every 10 minutes (a week back to five weeks ahead) and on Sync now; cancelled events, working-location and focus-time markers left out | Settings › Google Calendar | server: v080 |
| Today's meetings: time, title, Now / Soon, Join & track (opens Meet, Zoom or Teams and starts a meeting timer), Track, and the project it counts toward (remembered for the whole meeting series) | Home | server: v080; e2e: m5 (not connected) |
| Reminder before each meeting (0–15 minutes, default 5): chime, Windows notification, card with Join & track | Anywhere | none (needs a real calendar) |
| Meetings on the Calendar, Join on the selected day | Calendar | none (needs a real calendar) |
| A meeting timer shows the meeting's title; its time counts on the meeting (and its project, if set) | Timer | server: v080 |

## Changed in 0.8.1 (your comments)

| Change | Where it is now | Test |
|---|---|---|
| Start Workday › Today's focus has a **From Today** list, so tasks already planned for today can always be picked; a draft from earlier in the day takes in tasks added to Today since | Start Workday | e2e: v081 |
| A project with no open tasks (for example a new one) shows as a card in Plan's To Do group and under "Projects without tasks" in Start Workday; Today, This Week or Add makes its first task, named like the project | Plan; Start Workday | e2e: v081 |
| **Backlog is now called To Do** (Plan, Start Workday "From To Do", Quick add, task panel, notes) | Everywhere | e2e: m5-plan, v020 |

## Added in 0.8.2

| Feature | Where it is now | Test |
|---|---|---|
| Updates inside the app: checks when it starts, every hour, and when you come back to the window; downloads by itself; **Restart to update** appears in the top bar when ready | Top bar | e2e: v082 (simulated bridge); Electron checked by hand |
| About and updates: your version, Check for updates, download progress, Restart and update now | Settings › About and updates | e2e: v082 |

## Windows app (apps/desktop)

| Feature | Where it is now | Test |
|---|---|---|
| Own window showing the app; outside links (Huly) open in the normal browser | Desktop app | desktop smoke run (Linux) |
| Close keeps it in the tray (reminders and chime keep working); tray menu: Open, Start with Windows, Open data folder, version, Quit | Tray icon | desktop smoke run (close hides) |
| Starts with Windows, hidden in the tray (on by default, switchable) | Tray menu | not yet run on Windows |
| Self-update from GitHub releases; "Restart to update" | Notification, tray menu | not yet run on Windows |
| Sound and notifications without a first click | Desktop app | desktop smoke run |
| Ctrl+R / F5 reload, Ctrl +/−/0 zoom | Desktop app | none |

## Not built yet (so not in this list)

Discord sending, Huly live lookup, voice notes (Phase 3). Final phase: hosting MonksTracker on a server (open it from your phone or another PC), with a proper login.
