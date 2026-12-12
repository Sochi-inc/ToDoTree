<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo.svg" width="96" alt="ToDoTree logo: a root node with two child nodes">
  </picture>
</p>

# ToDoTree

[![Tests](https://github.com/Sochi-inc/ToDoTree/actions/workflows/test.yml/badge.svg)](https://github.com/Sochi-inc/ToDoTree/actions/workflows/test.yml)
[![Published](https://github.com/Sochi-inc/ToDoTree/actions/workflows/pages.yml/badge.svg)](https://sochi-inc.github.io/ToDoTree/)
[![License: MIT](https://img.shields.io/badge/license-MIT-2f4a7a.svg)](LICENSE)
[![One file](https://img.shields.io/badge/one%20file-index.html-1c1917.svg)](index.html)
[![Works offline](https://img.shields.io/badge/works-offline-3f7d58.svg)](#install-it-as-an-app)

`ToDoTree` is a visual planner where every plan is a **tree**: the goal at the top, the steps branching below it,
and the tasks at the leaves. It is a single HTML file with no server, no account and no build step: open it and
start planning. Feature highlights:

* Trees you can drag, fold and focus, laid out for you as real trees that grow and shrink to fit the screen.
* Every task can have dates, a repeat, a priority, tags, a checklist, notes and tasks it **waits for**.
* An agenda across all your trees, with reminders.
* **Two-way sync** with Todoist, Google Tasks, Microsoft To Do, Notion, Trello, Asana, Linear, GitHub, Jira,
  Obsidian and Logseq, and **send** to Google Calendar, Things 3 or any webhook.
* Backups to a folder, Google Drive or Dropbox; export to Markdown, OPML, mind maps, Mermaid, calendars and images,
  with a preview of the file before it is made.
* Six visual styles, light and dark, 2,000+ fonts, a phone layout, keyboard shortcuts for everything.
* Private by design: your trees stay in your browser until **you** connect a service.

You can think of `ToDoTree` as a little bit of a mind map, an outliner and a to-do list, in one canvas.

<p align="center">
  <a href="https://sochi-inc.github.io/ToDoTree/"><img src="assets/screenshots/hero.jpg" alt="ToDoTree: a website relaunch planned as a tree, with phases, branches of tasks, dates, priorities, dependencies and a second tree of recurring team tasks"></a>
</p>

<p align="center"><b><a href="https://sochi-inc.github.io/ToDoTree/">Open the app</a></b> · <a href="#usage">Usage</a> · <a href="#integrations">Integrations</a> · <a href="SELF-HOSTING.md">Host your own copy</a></p>

## Table of Contents

* [Usage](#usage)
  - [Keyboard and mouse](#keyboard-and-mouse)
  - [The node card](#the-node-card)
* [Installation](#installation)
  - [Use the published copy](#use-the-published-copy)
  - [Open the file](#open-the-file)
  - [Run it on your computer](#run-it-on-your-computer)
  - [Install it as an app](#install-it-as-an-app)
* [Gallery](#gallery)
* [Documentation](#documentation)
  - [Trees and branches](#trees-and-branches)
  - [Dependencies](#dependencies)
  - [Focus](#focus)
  - [Copy, paste and templates](#copy-paste-and-templates)
  - [Agenda and reminders](#agenda-and-reminders)
  - [Show, Look and Font](#show-look-and-font)
  - [Export and import](#export-and-import)
  - [Backups](#backups)
  - [On a phone](#on-a-phone)
  - [Several tabs](#several-tabs)
* [Integrations](#integrations)
  - [Two-way sync](#two-way-sync)
  - [Send](#send)
  - [How syncing works](#how-syncing-works)
* [Privacy](#privacy)
* [Host your own copy](#host-your-own-copy)
* [Development](#development)
  - [Tests](#tests)
* [Rules for contributing](#rules-for-contributing)
* [Security policy](#security-policy)
* [Comparisons against similar programs](#comparisons-against-similar-programs)
* [Questions you might have](#questions-you-might-have)
* [License](#license)

## Usage

Open the app, click a node and start typing. Your data is saved automatically in the browser (in `localStorage`,
with a copy in IndexedDB that takes over when `localStorage` is full).

The column on the left holds every part of the app, each with an icon and its name, and its panels open beside it:

| | Panel | What it holds |
| --- | --- | --- |
| 🌳 | **Trees** | every tree with its progress, *Templates*, *Delete this tree* |
| 👁 | **Show** | one tree or all of them side by side, *Open tasks only*, *Numbers* |
| 📅 | **Agenda** | what is late, due today and coming up, across all trees |
| ◐ | **Look** | light or dark, and the style (point at one to try it) |
| A | **Font** | the font picker |
| ⤓ | **Files** | the save state, the backups, export and import |
| ⟳ | **Sync** | Sync and send, to keep branches in step with other apps |

At the top are the tree's name (**+** starts a new one), search and the save state; undo, redo, tidy up and fit
float at the bottom right.

### Keyboard and mouse

| Action | How |
| --- | --- |
| Open the node **card** (title, dates, checklist, tags, notes…) | double click / double tap, `F2`, or **Details** |
| Close the card | `Esc`, **Close**, `Enter` in the title, or click elsewhere |
| New child / sibling | `Tab` / `Enter` |
| Mark as done | `Space` (on a parent it sets every task below it) |
| Delete | `Delete` / `Backspace` (on a root it removes its tree); `Ctrl+Z` brings it back |
| Select several nodes | `Shift+click` (or `Ctrl`/`Cmd+click`); delete, done, colour and priority apply to all |
| Copy / cut / paste a branch | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` (pastes under the selected node) |
| Duplicate a branch | `Ctrl+D` |
| Focus on a branch | `F` (again: one level up) · `Shift+F` shows everything |
| A task waits for another | **Wait for…** in the toolbar or the card, then click the task that comes first |
| Move between nodes | arrow keys |
| Undo / redo | `Ctrl+Z` / `Ctrl+Y` |
| Search | `Ctrl+F` |
| Attach under another node | drag it **under** a node and push it against its bottom edge (the target gets a dashed outline), or drop it right **onto** a node |
| Detach (make it a tree of its own) | `D` or **Detach** under **⋯** in the toolbar |
| Free position | drag a node into empty space (passing a sibling reorders it); hold `Alt` to move without the grid |
| Reset manual moves | **Tidy up** |
| Pan / zoom | drag the background / wheel or pinch |

### The node card

Double click a node to open its card. Every node can have:

- a **title** and a **done** state;
- a **priority** (low, medium, high) and a **colour**;
- **dates**: start and due, with *Today / Tomorrow / In 1 week*;
- a **repeat** (every day, week or month): marking it done moves the due date to the next cycle and resets the
  checklist;
- a **checklist** (`Enter` adds an item; pasting several lines adds several);
- **tags**, found by search;
- the tasks it **waits for** (see [Dependencies](#dependencies));
- multi-line **notes**.

The node shows a summary in grey after its title (dates, priority, `☑ 2/5`, tags, note). Everything changed in a
card is undone with a single `Ctrl+Z`. Numbering (1, 1.1, 1.2…) follows the order of siblings.

## Installation

### Use the published copy

<https://sochi-inc.github.io/ToDoTree/> is always the latest version, with Google, Microsoft, Dropbox and Trello
sign-in set up.

### Open the file

Download [`index.html`](index.html) and open it with a double click. Everything works offline, including the token
based integrations (Todoist, Notion, Trello, Asana, Linear, GitHub, Jira, webhooks). Signing in with Google,
Microsoft or Dropbox needs a page served over https or `localhost`.

### Run it on your computer

```bash
git clone https://github.com/Sochi-inc/ToDoTree.git
cd ToDoTree
npm start            # http://localhost:5173
```

`npm start` needs only Node.js. Set `GOOGLE_CLIENT_ID` (and the other IDs in [SELF-HOSTING.md](SELF-HOSTING.md))
to sign in with your own apps.

### Install it as an app

Served over https or by `npm start`, the page can be **installed** (the install icon in the address bar of Chrome
and Edge, or *Add to Dock* in Safari). The installed app opens in its own window and works offline.

## Gallery

<table>
  <tr>
    <td width="50%"><img src="assets/screenshots/sync.jpg" alt="Sync and send: Linear's band in its colour, a picture of the branch as Linear shows it, what stays in step and the two steps to connect"><p align="center"><b>Sync and send</b>: what your branch becomes in each app</p></td>
    <td width="50%"><img src="assets/screenshots/export.jpg" alt="Export: formats on the left, what goes in on top, and a live preview of the Markdown file"><p align="center"><b>Export</b>: see the file before you save it</p></td>
  </tr>
  <tr>
    <td><img src="assets/screenshots/agenda.jpg" alt="The agenda: late, today, next 7 days and later, across both trees"><p align="center"><b>Agenda</b>: every dated task, in every tree</p></td>
    <td><img src="assets/screenshots/dark.jpg" alt="The same workspace in the dark theme"><p align="center"><b>Dark</b>, and five more styles</p></td>
  </tr>
  <tr>
    <td><img src="assets/screenshots/look.jpg" alt="The Look panel: light or dark, and six styles each with a sample"><p align="center"><b>Look</b>: point at a style to try it</p></td>
    <td align="center"><img src="assets/screenshots/phone.jpg" width="280" alt="On a phone: one branch in focus, with the dock at the bottom"><p align="center"><b>On a phone</b>: a dock for the main actions</p></td>
  </tr>
</table>

## Documentation

### Trees and branches

Every tree you create is shown **side by side on the same canvas**, so a whole workspace stays in view (untick
**Show → All trees** to see one at a time). Trees are laid out for you and never overlap: nodes push each other
away like bubbles, even while you drag them, and nothing goes above the root.

Every tree is drawn as a tree: the children of a node sit side by side under it, each joined to it by a line. The
view **follows the tree**: a small tree is shown larger, and as you add nodes it zooms out so the whole tree stays
on the screen, between the side rail and the bars. A big tree also gets smaller cards and tighter gaps. When a node
has so many children that one row would be too wide to read, they **wrap into rows**: a trunk runs down from the
parent between the cards and branches out to each row, so no line crosses a card (several trees wrap into rows the
same way). Pan or zoom by hand and the view stays where you put it, until you press **Fit**. Drag a root to move its
whole tree, drag a node onto a node of another tree to move it there, and **Tidy up** puts back everything you moved
by hand.

### Dependencies

A task can **wait for** other tasks, in any tree: a dashed arrow goes from the task that comes first to the one that
waits. While it waits, the task has a dashed border and a `⛓ waits for N` badge; when the other one is done the
arrow turns green. Loops and links inside the same branch are refused.

### Focus

`F` (or **Focus** in the toolbar) shows only the selected branch, with breadcrumbs to go back up. Everything keeps
working inside it: editing, dragging, search, and export (where "this tree" means the branch).

### Copy, paste and templates

`Ctrl+C` copies the selected branches: other apps receive a Markdown list, ToDoTree receives everything (dates,
notes, checklist, dependencies). `Ctrl+V` pastes under the selected node, or as new trees when nothing is selected.
A Markdown or plain-text list copied from anywhere else becomes nodes too.

**Templates** (in **Trees**) keep a branch to insert again and again, like a recurring process: select its top
node, open **Templates** and save it. The list is on the left and the chosen template is drawn as a tree on the
right; insert it under the selected node or start a new tree from it. Copies start as not done.

### Agenda and reminders

**Agenda** lists the open tasks with dates from every tree: late, today, next 7 days, later. Its badge counts what
is late or due today, and a click opens the task's branch. Tick **Reminders** for a system notification when tasks
are due or late (once a day per task, while the app is open).

### Show, Look and Font

**Show** picks what is on the page: one tree or all of them, *Open tasks only* (it says how many done tasks it
hides) and *Numbers*. **Look** holds the theme and the style: **Studio**, the default, is crisp and neutral, with nodes
on one line and the colour of their branch as a dot; *Glass*, *Minimal*, *Bold*, *Blueprint* and
*Brutalist* are the others, and pointing at one shows it on the page before you choose.

The app is set in IBM Plex Sans and IBM Plex Mono, built into the page so it looks the same everywhere. **Font**
opens the picker: featured fonts, then the whole [Fontsource](https://fontsource.org) catalogue (over 2,000 free
fonts) with search, kinds and a preview, for the whole app or the nodes only. A font is downloaded once and kept in
the browser; **Use the built-in font** goes back and deletes it.

### Export and import

**Files → Export** shows the file before it is made: pick a format, choose what goes in it (this tree, the selected
branch or all trees, where the format allows), and the preview is exactly what you get. **Copy** or **Download**.

| Format | What | Opens in |
| --- | --- | --- |
| JSON backup | all trees and templates | ToDoTree (import restores everything) |
| Markdown `.md` | this tree, the selected branch or all trees | any editor, Obsidian, GitHub |
| OPML `.opml` | all trees, this tree or the selected branch | Workflowy, Dynalist, Logseq, OmniOutliner |
| Mind map `.mm` | this tree or the selected branch | FreeMind, Freeplane, XMind, MindNode |
| Mermaid `.mmd` | this tree or the selected branch, as a flowchart | GitHub, GitLab, Notion, Obsidian |
| Calendar `.ics` | open tasks with dates, as all-day events | Google Calendar, Apple Calendar, Outlook |
| PNG / SVG image | what is on the screen | anywhere |

**Files → Import** shows what a file holds (its trees, drawn as outlines, and how many nodes) before adding
anything. It reads JSON backups, Markdown or plain-text lists, OPML outlines and FreeMind / Freeplane maps;
importing the same file twice never mixes up the nodes.

### Backups

**Files** shows whether everything is saved and the state of each backup in words.

| | Backup | How |
| --- | --- | --- |
| 📁 | **Folder** | one file, `todotree-backup.json`, in a folder you choose (one synced by OneDrive or Dropbox works well), a few seconds after every change. Chrome and Edge write it themselves; other browsers use `npm start`, which writes the file for them. |
| <img src="assets/logos/gdrive.svg" width="20" alt=""> | **Google Drive** | the same file in a `ToDoTree` folder of **your** Drive, updated in place (Drive keeps the history). The app asks only for `drive.file`: it sees the files it made and nothing else. |
| <img src="assets/logos/dropbox.svg" width="20" alt=""> | **Dropbox** | the same file in the app's own folder (*Apps*), the only one it can see; Dropbox keeps the earlier versions. |

Restoring replaces your trees and can be undone with `Ctrl+Z`. Disconnecting stops the backups and revokes the
sign-in; the backup stays where it is.

### On a phone

The top keeps the tree, search, Show, Agenda and Look; a dock at the bottom has undo, redo, tidy up, fit, Sync and
**More**, a sheet with the backups, export and import, templates, delete tree and the theme. Pinch to zoom, drag
to pan, double tap a node to open its card.

### Several tabs

With the app open in two tabs, a tab that is not being edited follows the other one. A tab with unsaved changes
never overwrites a newer save: it asks whether to load the other version (`Ctrl+Z` brings yours back) or keep its
own.

## Integrations

Open **Sync**: each app has a band in its colour that says what your branch becomes there, with one button to
connect and then sync or send. Under it, a picture of your actual branch as that app will show it, what stays in
step, what only ToDoTree keeps, and where your data goes.

### Two-way sync

What you add, complete, rename, move, reorder or delete on either side shows up on the other.

| | App | Your branch becomes | Stays in step | Connect with |
| --- | --- | --- | --- | --- |
| <img src="assets/logos/todoist.svg" width="24" alt=""> | **Todoist** | a project of tasks and sub-tasks | titles, done, due dates, repeats, notes, priority, tags, order | API token |
| <img src="assets/logos/gtasks.svg" width="24" alt=""> | **Google Tasks** | a task list, with one level of subtasks | titles, done, due dates, notes | Google sign-in |
| <img src="assets/logos/mstodo.svg" width="24" alt=""> | **Microsoft To Do** | a list of tasks with steps | titles, done, due dates, repeats, notes, importance, categories | Microsoft sign-in |
| <img src="assets/logos/notion.svg" width="24" alt=""> | **Notion** | a page of nested to-dos | titles, done, order, and dates, repeats, priority, tags and notes in grey | integration secret |
| <img src="assets/logos/trello.svg" width="24" alt=""> | **Trello** | a board: lists, cards, checklists | titles, done, due dates, descriptions, labels, order | API token |
| <img src="assets/logos/asana.svg" width="24" alt=""> | **Asana** | a project of tasks and subtasks | titles, done, due dates, notes, tags, priority | personal access token |
| <img src="assets/logos/linear.svg" width="24" alt=""> | **Linear** | a project of issues and sub-issues | titles, done, due dates, descriptions, priority, labels | personal API key |
| <img src="assets/logos/github.svg" width="24" alt=""> | **GitHub** | an issue with sub-issues | titles, done (closed), descriptions, labels | personal access token |
| <img src="assets/logos/jira.svg" width="24" alt=""> | **Jira** | an epic, its issues and sub-tasks | summaries, done, due dates, descriptions, priority, labels | API token |
| <img src="assets/logos/obsidian.svg" width="24" alt=""> <img src="assets/logos/logseq.svg" width="24" alt=""> | **Obsidian · Logseq** | a list in a Markdown note | titles, done, due dates, repeats, notes, priority, tags | the file, picked in your vault |

<details>
<summary><b>The details of each app</b></summary>

- **Todoist**: paste your API token (*Settings → Integrations → Developer*), then **Sync this branch** (a project
  named after it) or **Import a project** (it becomes a new tree). Works from a `file://` page too.
- **Google Tasks**: **Sync this branch** makes a task list; **Import a list** turns one into a tree. Google Tasks has
  one level of subtasks, so deeper nodes keep their place here; priority, tags and repeats stay here. A background
  sync uses the sign-in while it lasts (an hour), then **Sync now** asks Google again.
- **Microsoft To Do**: the branch's children are tasks and everything under them their steps (steps keep only a title
  and a tick). High and Medium priority are "important" there. To Do has no order an app can set, so the order here
  is kept. The sign-in lasts a day for background syncs. A repeating task completed in To Do comes back as done, with
  the next one as a new task.
- **Notion**: create an *internal integration*, add it to a page under **••• → Connections**, then paste its secret
  and the page link. **Sync this branch** makes a page inside it; **Import this page** turns its to-dos into a tree.
  Dates, repeat, priority, tags, note and checklist appear in grey. Notion cannot move blocks, so a moved task is
  made again in its new place.
- **Trello**: children become lists, theirs cards, and what is under a card its checklist. A card can move between
  lists; anything else that changes level is made again. Deleted here, a card is archived in Trello; archived there,
  it is deleted here. **Get a token** opens Trello's page that gives it.
- **Asana**: children are tasks and everything under them subtasks, to any depth; priority syncs when the project
  has a *Priority* field. New tasks go to the end of the project; a task deleted here goes to Asana's trash.
- **Linear**: children are issues and everything under them sub-issues; completed or canceled is done here, done
  here moves it to the team's first *Done* state. A node deleted here goes to Linear's trash.
- **GitHub**: choose a repository; children are sub-issues, as deep as GitHub allows (eight levels). Sub-issues from
  other repositories of the same owner sync too. Only admins can delete issues, so a deleted node is closed as
  *not planned*.
- **Jira** (Cloud): an API token with `read:jira-work`, `write:jira-work` and `read:jira-user`, your site and its ID.
  Issues follow the board order; done goes through the workflow's transitions; deleting needs the *Delete issues*
  permission.
- **Obsidian · Logseq**: Obsidian items use the Tasks plugin's format
  (`- [ ] Title #tag ⏫ 🔁 every week 📅 2026-06-01 ^tdt-ab12cd`), Logseq blocks `TODO`/`DONE`, `[#A]`, `DEADLINE:`
  and an `id::`. What is around the list stays, and so do fields this app does not know. Needs a Chromium browser,
  which lets a page read and write a file you pick.

</details>

### Send

| | App | What goes there |
| --- | --- | --- |
| <img src="assets/logos/gcal.svg" width="24" alt=""> | **Google Calendar** | the open tasks with a date, as all-day events in a "ToDoTree" calendar the app makes; sending again updates them. The app asks only for `calendar.app.created`, so it cannot see your other calendars. |
| <img src="assets/logos/things.svg" width="24" alt=""> | **Things 3** | a new project on the same Mac, iPhone or iPad: to-dos (or headings with their to-dos), checklists, notes, deadlines and tags, through Things' own link. |
| <img src="assets/logos/webhook.svg" width="24" alt=""> | **Webhook** | the branch as JSON to Zapier, Make, n8n, Slack or any address, with a ready-made `text` line; optionally an event every time a task is done or reopened. |

### How syncing works

With **Sync automatically** (on by default) the app syncs when it opens, every minute while it is visible and a few
seconds after each change; **Sync now** does it at once. Each sync is one step of `Ctrl+Z`, and undoing it syncs back
too. When the same field changed on both sides, this app wins. The app has no server, so it syncs only while it is
open; changes made elsewhere come in the next time it opens.

## Privacy

There is no ToDoTree server and no analytics. Your trees live in your browser and leave it only when you connect a
backup or a service, and then only to that service. Tokens and keys stay in the browser that holds them. The full
policy is at <https://sochi-inc.github.io/ToDoTree/privacy.html>.

## Host your own copy

ToDoTree is meant to be reused: fork it and publish it on GitHub Pages (a ready workflow), on any static host
(`npm run build`) or on your computer (`npm start`). [SELF-HOSTING.md](SELF-HOSTING.md) explains how, and how to set
up Google, Microsoft, Dropbox and Trello once so your users only press **Sign in**. No secrets are needed: a host
registers only public IDs.

## Development

The whole app is [`index.html`](index.html): HTML, CSS and JavaScript, no framework and no build step.
[DEVELOPMENT.md](DEVELOPMENT.md) covers the data model, the structure of the file and its rules.

### Tests

```bash
npm install
npm test                              # every suite, side by side
node tests/all.js run features        # only some
BROWSER=webkit npm run test:browsers  # the main ones in Safari's engine
```

The suites are Playwright scripts against fake versions of every service, so they need no account and no network:
the main scenario, every feature, a fuzz test with invariant checks, the phone layout, accessibility (axe-core,
WCAG 2.1 AA), one suite per backup and per integration, the published site, and pixel comparisons of the main
screens. Every pull request runs them in Chrome and WebKit. What they cannot cover (real sign-in windows) is in
[MANUAL-CHECKS.md](MANUAL-CHECKS.md).

## Rules for contributing

For rules on how to contribute please refer to [CONTRIBUTING.md](CONTRIBUTING.md). Everyone taking part follows the
[Code of Conduct](CODE_OF_CONDUCT.md).

## Security policy

For the security policy and how to report a vulnerability privately, please refer to [SECURITY.md](SECURITY.md).

## Comparisons against similar programs

Each of these is excellent at what it does, and ToDoTree talks to several of them. ToDoTree's place is the space in
between: drawing a plan as a tree, then keeping the tasks in the apps where the work happens.

### Mind maps (XMind, FreeMind, MindNode)

Mind maps are great for exploring ideas freely. ToDoTree is built for plans that get done: every node is a task with
a done state, dates, a priority and dependencies, and progress adds up along the branches. It exports `.mm` files
for when you want the map elsewhere.

### Outliners (Workflowy, Dynalist, Logseq)

Outliners are the fastest way to type a structure. ToDoTree shows the same structure as a tree on a canvas, which
makes the shape of a plan visible at a glance, and reads and writes OPML so you can move between the two.

### Task managers (Todoist, Things, Microsoft To Do)

Task managers are where daily work lives, on every device. ToDoTree does not try to replace them: plan the branch
here, sync it there, and tick tasks off wherever you are.

## Questions you might have

_Q: Why a tree?_

A: Because plans branch. A goal splits into phases, phases into steps, steps into tasks, and a tree shows that at a
glance where a list hides it.

_Q: Why is it one HTML file?_

A: So that a double click is all it takes, it works offline, and you can read every line of what runs on your data.

_Q: Where are my tasks stored?_

A: In your browser. Nowhere else, unless you connect a backup or a service.

_Q: Is it any good?_

A: Yes.

## License

[MIT](LICENSE) © 2026 Jacopo Garau and Antonio Tangaro.

The logos of the services come from [Simple Icons](https://simpleicons.org) (CC0) and the Google and Microsoft brand
marks; they are trademarks of their owners and are shown only to name the service each button connects to. IBM Plex
is under the SIL Open Font License ([`fonts/OFL-IBM-Plex.txt`](fonts/OFL-IBM-Plex.txt)).
