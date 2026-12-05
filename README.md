<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo.svg" width="110" alt="ToDoTree logo: a root node with two child nodes">
  </picture>
</p>

# ToDoTree

Build **process trees and to-do trees** visually: draggable cloud-shaped nodes, with the root at the top and
the branches growing downwards. It is a single file, [`index.html`](index.html): open it with a double click in
any browser. It works **offline** and sends nothing over the network, unless you turn on the optional
[Google Drive](#google-drive-backup) or [Dropbox](#dropbox-backup) backup or [send a tree to another app](#send-to-other-apps).

## Usage

Open `index.html` in your browser. Your data stays in the browser and is saved automatically (in `localStorage`, with a
copy in IndexedDB that takes over when `localStorage` is full).

| Action | How |
| --- | --- |
| Open the node **card** (title, dates, checklist, tags, notes…) | double click / double tap, `F2`, or the **Details** button |
| Close the card | `Esc`, **Close**, `Enter` in the title, or click elsewhere |
| New child / sibling | `Tab` / `Enter` |
| Mark as done | `Space` (on a parent it sets every leaf below it) |
| Delete | `Delete` / `Backspace` (on a root or a free node it removes its whole tree); `Ctrl+Z` brings it back |
| Select several nodes | `Shift+click` (or `Ctrl`/`Cmd+click`); `Delete`, `Space`, color and priority apply to all of them |
| Copy / cut / paste a branch | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` (pastes under the selected node) |
| Duplicate a branch | `Ctrl+D` |
| Focus on a branch | `F` (again on the focused node: one level up) · `Shift+F` shows everything |
| A node waits for another | **Wait for…** in the toolbar (or in the card), then click the node that must be done first |
| Move between nodes | arrow keys |
| Undo / redo | `Ctrl+Z` / `Ctrl+Y` |
| Search | `Ctrl+F` |
| Attach under another node | drag a node **under** another one and push it against its bottom edge (that node gets a dashed outline); it works for free nodes and whole trees too. Dropping a node right **onto** another one also works |
| Detach (make it a free node) | `D` or **Detach** in the toolbar: the branch leaves its hierarchy and becomes a tree of its own, where it is |
| Free position | drag a node into empty space (passing a sibling reorders it) |
| Move without the grid | hold `Alt` while dragging |
| Reset manual moves | **Tidy up** button |
| Pan / zoom | drag the background / wheel or pinch |

### The node card

Double click a node to open a card where you can set, for every node:

- **Title** and **done** state;
- **Priority** (low, medium, high);
- **Dates**: start and due date, with the shortcuts *Today / Tomorrow / In 1 week*;
- **Repeat** (every day, week or month): when you mark the node as done, the due date moves to the next cycle
  and the checklist starts over;
- **Color**;
- **Checklist** of tickable items (`Enter` adds an item; pasting several lines creates several items);
- **Tags** (searchable from the search box);
- **Waits for**: the nodes that must be done first (see [Dependencies](#dependencies));
- multi-line **Notes**.

The node shows a summary (priority, dates, `☑ 2/5`, tags, note). Everything you change in a card is undone with a
single `Ctrl+Z`. The Markdown export includes dates, priority, tags, notes and the checklist.

Numbering (1, 1.1, 1.2…) is computed from the order of siblings, left to right.

## Dependencies

A node can **wait for** other nodes, in any tree: a dashed arrow goes from the node that must be done first to the one
that waits. While it waits, the node has a dashed border and a `⛓ waits for N` badge; when the other node is done the
arrow turns green. Loops (two nodes waiting for each other) and links inside the same branch are refused.

## Focus

`F` (or **Focus** in the toolbar) shows only the selected branch, with breadcrumbs at the top to go back up. Everything
keeps working inside the branch: editing, dragging, search, export (the export of "the current tree" uses the branch).

## Copy, paste and templates

`Ctrl+C` copies the selected branches: other apps receive a Markdown list, ToDoTree receives everything (dates, notes,
checklist, dependencies). `Ctrl+V` pastes under the selected node, or as new trees when nothing is selected. Pasting a
Markdown or plain-text list copied from anywhere else creates the nodes too.

**Templates** keep a branch to insert again and again, for example a recurring process: select its top node, open
**Templates** and save it. Insert it under the selected node or start a new tree from it; the copy starts as not done.

## Agenda and reminders

**Agenda** lists the open tasks with dates from every tree: late, today, next 7 days, later. The button shows how many
are late or due today; clicking a task opens its branch and selects it. Tick **Reminders** to get a system notification
when tasks are due or late (once a day per task, while the app is open in a tab).

## Export and import

**Files → Export** shows the file before you save it: pick a format on the left, choose what goes in it
(this tree, the selected branch or all trees, where the format allows) and the preview on the right is exactly what
you get; **Copy** puts it on the clipboard, **Download** saves it.

| Format | What | Opens in |
| --- | --- | --- |
| JSON backup | all trees and templates | ToDoTree (import restores everything) |
| Markdown `.md` | this tree, the selected branch or all trees | any editor, Obsidian, GitHub |
| OPML `.opml` | all trees, this tree or the selected branch | Workflowy, Dynalist, Logseq, OmniOutliner and other outliners |
| Mind map `.mm` | this tree or the selected branch | FreeMind, Freeplane, XMind, MindNode, SimpleMind |
| Mermaid `.mmd` | this tree or the selected branch, as a flowchart | GitHub, GitLab, Notion, Obsidian |
| Calendar `.ics` | open tasks with dates, as all-day events | Google Calendar, Apple Calendar, Outlook |
| PNG / SVG image | what is on the screen | anywhere |

**Import** shows what the file holds (its trees, drawn as outlines, and how many nodes) before adding anything. It reads JSON backups, Markdown or plain-text lists, OPML files and FreeMind / Freeplane maps. An OPML made by
ToDoTree gives back one tree per outline; one from another outliner becomes a single tree. Importing the same file twice
never mixes up the nodes.

## Look and fonts

A floating column on the left holds every part of the app, each with an icon and its name; its panels open beside
it:

- **Trees**: the list of trees, each with its progress, plus *Templates* and *Delete this tree*;
- **Show**: one tree or all of them, *Open tasks only*, *Numbers*, each with what it changes;
- **Agenda**: what is late, due today and coming up;
- **Look**: light or dark, and the style (point at one to see it on the page before choosing);
- **Font**: the font picker;
- **Files**: whether everything is saved, the backups with their state, export and import;
- **Sync**: Sync and send, to keep branches in step with other apps.

At the top are the tree's name (**+** starts a new one), search and the save state; undo, redo, tidy up and fit
float at the bottom right. **Studio**, the default style, is warm and quiet: paper background, an ink root, and nodes
on one line (check, number, title, then dates, priority and counts in grey) with the colour of their branch on the
left edge; *Glass*, *Minimal*, *Bold*, *Blueprint* and *Brutalist* are the others. A branch whose tasks have no
sub-tasks lists them in a column under it, like a checklist, so even a wide plan stays readable.

In **Sync and send** each app opens with a band in its colour: what the branch becomes there and one button (connect,
then sync or send). Under it, a picture of your branch as that app will show it, what stays in step, what only
ToDoTree keeps, and how your data is handled.

The app is set in IBM Plex Sans (and IBM Plex Mono for file types and code), built into the page (SIL Open Font
License, see `fonts/OFL-IBM-Plex.txt`), so it looks the same on every system and offline.

**Font** opens the font picker: featured fonts, then the whole [Fontsource](https://fontsource.org) catalogue
(over 2,000 free and open-source fonts) with search and kinds, each name drawn in its own font, and a preview. A font
can be used for the whole app or for the nodes only. It is downloaded once (from jsDelivr) and kept in the browser,
so it still works offline; **Use the built-in font** goes back and deletes it.

## On a phone

The top keeps the tree, search, Show, Agenda and Look; a dock at the bottom has undo, redo, tidy up, fit, Sync and
**More**, a sheet with the backups (with their state), export and import, templates, delete tree and the theme.

## Install it as an app

Served by `npm start` (<http://localhost:5173>) the page can be **installed** (the install icon in the address bar of
Chrome and Edge, or *Add to Dock* in Safari). The installed app opens in its own window and works even when the local
server is not running.

## Several tabs

If the app is open in two tabs, a tab that is not being edited follows the other one. A tab with unsaved changes never
overwrites a newer save from the other tab: it asks whether to load the other version (`Ctrl+Z` brings yours back) or
keep this one.

## Folder backup

The **folder** backup (*Files* in the column on the left) keeps an automatic copy of all your trees in a folder you choose (for example one synced by
OneDrive or Dropbox). It keeps a single file, `todotree-backup.json`, always the latest version,
a few seconds after every change. In Chrome and Edge the browser writes the files itself; after a restart the button
turns amber and the next click anywhere allows the folder again.

In **Firefox** (and any browser without folder access) run `npm start`, open <http://localhost:5173> and type the full
path of the folder in the dialog: the local server writes the files, no extension or browser permission needed. The
chosen folder is remembered in `.backup-dir.json` (not committed). You can also set the `BACKUP_DIR` environment variable.

## Google Drive backup

The **Google Drive** button (its logo, under *Backup*) backs your trees up to a `ToDoTree` folder in **your own** Google Drive, automatically after
every change (a few seconds after you stop editing), and lets you restore them later. The app asks only for the
`drive.file` permission: it can see the files it created itself and nothing else. The backup is one file,
`todotree-backup.json`, updated in place (Drive keeps its revision history). Restoring replaces your trees and can be
undone with `Ctrl+Z`.

Google sign-in does not work from a `file://` page: open a copy served over https (or `npm start` on your computer).
If whoever hosts the copy has set it up, click **Google Drive → Sign in with Google** and tick **Back up automatically
after every change**. Otherwise paste your own OAuth client ID in the dialog: [SELF-HOSTING.md](SELF-HOSTING.md)
explains how to create one (and how to set it up once for all the users of your copy).

Good to know:

- Google access tokens last about an hour. When one expires, the Drive button turns amber and the next click anywhere in
  the app renews the sign-in (a small Google window may flash) and uploads whatever is waiting.
- The client ID is stored in your browser's `localStorage`; the access token is kept in memory only.
- Disconnecting stops the backups and revokes the token; the backup stays on your Drive.
- Everything else in the app keeps working offline; the Drive code only talks to Google after you connect it.

## Dropbox backup

The **Dropbox** button (its logo, under *Backup*) does the same with your Dropbox: `todotree-backup.json` in the app's own folder (*Apps*), the
only folder the app can see, overwritten by each backup (Dropbox keeps the earlier versions), automatically after
every change if you tick the box, and restored on request (undo with `Ctrl+Z`). Like Google, Dropbox sign-in needs a
page served over https or `npm start`. If whoever hosts the copy has set it up, click **Dropbox → Sign in with
Dropbox**; otherwise enter the app key of a Dropbox app of your own ([SELF-HOSTING.md](SELF-HOSTING.md)). Dropbox
gives the app a token that keeps working, so automatic backups go on without signing in again; **Disconnect** revokes
it, and the backup stays in your Dropbox.

## Send to other apps

The **Sync** button (top right) opens *Sync and send*: the services on the left, each with its logo and
whether it is connected, the branches already synced at the top. It sends the selected branch (or the current tree, when nothing is selected) to another app.
Sending the same branch again **updates** what was sent before: renamed, moved, completed and deleted nodes are
changed there too, without copies. Changes made inside the other app do not come back to ToDoTree.

- **Google Calendar**: the open tasks with a date become all-day events (over the start–due range, with the repeat) in
  a **ToDoTree** calendar that the app creates. Done tasks and tasks without dates are removed from it. The app asks
  only for the `calendar.app.created` permission, so it cannot see your other calendars.
- **Webhook** (Zapier, Make, n8n, Slack and anything that accepts one): paste its URL and the branch is posted as
  JSON, with a ready-made `text` line that chat apps show as the message. Tick **Also send an event whenever a task is
  done or reopened** to post `task.completed` / `task.reopened` on every change (also for repeating tasks, with
  their next date; many changes at once become one `tasks.bulk`). Works from a `file://` page too, with no sign-in.
  Services that do not accept calls from a web page (like Slack) get the same JSON as a form field named `payload`.
- **Things 3** (Mac, iPhone, iPad): **Send to Things** hands the branch to the Things app on the same device as a new
  project. Its children become to-dos, and what is under a to-do its checklist (deeper nodes join the checklist with
  the path in their title); when every child has tasks of its own, the children become headings with their to-dos.
  Notes, deadlines (due dates), tags (Things leaves out tags it does not have yet) and done states go along. Things
  has no web API, so this goes through its `things:///` link, works from a `file://` page too, makes a new project
  each time and gets nothing back. Things takes up to 250 to-dos per send and 100 checklist items per to-do.

Google Calendar and Google Tasks (below), like the Drive backup, need the page served over https (or `npm start`) and Google
sign-in, set up as described in [SELF-HOSTING.md](SELF-HOSTING.md) with the **Google Tasks API** and the **Google
Calendar API** enabled. The ids of what was sent and the webhook URL are kept in your browser
(`localStorage`) and go only to that service, so sending from another browser or computer makes new copies.

## Sync with other apps

Some apps can stay **in sync both ways** with a branch: what you add, complete, rename, move, reorder or delete on
either side shows up on the other, together with dates, repeats, notes, priority and tags. Open **Sync**: each service has a card
with what stays in step, then **1 · Connect** (sign in, or paste a token: the link next to the field opens the page
that gives it) and **2 · Sync** (sync the selected branch, or import from the service).

- **Todoist**: paste your API token (Todoist → *Settings → Integrations → Developer*), then **Sync this branch** (it makes a project named after the branch) or **Import a project** (it becomes a new tree). Works from a
  `file://` page too.
- **Google Tasks**: **Sync this branch** makes a task list named after the branch; **Import a
  list** turns a list into a new tree. Its children are tasks and everything under them their subtasks (Google Tasks
  has one level of subtasks: deeper nodes keep their place here). Titles, done state, due dates and notes are synced;
  priority, tags and repeats stay here. It needs Google sign-in (above); a sync in the background uses the sign-in
  while it lasts (an hour), then **Sync now** asks Google again.
- **Microsoft To Do**: **Sync this branch** makes a list named after the branch; **Import a
  list** turns a list into a new tree. Its children are tasks and everything under them their steps. Tasks keep
  titles, done state, due dates, repeats (every day, week or month), notes, importance (High and Medium priority are
  "important" there, Low is low importance) and categories (= tags); steps only a title and a tick. To Do has no order
  an app can set, so the order here is kept, and a task moved under another task (or a step to another task) is made
  again in its new place. You sign in with your Microsoft account in a small window; the sign-in lasts a day for
  syncs in the background, then **Sync now** asks again. It needs the page served over https (or `npm start`) and a
  Microsoft app ID, set up once by whoever hosts the copy ([SELF-HOSTING.md](SELF-HOSTING.md)). A repeating task
  completed in To Do comes back as done, with the next one as a new task, as To Do makes it.
- **Trello**: **Sync this branch** makes a board named after the branch; **Import a board** turns a
  board into a new tree. The branch's children become lists, theirs cards, and everything under a card the items of
  its checklist. Cards keep titles, done state (the card's *complete* tick), due dates, descriptions (= notes) and
  labels (= tags); lists keep only their title and checklist items a title and a tick. The order is synced both ways,
  a card can move between lists, and anything else that changes level is made again in its new place. Deleted here,
  a list or card is archived in Trello (so it can be restored); archived in Trello, it is deleted here. Paste a token
  for your Trello account: **Get a token** opens the Trello page that gives it. A copy hosted by someone else
  usually has a Trello API key set up ([SELF-HOSTING.md](SELF-HOSTING.md)); otherwise enter the key of a Power-Up of
  your own. Works from a `file://` page too.
- **Asana**: paste a personal access token (Asana → *My settings → Apps → Developer apps*, or the
  [developer console](https://app.asana.com/0/my-apps)), then **Sync this branch** (it makes a project
  named after the branch, in your first workspace) or **Import a project**. Its children are the project's tasks and
  everything under them subtasks, to any depth. Titles, done state, due dates, notes and tags (Asana tags) are synced,
  and priority too when the project has a *Priority* drop-down field (High, Medium, Low); repeats stay here. Sections
  are left as they are: new tasks go to the end of the project. A task deleted here goes to Asana's trash. Works from
  a `file://` page too.
- **Linear**: paste a personal API key (Linear → *Settings → Security & access → Personal API keys*), then **Sync
  this branch** (it makes a project named after the branch, in your first team) or **Import a
  project**. Its children are the project's issues and everything under them sub-issues, to any depth. Titles, done
  state (a completed or canceled issue is done; done here moves it to the team's first *Done* state, reopened to
  *Todo*), due dates, descriptions, priority (Urgent and High are High here) and labels are synced; repeats stay
  here. Issues Linear archives stay in the tree; a node deleted here goes to Linear's trash. Works from a `file://`
  page too.
- **GitHub**: paste a personal access token (a [fine-grained one](https://github.com/settings/personal-access-tokens/new)
  for your repositories with *Issues: read and write*, or a classic one with the `repo` scope), then **Choose a
  repository** and **Sync this branch here** (it makes an issue named after the branch) or **Import an issue…**.
  Its children are the issue's sub-issues, and everything under them their sub-issues, as deep as GitHub allows
  (eight levels: deeper nodes join their ancestor there). Titles, done state (closed), descriptions and labels are
  synced; due dates, repeats and priority stay here. Sub-issues from other repositories of the same owner are synced
  too. GitHub lets only admins delete issues, so a node deleted here is taken out of its parent there and closed as
  *not planned*. Works from a `file://` page too.
- **Jira** (Cloud): make an [API token with scopes](https://id.atlassian.com/manage-profile/security/api-tokens)
  for Jira (`read:jira-work`, `write:jira-work`, `read:jira-user`), then enter your site, its ID (**Find it**, next to the Site ID field, opens the page that shows it: copy the `cloudId`), your account's email and the token. **Choose a
  project**, then **Sync this branch here** (it makes an epic named after the branch) or **Import an epic…**. The
  level under the branch becomes the epic's issues (Tasks), the next one their sub-tasks; deeper nodes become
  sub-tasks of their ancestor there. Summaries, done state (through the workflow's transitions), due dates,
  descriptions, priority (Highest and High are High here, Low and Lowest Low; Medium, Jira's default, is no priority)
  and labels are synced; repeats stay here. Issues follow the board order (Rank); sub-tasks keep Jira's order. A node
  that changes level is made again as the right type. A node deleted here is deleted in Jira, which needs the
  *Delete issues* permission. Works from a `file://` page too.
- **Obsidian** and **Logseq**: the branch becomes a list in a Markdown file of your vault or graph, kept in step
  both ways, nested to any depth, with titles, done state, due dates, repeats (every day, week or month), notes (the
  lines under an item), priority and tags. Choose the format, then **Sync this branch to a file** (pick or make the
  file in the vault's folder) or **Import a file**. Obsidian items use the Tasks plugin's format
  (`- [ ] Title #tag ⏫ 🔁 every week 📅 2026-06-01 ^tdt-ab12cd`); Logseq blocks use `TODO`/`DONE`, `[#A]`, `#tags`,
  `DEADLINE:` and an `id::` property. The ID at the end of each item (Obsidian hides block IDs when reading) is how
  the sync recognises it; items without one get one. What is before and after the list stays, and so do other Tasks
  fields, Logseq markers (`LATER`, `NOW`…), properties, `SCHEDULED:` and drawers. A file edited while the app writes
  it is read again first. It needs Chrome, Edge or another Chromium browser (they let a page read and write a file
  you pick), also from a `file://` page; after a restart, **Sync now** asks once to open the file again.
- **Notion**: the branch becomes a Notion page of nested to-dos (ticked when done), with dates as Notion dates and
  repeat, priority, tags, note and checklist in gray; edit them in Notion and they come back. Set it up once: create
  an *internal integration* at [notion.so/profile/integrations](https://www.notion.so/profile/integrations), copy its
  secret, open a Notion page and add the integration under **••• → Connections**, then paste the secret and the page
  link in the dialog. **Sync this branch** makes a page inside that page; **Import this page** turns the
  to-dos of that page into a new tree. Blocks other than to-dos are left alone. Notion cannot move blocks, so a task
  moved in this app is made again in its new place (Notion comments on it stay with the old one).

The synced branches are listed in the dialog, with **Stop syncing**. With **Sync automatically** (on by default) the
app syncs when it opens, every minute while it is visible and a few seconds after each change; **Sync now** does it
at once. Each sync is one step of `Ctrl+Z`, and undoing it is synced back too.
When the same field changed on both sides since the last sync, this app wins. A task deleted on one side is deleted on
the other (tasks added under it meanwhile move up a level). The app has no server, so it can only sync while it is
open: changes made elsewhere meanwhile come in the next time it opens. The links and tokens are kept in this browser.

## Host your own copy

ToDoTree is meant to be reused: fork it and publish it on GitHub Pages (a ready workflow), on any static host
(`npm run build`) or just on your computer (`npm start`). [SELF-HOSTING.md](SELF-HOSTING.md) explains how, and how to
set up Google and Microsoft sign-in (and a Trello API key) once so your users only press **Sign in**. No server and
no secrets are needed. The site also publishes an about page, a privacy policy and terms of use (`site/`), linked
from the Look panel; Google asks for them before it verifies the app.

## Several trees on the same page

Every tree you create is shown **side by side on the same canvas**, so you can keep a whole workspace in view:

- **+ New** adds a tree next to the others and brings it into view; the list at the top jumps to a tree.
- Drag a tree's **root** to move the whole tree anywhere; trees push each other away like the nodes do.
- Drag any node **onto a node of another tree** to move it there (undo with `Ctrl+Z`).
- The "current" tree is the one you last worked in: **Delete** removes it, **Markdown** exports it.
- Untick **Show → All trees** to see one tree at a time (the list then switches between them). The choice is remembered.

## Features

- **Smooth**: wheel zoom glides, *Fit* and search animate the view, and large trees stay fluid.
- **Bubble nodes**: nodes never overlap and push each other away like bubbles, even while you drag them.
- **Ceiling**: no node can go above the surface of the root.
- **Virtual 28 px grid** with snapping while dragging.
- **Vector graphics**: borders, text and links stay sharp at any zoom level.
- Multiple trees, undo/redo, search, "open only" filter, light/dark theme, six visual styles, 2,000+ fonts, phone layout, touch support.
- **Accessible**: screen readers see the canvas as a tree (levels, positions, expanded and done states) and hear
  what gets selected.
- **Backup**: export to many formats and import from a file, or let the app back up to a folder, to Google Drive or to Dropbox.
- **Send to other apps**: Google Calendar, updated in place when you send again, Things 3, and webhooks for Zapier,
  Make, n8n or Slack.
- **Two-way sync** with Todoist, Notion, Google Tasks, Microsoft To Do, Trello, Asana, Linear, GitHub issues,
  Jira, Obsidian and Logseq: tasks, structure, done state, dates and notes (with Todoist, Notion and Microsoft To Do also repeats, priority
  and tags; with Trello and GitHub labels; with Asana, Linear and Jira tags and priority; GitHub has no dates).

## Tests

You need Node.js and Chrome (or Edge, pointed to with `CHROME_PATH`).

```bash
npm install
npm test
```

`npm test` runs these Playwright suites side by side (`tests/all.js`; `TEST_JOBS=1` runs them one at a time,
`node tests/all.js run fuzz` runs only some):

- `tests/run.js`: a guided scenario (rename, drag, reattach, undo, search, zoom, saving, import…).
- `tests/features.js`: multiple selection, dependencies, focus, copy/paste, templates, agenda and reminders, every
  export and import format, IndexedDB storage, two tabs at once, accessibility and the installable offline app.
- `tests/folder.js`: the folder backup against a fake folder: choose, automatic copies, lost permission, stop.
- `tests/folder-server.js`: the same backup through the local server (the Firefox path), against the real `tools/serve.js`.
- `tests/drive.js`: the Google Drive backup against a fake Google sign-in and a fake Drive (no credentials needed):
  connect, automatic backups, expired sign-in, restore, offline, disconnect.
- `tests/dropbox.js`: the Dropbox backup against a fake Dropbox sign-in (PKCE, refresh tokens) and fake file endpoints
  from an https origin and from `file://`: a refused sign-in, automatic backups, a renewed token, lost access and
  Reconnect, restore and undo, no backup yet, disconnect.
- `tests/send.js`: sending to Google Calendar against a fake sign-in and a fake Calendar: first send, sending again
  after changes, a deleted calendar, expired sign-in, disconnect.
- `tests/gtasks.js`: two-way sync with a fake Google Tasks (ordered tasks and subtasks, pages of results): changes on
  either side and on both, nodes deeper than one level of subtasks, an expired sign-in, import, a deleted list.
- `tests/mstodo.js`: two-way sync with a fake Microsoft sign-in (PKCE, refresh tokens) and a fake Microsoft Graph
  (tasks and steps, pages of results, a 429, no `$expand`): changes on either side and on both, tasks made into
  steps and back, an expired sign-in, import, a deleted list, the sign-in window not starting the app.
- `tests/trello.js`: two-way sync with a fake Trello API (boards, lists, cards, checklists, labels, positions, a
  429): the token page, changes on either side and on both, cards moved between lists, nodes that change level,
  archiving, a refused token, import, a closed or deleted board.
- `tests/asana.js`: two-way sync with a fake Asana API (workspaces, nested subtasks, tags, a Priority field, pages,
  a 429) from a `file://` page: changes on either side and on both, subtasks moved in and out of the project,
  reordering, import from several workspaces, an archived or deleted project.
- `tests/linear.js`: two-way sync with a fake Linear GraphQL API (teams and workflow states, nested sub-issues,
  labels, batched mutations, pages, a rate limit) from a `file://` page: changes on either side and on both,
  canceled and archived issues, moves in and out of a parent, another team's issue, import, an archived or deleted
  project.
- `tests/github.js`: two-way sync with a fake GitHub REST API (repositories, issues and sub-issues, labels, GitHub's
  limits on depth and parents) from a `file://` page: changes on either side and on both, a branch deeper than eight
  levels, sub-issues from another repository, deletes closed as not planned, a refused token, a rate limit, a
  repository the token may not change, import, a deleted issue.
- `tests/jira.js`: two-way sync with a fake Jira Cloud API behind the Atlassian gateway (projects and issue types,
  epics, sub-tasks, transitions, JQL pages, Rank, screens) from a `file://` page: the site ID page, changes on either
  side and on both, nodes that change level, a refused token, a 429, import from a project without Rank, priority
  or the right to delete, a deleted epic.
- `tests/vault.js`: two-way sync with Markdown files through an in-memory File System Access API: Obsidian (Tasks
  format) and Logseq, edits in the file (front matter, moves, new items without IDs), edits here, a file changed while
  it is written, lost access and "Sync now", import of a Logseq page, a deleted file, a browser without file access.
- `tests/todoist.js`: two-way sync with a fake Todoist (Sync API with incremental tokens) from a `file://` page:
  linking, changes on either side and on both at once, deletions, undo, automatic sync, a lost sync token, import,
  a deleted project, errors, stop.
- `tests/notion.js`: two-way sync with a fake Notion API (ordered blocks, cursors, last edited time, a 429) from a
  `file://` page: changes on either side and on both, blocks written by the user, an unchanged page read with one
  request, import, a page in the trash, a refused secret.
- `tests/webhook.js`: webhooks from a `file://` page against fake receivers (with and without CORS, Slack):
  sending a branch, events for done/reopened/repeating tasks, bulk changes, undo.
- `tests/things.js`: sending to Things 3, reading the `things:///json` link the page opens: headings or to-dos,
  checklists, fields, a single task, the 250 to-do limit, long checklists.
- `tests/fonts.js`: the font picker against a fake Fontsource catalogue and font files: featured fonts and the
  catalogue, search and kinds, using a font, offline after a reload, nodes only, a failed download, back to the
  system font, an offline catalogue, invalid saved data.
- `tests/mobile.js`: the phone layout: the top bar fits, the dock (undo, redo, fit, Sync), the More sheet and its
  state dots, touch target sizes, and the full bar back on a wide screen.
- `tests/a11y.js`: axe-core (WCAG 2.1 A and AA) on the app and every dialog and menu, light, dark and phone; serious
  and critical problems fail.
- `tests/site.js`: the built site under a sub-path (as on GitHub Pages) with the host's Google client ID,
  Microsoft application ID and Trello API key, and `npm start` with `GOOGLE_CLIENT_ID`.
- `tests/live.js` (`LIVE_URL=… npm run test:live`, not part of `npm test`): a published copy in a real browser, run by
  the Pages workflow after each deployment: the files, the settings in the page, the app, the service worker, offline.
- `tests/visual.js` (`npm run test:visual`, not part of `npm test`): 11 screenshots compared pixel by pixel with
  `tests/visual/*.png`. The references come from Playwright's container (the CI job **Visual**), because fonts and
  anti-aliasing differ between machines; when a change of the look is wanted, the job's artifact has the new images.
- `tests/fuzz.js`: random actions with invariant checks (no overlaps, no nodes above the ceiling, valid model,
  consistent undo/redo). Configurable with `FUZZ_SEEDS`, `FUZZ_STEPS` and `FUZZ_VERBOSE`.

The suites run in Chrome (or Playwright's Chromium when Chrome is not installed). `BROWSER=firefox` or
`BROWSER=webkit` runs them in the other engines (`npx playwright install firefox webkit` once); `npm run test:browsers`
runs the suites that do not depend on Chrome-only features.

`npm run bench` measures frame times while dragging, zooming and panning big trees with a throttled CPU.

The tests also run on GitHub Actions on every push to `main` and on pull requests: every suite in Chrome, the
main scenario, the features, the fuzz test and the phone layout in WebKit (Safari's engine), and the visual test. Firefox is not run there; run it locally
with `BROWSER=firefox`.

What the suites cannot cover (the real sign-in windows and services) is in [MANUAL-CHECKS.md](MANUAL-CHECKS.md): a
15-minute checklist to run by hand on the published copy.

## Development notes

See [`DEVELOPMENT.md`](DEVELOPMENT.md): data model, structure of `index.html` and internal rules.

## License

Copyright © 2026 Jacopo Garau and Antonio Tangaro. **All rights reserved.** The code is visible for viewing purposes only; it may not
be copied, modified or distributed without written permission. See [`LICENSE`](LICENSE).

The logos of the services come from [Simple Icons](https://simpleicons.org) (CC0) and the Google and Microsoft brand
marks; they are trademarks of their owners and are shown only to name the service each button connects to.
