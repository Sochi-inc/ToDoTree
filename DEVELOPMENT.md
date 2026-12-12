# ToDoTree — development notes

Personal app to build **process / to-do trees** visually: draggable cloud-shaped nodes, with the root at the top
growing downwards. A single file, `index.html`, that opens with a double click in any browser. Personal use, no
sharing or syncing.

## Constraints
- **A single `index.html` file** with HTML + CSS + JS: no build, no framework, no CDN.
- **Offline and local**: no network calls, with two exceptions: the optional Google Drive and Dropbox backups and
  *Send to other apps*, which only talk to those services after the user connects them. Data lives in `localStorage` (key `trees:v1`; the legacy key `alberi:v1`
  written by earlier versions is still read and migrated) and in IndexedDB (see *Storage and tabs*).
- **Automatic** saving (350 ms debounce) plus exports and backups so data is never lost.
- English UI. Node text is always written with `textContent` (never `innerHTML`) for safety.
- Touch compatible (pointer events, pinch-zoom) and light/dark theme.

## Data model
`data = { v, rev, trees:[{ id, root }], templates:[{ id, name, root }], current, focus, theme, numbers, all, style, view:{x,y,k,free?} }`
- All trees live on **one shared canvas** with a single pan/zoom `view`. `all` = show every tree side by side
  (`true`, default) or only the `current` one; `current` follows the node you last selected. Per-tree views of older
  versions are dropped by `normalize()`.
- `index()` indexes every tree (`byId`, `parentOf`, `treeIdOf`, `rootIds`; `isRoot(id)`); `render()` lays out
  `shownTrees()` only. `layout()` draws a classic top-down tree (`placeTrees`): children side by side under their
  parent, on levels that line up across the tree; trees go left to right (`GAP_TREE`), in centered rows of trees when
  one row would be too wide for the screen; a root's own `dx/dy` moves its whole tree. When the tree in one row would
  be too small to read (`FIT_READ`), parents with `WRAP_MIN`+ children wrap them into rows (`rowsOf`, at most `wrapCap`
  per row, chosen by trying `WRAP_CAPS` against `freeArea()`): every row but the last leaves a corridor
  (`CORRIDOR`) under the parent, and `drawLinks` runs the links of the later rows down it as a trunk (`trunkKids`).
  The rows are chosen again only when the visible nodes, the density or the window change (`wrapSig`), never after a
  move by hand. `densityFor()` sets `#world[data-density]` (`compact`, `dense`) from the number of nodes the free
  screen holds; the gaps shrink with it (`gapScale`). Roots are locked (`FROZEN`) in `relax()`: they never
  move, and the bubbles keep trees apart. Nodes can be dragged between trees because `reparent()` works on the global maps.
- After using a checkbox or the tree list in the top bar or one of its menus the element is blurred, so shortcuts keep working.

Node: `{ id, text, done, collapsed, children[], color?, dx?, dy?, prio? (1-3), due? ('YYYY-MM-DD'), start? ('YYYY-MM-DD'),
rep? ('d'|'w'|'m'), items? [{t, d}] (checklist, max 100), tags? [string] (max 12), note?, deps? [id] (max 20) }`
- Ids are unique across **all** trees: `normalize()` shares one `seen` set, imports seed it with the ids in use and
  `clean(x, seen, remap)` records the replaced ids so `fixDeps()` can point the dependencies at the new ones.
- In nodes with children the "done" state is **derived** from the leaves (`stats` in `index()`); a parent's checkbox
  sets every leaf below it.
- `dx/dy` are manual offsets **added along the branch**: moving a node also moves its subtree.
- The order of siblings (left → right) is the sequence of steps; the numbering 1, 1.1, 1.2… is computed.
- Any external data goes through `clean()` / `normalize()` (templates through `cleanTemplate()`).
- `rev` grows by one at every save; `focus` is the id of the focused node (or null); `templates` are not part of the
  undo history.

## Structure of `index.html` (commented sections in the script)
constants and state → data and persistence → history (undo/redo) → index and visibility → render (DOM, tree
`layout()`, dependency arrows, animation) → view (pan/zoom/fit) → selection and node toolbar → text editing → node
actions → focus → dependencies → copy/paste → node card → interaction (drag, pan, pinch) → keyboard → import/export
(OPML, FreeMind, Mermaid, ICS, image) → Google Drive → folder → templates → agenda and reminders → UI → startup.

Internal rules: every model change goes through `commit()` (snapshot for undo) or `mutate(fn)`, then `render()` and
`scheduleSave()`. `render()` reuses DOM elements by id and animates the nodes with `requestAnimationFrame`.
Every model change (including collapse/expand) must go through `commit()` to be undoable.

History: `snap()` keeps every tree as a JSON string and reuses the previous string of a tree that did not change
(`snapCache`), so 200 steps cost memory only for the trees that changed. Compare snapshots with `sameSnap()`.

## Storage and tabs
`save()` writes `localStorage` (`trees:v1`) and IndexedDB (database `trees-fs`, store `kv`, key `data`; the same
database keeps the folder handle). If `localStorage` is full the IndexedDB copy is enough; at startup and when another
tab saves, `readStored()` takes the copy with the higher `rev`. `navigator.storage.persist()` is requested on the first
click.

Tabs: each save also writes `trees:rev` = `rev:tabId` and posts on the `trees` BroadcastChannel (the `storage` event
covers `file://` pages). `baseRev`/`baseHash` are the revision and content hash this tab last saved or loaded. When
another tab saved: an idle tab with no content changes takes the new data (`adoptStored`); a tab with changes shows
`#conflict` instead of saving (load theirs, with Ctrl+Z back to ours, or keep ours). Changes that arrive while the tab is
busy are handled by a 1.5 s check once it is idle (`remotePending`).

## Selection, focus, dependencies
- `selected` is the main node, `multi` the extra nodes picked with Shift/Ctrl/Cmd+click; `selIds()` returns the
  selected branches without the nodes inside another selected branch. `select(id)` clears `multi`, `select(id, true)`
  keeps it.
- Focus: `shownRoots()` is the focused node or the roots of `shownTrees()`; `isTop(id)` (root or focused node) is
  what `layout()`, `relax()` ranks, links and dragging treat as a top node. `vkids()` never hides the children of the
  focused node. `render()` drops a focus whose node no longer exists.
- Dependencies: `index()` fills `blockers` (node → dependencies not done yet). `drawDeps()` draws the arrows (`depPaths`)
  after the layout and on every paint that moved something. `depRoute()` scores the routes `depCandidates()` offers:
  a curve from a side of one card to a side of the other, a shallow loop out of the same side of both (`DEP_LOOP`), and
  a route down each free horizontal band between rows (out of the card, along the band, into the other card, with round
  corners). It samples each curve about every 10 px and keeps the one that crosses the fewest other cards
  (`DEP_PAD` around them), then the shortest; the route chosen last gets a small bonus, so it does not flicker while
  nodes move. Every route leaves and meets a card at a right angle, so the head (`#m-dep`, sized in world units with
  `markerUnits=userSpaceOnUse`) points straight in, `DEP_GAP` px from the card; a dot (`#m-dot`) marks the start.
  Cost: the cards go in a grid of `DEP_CELL` px buckets (`depGrid`), a route stops being scored once it is worse than
  the best so far, and routes are worked out again only when a card moved or changed size (`depGen`, bumped by
  `paint()`). While cards glide or are dragged each arrow keeps its kind of route (`_quick`); the search runs again
  when they stop (end of `animateToTargets`, or the `render()` after a drop).
  The dashes are shifted (`stroke-dashoffset`) so a whole dash ends at the tip. The arrows of the selected node get
  `.hot`. Tree link styles target `#links>path` only, so they never reach the shapes inside the markers.
  `addDep()` refuses itself, its own branch and loops (`dependsOn`). Picking ("Wait for…") is a mode (`picking`):
  the next pointerdown on a node ends it.
- Accessibility: `#world` is `role=tree`; `updateNode()` sets `role=treeitem`, `aria-level`, `aria-posinset`,
  `aria-setsize`, `aria-expanded`, `aria-selected` and a label (cached in `el._aria`); `#sr` announces the selection.

## Copy, paste, templates
`copySel()` puts a Markdown list (`text/plain`) and the full nodes (`application/x-todotree+json`) on the clipboard
and in `clip`; `pasteFrom()` prefers the full nodes, then `clip`, then parses the text as a list (`parseMdNodes`).
Keyboard fallbacks run when the browser sends no clipboard event (`clipEventAt`). `cloneFresh(node, fresh)` gives new
ids and remaps the dependencies inside the copy; `fresh` (templates) also clears done states and drops dependencies
pointing outside. `insertCopies()` adds copies under a node or as new trees in one undo step.

## Export and import
`#exp` dialog: JSON (trees + templates), Markdown, OPML (`toOpml`/`parseOpml`, Workflowy attributes `_note`,
`_complete`, our own `start`/`due`/`priority`/`repeat`/`tags`/`color`, checklist as `type="checklist"` outlines),
FreeMind `.mm` (`toMm`/`parseMm`: attributes, `button_ok` icon = done, rich-content notes), Mermaid (`toMermaid`),
ICS (`toIcs`: all-day VEVENTs from start to due, RRULE for repeats, lines folded at 75 bytes) and images.
"The current tree" is `exportRoot()`: the focused branch if any. XML is parsed with `DOMParser` and only text and
attributes are read.

Images: `sceneSvg()` redraws the visible scene as plain SVG (rects, circles, paths, text) from the computed styles of
the real elements and the browser's own line breaks (`domLines`), so it matches every visual style without
`foreignObject`; colors go through `toRgb()` (a 1×1 canvas resolves `color-mix()` & co.). `scenePng()` draws that SVG
on a canvas at 2× (clamped to the browser's canvas limits).

## Agenda and reminders
`#agenda` (left panel) lists `agendaItems()` (open nodes with due or start dates) in groups; `index()` counts the late
and due-today tasks for the badge. `revealNode()` leaves the focus if needed, expands the collapsed ancestors (undoable)
and selects. Reminders use the Notification API (`trees:remind` in localStorage: on/off and the ids already notified
today); `checkReminders()` runs at startup, every minute and when the tab becomes visible.

## Installable app
`tools/serve.js` adds `<link rel="manifest">` and an icon to the page it serves, and serves `/manifest.webmanifest`,
`/icon.svg` and `/sw.js` (network first, cache fallback, never `/backup`). `index.html` registers the service worker
only when that link is present, so the file opened from disk is unchanged.

## Bubbles and ceiling
`layout()` computes the base positions (`baseT`, used for `dx/dy`) and then `relax()` pushes them apart like bubbles
(`BUBBLE` margin) into `tgt`; the repulsion is not stored in the model. While dragging, `bubbleLoop()` pushes the
other nodes away with a spring (the node under the pointer stays put so it can be a reattach target).
`CEIL` is the ceiling: no node can have y < `CEIL` (neither while dragging nor after the drop).

Repulsion priority (`rank`): fixed root > manually placed nodes (with `dx/dy`) > automatic nodes, which yield first;
so the dropped node stays where it is (and on the grid) and the others make room. If a vertical push would take a
node above the ceiling, `relax()` pushes sideways. `relax()` only compares nearby nodes (sorted by x); a rank
>= `FROZEN` means locked (dragged / drop target). If the first phase does not converge, a second phase ignores
the priorities (except locked nodes).

Grid: during and after a free drag the dragged node snaps to `GRID` (28 px, like the background); holding Alt makes
the move free.

## Node card
Double click/tap (or F2, or "Details" in the toolbar) opens `#card`: title, done, priority, start/due date
(+ "Today/Tomorrow/…"), repeat, color, checklist (Enter adds an item, pasting several lines creates several items),
tags, notes. Changes apply to the model immediately (`touchCard()`); when the card closes (`closeCard()`: Esc, Close,
Enter in the title, click elsewhere) they become ONE single undo step. The text of new nodes (Tab/Enter) stays in
inline editing (`startEdit`). `finishEdit()` also closes the card.

Repeat: a leaf node with `rep` marked "done" does not stay done; it moves its due date forward (`advanceRepeat`, in
`applyDone`) and resets its checklist. Search looks at title, tags and checklist items (`matches`). Markdown:
`@due ^start !priority #tag`, note in `> …` lines, checklist as nested items (`toMd`/`parseMd`).

## Look and feel
All colors, shadows, the focus ring and the corners are CSS custom properties (design tokens) at the top of the
`<style>` block (`:root` for light, `[data-theme=dark]` for dark). The corners come in four sizes, `--r-1` (controls),
`--r-2` (rows and cards inside panels), `--r-3` (floating groups, the node toolbar) and `--r-4` (panels and dialogs);
each style sets its own scale; node colors come from `PALETTE` / `ROOT_COLOR` in the script and are
mixed with the surface color through `color-mix()`, so both themes follow the same rules. Toolbar icons are an inline SVG
sprite (`<symbol id="i-…">`, used with `<use href="#i-…">`), so there are no external files. Service logos come from
Simple Icons (CC0) as `<symbol id="b-…">`, drawn in the service's colour (`--b` on the card, `SVC_LOOK` in the script).
The side rail (`#rail`, `.ri` items with an icon and a name) floats on the left: Trees (`#treeBtn`), Show
(`#showBtn`), Agenda (`#agendaBtn`), Look (`#lookBtn`), Font (`#fontBtn`, it opens the picker), then Files
(`#saveBtn`) and Sync (`#sendBtn`). The top bar (`#bar`) holds the tree's name (`#treeChip`, the same menu as Trees),
`#newTree`, search and the save state (`#savedChip`); undo, redo, tidy up and fit float at the bottom right
(`#tools`). `fitTarget` fits the tree in `freeArea()`: right of the rail, above the tools and the keys hint. The menus are `.pop` elements opened by `togglePop` (one at a
time, closed by Esc or a click elsewhere; `POPS` maps each button to its menu); `placePop` puts them beside the rail,
under the top bar (`.side`, sliding out), or under a button of the top bar: Trees (`#treePop`: the trees with their
progress, `renderTreeMenu`, then templates and delete), Show (`#showPop`, `renderShow`: one tree or all, with the
counts of what changes), Look (`#lookPop`, `renderLook`: the theme switch `#theme`, the styles, where pointing at one
previews it on the page through `previewStyle`, and the about links) and Files (`#savePop`: the save state `#saved`,
the backups, export and import). Sync and send (`#snd`) floats beside the rail too; each app's card starts with what
the branch becomes there: `SVC_MAP` holds, per app, the sentence, the levels (here → there), the way the app draws
it (`view`: list, board, Markdown, calendar, JSON) and what only ToDoTree keeps; `renderMaps` draws the branch that
would be sent (`sendTop`) on the left and as the app shows it on the right (`mapThere`), and turns the `.syncs` list
into what stays in step. The pane is a size container, so the picture stacks when it is narrow. Export (`#exp`) shows the file before it is
made: `EXP` lists the formats and what each can hold, `buildExport` makes the file for the chosen format and scope
(this tree or the focused branch, the selected branch, all trees) and `renderExport` previews it (text, the image,
or the calendar read back as events). Import reads the file into `pendingImport` and shows it (`openImport`, drawn
by `tplOutline` like the templates) before `doImport` adds it. Templates list on the left, the chosen one drawn on
the right. IBM Plex Sans and IBM Plex Mono (`--font-mono`) are embedded as WOFF2 in the page. The backups carry their
state as a dot (`barState`: ok, auth, err, busy; `bkNote` writes it in words in the menu and puts the logo of each
backup that is on next to *Save & share*); the dialogs show it in a pill (`setPill`), and the
button the user pressed shows a spinner while its dialog is busy (`btnBusy`). In *Sync and send* the list on the
left scrolls to each service's card and follows the scrolling; `renderSvcState` fills the pills and dots from
`svcState` (signed in or holding a token, synced branches, errors), and `renderBarSync` puts the logos of the synced
services and their count on the Sync button.

Styles are `html[data-style]` variants of the same tokens; `studio` is the default (`normalize()` and the `<html>`
attribute, so the first paint already has it). Studio is crisp and neutral: cool greys, hairline borders, small corners,
an indigo accent and quiet shadows; its nodes are one line (the branch colour as a dot, `.bdot`, which the other
styles hide; the check; the number; the title; the data in grey), the root is white with an accent ring and the tree
links are one neutral grey (`--link`).

The node toolbar (`#tb`, `role=toolbar`) is a row of icons (`.tbi`), each with an `aria-label` and a tooltip with its
shortcut (`data-tip`, shown by CSS above the row, or below it when `placeToolbar` puts the toolbar under the node:
`#tb.below`). Colour (`#sw`) and More (`#tbMore`: save as template, detach, delete) open under the row, one at a time
(`tbSub`); the flag cycles the priority and shows it; the calendar opens the invisible `#due` field with
`showPicker()` and shows the date (`#dueLbl`). Toasts sit above the keys hint and the canvas tools. Fonts: `--font-sys` is the system stack, `--font-ui` the font of the
app and `--font-node` that of the nodes (both follow `data.font`, see `fontVars`). The picker (`#fontd`) reads the
Fontsource catalogue (`FONT_API`, fetched once per session, Latin fonts without icon fonts) and shows each name in its
own font through a `FontFace` named `tdtp-<id>`, loaded when its row scrolls into view (`IntersectionObserver`).
Using a font downloads, for each weight the app uses (400 to 700), the closest one the font has, from jsDelivr
(`FONT_CDN`), keeps the files in the IndexedDB database `todotree-fonts` and adds them with `document.fonts`;
`fontStartup` loads them from there when the app opens (downloading them again only if they are missing), then the
nodes are measured again (`remeasure`). Only the font in use stays stored (`fontPrune`).

Phones (≤ 700 px): the rail turns into a row of three at the top right (Show, Agenda, Look) next to the tree and search; `#dock` and the More sheet (`#sheet`) have
buttons with `data-proxy="#id"` that press the button of the top bar they stand for, so there is one code path.
`barState` and `renderBarSync` also mark the sheet's tiles and the dock's Sync button, a MutationObserver copies
`disabled` (undo, redo), and `fitTarget` leaves room for the dock.

Accessibility: the nodes are `treeitem`s whose name starts with what is on screen (number, title, chips, the fold
button) and then says the rest in words; the check, fold and progress elements are `aria-hidden`. `tests/a11y.js`
checks every dialog with axe-core. The visual references in `tests/visual/` come from the CI container: after a
wanted change of the look, take the `.actual.png` files from the *Visual* job's artifact.

Glass panels use
`backdrop-filter`; entrance animations use the individual `translate`/`scale` properties so they never fight with the
inline `transform` that positions the nodes, and all animations are switched off by `prefers-reduced-motion`.
The stage background must stay a single layer (the script sets its `background-size/position` while panning); the soft
colored glows live on `<body>`. Keep every `id` and class used by the script and the tests when restyling.
Watch out for invisible characters when editing the stylesheet with scripts: a BOM before the first rule silently
disables the whole `:root` block (all variables).

## Performance notes
`updateNode()` only touches the DOM for what changed and caches the measured size (`el._sz`, invalidated through the
content signature `el._sig`); `layout()` re-measures only invalidated nodes, which avoids a forced reflow per node
(`render()` of 600 nodes: ~82 ms → ~7 ms at CPU x4). `paint()` writes only the transforms/links that changed
(`paintKey`), `animateToTargets()` only animates nodes that really move, and `bubbleLoop()` sleeps while the pointer is
still and the nodes have settled. Pan/pinch are applied once per frame (`applyViewSoon`); wheel zoom glides towards an
accumulated target (`zoomWheel`); *Fit* and search animate the view (`animateView`). The view follows the tree
(`follow()`, called by `render()`): it fits it again when the visible nodes, the density or the window change, up to
`FIT_MAX`, without saving by itself; panning, pinching or the wheel set `view.free` and stop it until *Fit* (`fitNow`).
While dragging, `bubbleLoop()` relaxes with a light budget (`relax(…, true)`). All animations respect
`prefers-reduced-motion`. Do not put `will-change: transform` on nodes: it rasterizes them at one scale and makes
them blurry when zooming.

## Google Drive backup
Section "GOOGLE DRIVE BACKUP" of the script. Sign-in uses Google Identity Services (token flow, `drive.file` scope,
script loaded on demand from accounts.google.com); the API is called with `fetch`. Config (client ID, folder/file ids,
last backup time, hash of the last backed-up data) is in `localStorage` key `trees:drive`; the access token is in
memory only. `save()` calls `driveScheduleBackup()`, which debounces (`DRIVE_DELAY`, overridable in tests with
`window.__DRIVE_DELAY_MS`) and uploads only if the hash of the trees changed (view changes do not count). Automatic
backups never open a Google window (browsers need a user gesture): when the token has expired the next `pointerdown`
renews it (`driveBackup('gesture')`). The backup is `{app, v, exported, current, theme, numbers, trees}` without views.
Restore goes through `normalize()` and `commit()`, so it can be undone. `npm start` (`tools/serve.js`) serves
`index.html` on http://localhost:5173 because Google sign-in does not work from `file://`.
`tests/drive.js` replaces Google with Playwright routes (a stub of the sign-in script and an in-memory Drive).

## Dropbox backup
Section "DROPBOX BACKUP", next to the Drive one and built the same way (`#dropbox` button, `#dbxd` dialog with `x-`
ids, `dbxScheduleBackup()` from `save()`, `applyBackup()` shared with Drive for restores). Sign-in is OAuth 2.0 with
PKCE in a popup, as for Microsoft: `www.dropbox.com/oauth2/authorize` with `token_access_type=offline`, the code
exchanged at `api.dropboxapi.com/oauth2/token` with the verifier and the app key (no secret); the popup comes back to
the page with `state=todotree-dbx-…`, which the script in `<head>` recognises so the app does not start there. The
refresh token does not expire, so automatic backups renew the access token without a window; a 401 renews once, a
failed renewal clears the tokens (`auth`). Files: `POST content.dropboxapi.com/2/files/upload` (`Dropbox-API-Arg`
`{path: '/todotree-backup.json', mode: 'overwrite'}`, octet-stream) and `files/download` (409 `path/not_found` = no
backup yet). Settings and tokens in `localStorage` key `trees:dropbox`; `HOST_DROPBOX_KEY` comes from
`<meta name="todotree-dropbox-app-key">` (`DROPBOX_APP_KEY`). `tests/dropbox.js`.

## Send to other apps
Section "SEND TO OTHER APPS" of the script. The *Send* dialog (`#snd`) sends `sendTop()` (the selected node, or the
current tree's root) to Google Calendar (`sendGCal`); Google Tasks syncs (see Two-way sync). Sign-in (`googleSignIn`) reuses `getToken()` with
its own token slot `gsend` (scopes `tasks` and `calendar.app.created`); `getToken(allowPopup, slot)` works for any
slot with `{cfg: {clientId, connected}, scope, token, exp, …}`, the Drive one being the default.
Sending again updates instead of copying: `localStorage` key `trees:send` keeps, per node, the id the other app gave
back plus a hash of what was sent (`h`), so unchanged items are skipped. Items that left the branch are deleted;
a 404/410 (deleted on the other side) means "create it again". `nodeDetails()` builds the text another app shows
(path, note, checklist; with `more` also priority, waits for, tags) and is shared with the `.ics` export.
`tests/send.js` replaces Google with Playwright routes (the sign-in stub and an in-memory Calendar).
Webhook (`hookSendBranch`, `hookAfterSave`): the URL and the *auto* flag are in `trees:send` (`hook`). `save()` calls
`hookAfterSave()`, which compares `doneMap()` (done state per node, plus the due date of repeating tasks, whose
completion moves the date and keeps them open) with the previous save and posts one event per change, or one
`tasks.bulk` above `HOOK_BULK`. `adoptStored()` resets the baseline (`hookBaseline`), so changes loaded from another
tab are not announced twice. `hookPost()` posts JSON; if the browser refuses it (no CORS) it posts the same JSON as a
form field `payload` with `mode: 'no-cors'` (no readable answer). Slack URLs go straight to the form. Caveat: a
service that allows the CORS preflight but not the response gets both posts. `tests/webhook.js` uses a real local
server for the no-CORS case, because responses faked by Playwright routes skip the browser's CORS check.
Things 3 (`thingsSend`, `thingsData`): one `things:///json?reveal=true&data=…` link per send, opened with
`location.href` (tests replace that with `window.__thingsOpen`). `thingsData()` makes a project (or a single to-do
for a leaf): children as to-dos, or as headings followed by their children when every child has children; a to-do's
descendants form its checklist (`A › B` titles below the first level, cut at `THINGS_CHECKLIST`). Fields: `notes`,
`deadline`, `tags` (comma-separated), `completed`. Above `THINGS_MAX` to-dos nothing is sent. Nothing is stored.


## Two-way sync
Section "TWO-WAY SYNC WITH OTHER APPS". A link (`trees:sync` → `links[]`: `svc`, `node`, `remote`, `base`, `title`,
`cursor`, `last`, `err`, `broken`) ties a branch to a container of another app. `syncLink()` is a three-way merge:
- `adapter.pull()` returns the other side as `rid -> { p, o, f }`; `f` uses the shared vocabulary of `syncLocal()`
  (`text, done, due, rep, note, prio, tags`). Both sides are turned into node id → `{ p, o, f }` (new remote items get
  a fresh node id).
- `link.base[nodeId]` keeps `rid` and two snapshots, `l` (here) and `r` (there), each with `p`/`o`. A side changed a
  field when it differs from its own snapshot; when both did, this app wins. Two snapshots (not one) let values that
  a side cannot represent settle: a parent's done state is derived here (`isDone`), stored in Todoist.
- Deletions: a mapped node missing on one side is deleted on the other; nodes added under it move up to its nearest
  remaining ancestor. Parents: the side that changed wins (local on a tie); loops from crossed moves fall back to the
  local parent. Order per group of siblings: the other app's order only if it alone changed it; items only on the
  other side are slotted after their predecessor.
- Local changes are applied synchronously as one undo step (`pushHist(snap())`, then `fixDeps`). Remote changes go to
  `adapter.push(ops)` (`title`, `moves`, `creates` parents first, `updates`, `done`, `deletes` topmost only, `orders`);
  the base is set optimistically and failed ids get their old base back, so they are retried next time.
- `adapter.maxDepth`: deeper nodes go under their ancestor at that depth there.
- A done state taken for a parent ticks everything under it here (`syncSet`); those ticks are sent too, for apps that
  do not tick the children themselves (Microsoft To Do, Trello, Notion, Google Tasks).
`syncAll()` runs the links one tab at a time (`navigator.locks`), reloading `trees:sync` first; `syncAfterSave()` (from
`save()`) schedules one `SYNC_AFTER_CHANGE` ms after a change that the last sync did not make (`syncHash`);
`syncStart()` adds the timer (`SYNC_EVERY`), visibility and online triggers. A sync is skipped while the user edits
(`syncIdle`), and the pull is simply redone next time.
Todoist adapter: API v1 `/sync` (form-encoded). First pull `sync_token=*` (open tasks only; the completed ones the
link knows are fetched from `/tasks/completed/by_completion_date`), then incremental: unchanged items are rebuilt from
`base.r`, changed ones come with `checked`/`is_deleted`. Push = commands in batches of 100 with temp ids (`item_add`,
`item_update`, `item_move`, `item_complete` children first, `item_uncomplete` parents first, `item_delete`,
`item_reorder` with `child_order` = position + 1, `project_update`). Priority 1–4 ↔ none/Low/Medium/High; labels ↔
tags; description ↔ note; `due.is_recurring` with "every day/week/month" ↔ repeat. `tests/todoist.js` fakes the
Sync API with versions per object.
Notion adapter: a page of nested `to_do` blocks; the user's internal integration secret and a page link are in
`trees:sync` (`svc.notion`). `notionBlock()` writes a node (text, a date mention, then in gray repeat, priority,
waits for, tags, and on the next lines the note and the checklist) and `notionFields()` reads it back (the checklist
lines are left out of the note). Pull reads the page (`last_edited_time`, which counts minutes, so it is trusted only
when older than two minutes) and walks the to-dos level by level only when it moved. Push walks the merged tree:
Notion cannot move blocks, so to-dos still in the right order are kept (and patched when changed) and the others are
deleted and made again with what is under them; `push` returns their new ids in `rids`. `Notion-Version` is
`NOTION_VERSION` (2026-03-11: `position` instead of `after`, `in_trash`); 429 waits as asked.
Google Tasks adapter: `maxDepth` 2 and `fields` text, done, due, note (the engine compares only an adapter's `fields`).
Its `token()` says whether Google sign-in is set up; `pull(link, token, manual)` gets the `gsend` token with a popup
only when the user clicked (`syncAll(true)`; *Sync now* also asks for it first, while still inside the click). Pull
reads the whole list (`showCompleted`, `showHidden`, paged) and ranks siblings by `position`. Push walks
`ops.groups` (the order of each group there, in tree order) and places each created or moved task with `parent` and
`previous`; failed calls are retried next time. `tests/gtasks.js` fakes sign-in and Google Tasks.
Microsoft To Do adapter (Microsoft Graph v1.0): `maxDepth` 2, tasks and their steps (`checklistItems`, rid
`taskId|stepId`). Sign-in is OAuth 2.0 authorization code with PKCE against `login.microsoftonline.com/common`, no
secret: `msSignIn()` opens `about:blank` inside the click, then sends it to `/authorize`; Microsoft comes back to
this page (`msRedirect()`, registered as an SPA redirect URI) and the opener reads the code from the window's address
(polling, same origin again). The inline script in `<head>` sets `__todotreeSignIn` in that window, so the app does
not start there. Tokens (`access`, `exp`, `refresh`, `clientFor`) are in `trees:sync` → `svc.mstodo`; `msToken()`
renews with the refresh token (24 hours for pages, rotated on each use) and otherwise throws an `auth` error.
`HOST_MS_ID` comes from `<meta name="todotree-microsoft-client-id">` (`MICROSOFT_CLIENT_ID`), else `#s-mcid`.
Pull reads the list with `$expand=checklistItems`, paged by `@odata.nextLink` (on a 400 it reads the steps task by
task). To Do has no settable order: `o` is the one in `base.r` (new items last) and `orders` are not sent. Values To
Do cannot tell apart are read back as the base had them: a step's fields other than title and tick, priority 2 or 3
for importance `high`. Due dates are local midnight as UTC (`msDue`/`msDate`); repeat ↔ `recurrence` (daily, weekly
on the due date's weekday, absoluteMonthly); categories ↔ tags; body (text) ↔ note. Push sends only the changed
fields; a move (task under a task, step to another task or out) makes the item again (`rids`) and deletes the old
one. 401 renews once, 429/503 wait for `Retry-After`. `tests/mstodo.js` fakes the sign-in (checks PKCE) and Graph.
Trello adapter (REST API 1): `maxDepth` 3 and `fields` text, done, due, note, tags. Board = linked node; lists (rid
`list:<id>`), cards (rid = card id), checklist items (rid `cardId|itemId`, all checklists of a card flattened in
order; new items go into the first checklist, made when missing). Key and token go in the `Authorization: OAuth
oauth_consumer_key=…, oauth_token=…` header, never in the URL; bodies are JSON. `HOST_TRELLO_KEY` comes from
`<meta name="todotree-trello-key">` (`TRELLO_API_KEY`), else `#s-rkey`; the token (`#s-rtok`) is pasted, and
`trelloGetToken()` opens `trello.com/1/authorize` (`response_type=token`, `scope=read,write`, `expiration=never`),
which shows it. Pull = 5 GETs (board, open lists, open cards, checklists, labels); cards in archived lists are left
out, so they count as deleted. Lists and items keep from `base.r` the fields they cannot hold. Card done ↔
`dueComplete`; due = local noon (`trDue`/`trDate`); tags ↔ label names (compared with `cleanTag`, missing labels made
with a colour, unnamed labels kept on the card). Push walks `ops.groups` parents first. Positions: `trPlace()` keeps
the longest run of siblings already in order and places the others between their neighbours (items get all new
positions). A card to another list is a `PUT idList`; a node that changes kind, or an item to another card, is made
again (`rids`) and the old one archived; the children of a node made again follow it. Deletes archive lists and
cards (`closed`) and delete items. 401 → `auth` error (key or token), 429 waits. `push` gets the pull result (`R`)
for the cards' current labels and checklists. `tests/trello.js` fakes the API (checks the header, JSON, positions).
Asana adapter (REST API 1.0, `{ data }` bodies, `Bearer` personal access token in `svc.asana`): `maxDepth` Infinity,
`fields` text, done, due (`due_on`), note (`notes`), prio, tags. Pull: the project (with its custom field settings),
its tasks (`asAll()` follows `next_page.offset`), then subtasks level by level for tasks with `num_subtasks`, five
requests at a time; a subtask that is also in the project counts as a subtask. Priority ↔ an enum custom field named
"Priority" (`asPrio()`: options starting with High/Medium/Low), top-level tasks only; without it, and for subtasks,
prio and repeat are read back from `base.r`. Tags ↔ workspace tags by `cleanTag` name (listed once per push, missing
ones made), `addTag`/`removeTag` for the difference. Push walks `ops.groups`: new tasks are made at the end
(`POST /tasks` with `projects`, or `/tasks/{id}/subtasks`); tasks out of place (`trPlace()` keys) go after their
predecessor with `addProject` (top level) or `setParent` (subtasks) and `insert_after`/`insert_before`; a move out of
a parent is `setParent null` + `addProject`, into one `setParent` + `removeProject`. Deletes are `DELETE /tasks`
(Asana's trash). Sections are not mirrored. 401 → `auth`, 429 waits for `Retry-After`. `tests/asana.js`.
Linear adapter (GraphQL, `Authorization: <personal API key>` without "Bearer", `svc.linear`): `maxDepth` Infinity,
`fields` text, done, due (`dueDate`), note (`description`), prio, tags (labels). Pull is one query per 100 issues:
the project and its issues with `includeArchived: true` (Linear archives old completed issues; those stay), leaving
out the `trashed` ones; an issue whose parent is outside the project is top level. Done = state type completed or
canceled; pushing done sets the first completed state of the issue's team, reopening its first unstarted (else
backlog, started) state; teams, states and labels are read once per push, only when needed. Priority: Linear 1–2 →
3, 3 → 2, 4 → 1; back 3 → 2 (High), 2 → 3, 1 → 4. Labels: workspace or team labels by `cleanTag` name, missing ones
made in the issue's team. Order: `sortOrder` (top level) and `subIssueSortOrder` (under a parent) from `trPlace()`,
which allows negative positions; new issues get theirs when made. Moves set `parentId` (null at the top) and
`projectId`. Mutations are batched (aliases `m0…`, 20 per request; a personal key allows 1,500 requests an hour),
flushed before a group whose parent is still waiting; a mutation that fails marks its node failed, the others go
through. Deletes are `issueDelete` (trash). `AUTHENTICATION_ERROR`/401 → `auth`, `RATELIMITED`/429 wait.
`tests/linear.js` fakes the API by recognising the app's queries.
GitHub adapter (REST, `Authorization: Bearer <personal access token>`, `svc.github` with the token and the
repository chosen last): the link's `remote` is `owner/repo#number`, the issue made for the branch (or imported);
`maxDepth` 7 under it (GitHub allows eight levels of issues), `fields` text, done (closed, any reason), note (body),
tags (labels). Pull: the issue, then `GET …/sub_issues` level by level for issues whose `sub_issues_summary.total`
is not 0, four at a time; rids are the issues' numeric ids (`sub_issue_id`), `R.github.info` keeps each one's API
path (sub-issues may be in another repository of the owner) and labels that are no tag. GETs use `cache: 'no-cache'`:
the browser revalidates with the ETag, and GitHub does not count a 304 against the rate limit. GitHub sorts labels,
so tags equal to `base.r` as a set (in any case) are read back as `base.r`. Push goes one request at a time: new
issues `POST …/issues` in the parent's repository, then `POST …/sub_issues` on the parent (if that fails, the new
issue is closed as not planned and made again next time); labels by `cleanTag` name, listed once per repository,
missing ones made; moves `POST …/sub_issues` with `replace_parent`; order with `PATCH …/sub_issues/priority`
(`after_id` the previous sibling, or `before_id` the first one that stays) for the `trPlace()` keys. Deletes:
`DELETE …/sub_issue` on the parent, then the issue and the open ones under it (except those still in the tree) are
closed as `not_planned`. 401 and 403 without a rate limit → `auth`; 403/429 with `Retry-After` or no requests left
wait up to a minute, three times. `tests/github.js` fakes the REST API with GitHub's rules.
Jira adapter (Cloud REST API 2, so descriptions are plain text, through the gateway
`https://api.atlassian.com/ex/jira/<cloudId>`: `*.atlassian.net` sends no CORS headers, the gateway answers any
origin; Basic auth with the account's email and a scoped API token; `svc.jira` keeps site, cloud, email, token and
the project chosen last). The link's `remote` is the epic's id; `maxDepth` 2 (issues of the epic, then sub-tasks),
`fields` text, done, due, note, prio, tags. Pull: the epic, `POST /search/jql` with `parent = <epic> ORDER BY Rank`
(pages by `nextPageToken`), then the sub-tasks with `parent in (…)`, ordered as in the parent's `subtasks`. Without
a Rank field (a 400) the link gets `noRank` and orders by creation. Orders Jira cannot change (sub-tasks, and issues
without Rank) are read back from `base.r.o`, new and moved ones last. Done = status category `done`; done and
reopened pick a transition to the `done` (or `new`, else `indeterminate`) category. Priority: Highest/High → 3,
Low/Lowest → 1, Medium → 0, or `base.r.prio` when that is 0 or 2; back 3 → High, 2 → Medium, 1 → Low, new issues
without priority get the project default. Labels are tags; label sets equal to `base.r` are read back as it. Push:
new issues `POST /issue` (Task, or the first standard type, with the epic as parent; the first sub-task type under
an issue); a write refused for fields not on the screen goes again without them; moves on the same level change
`parent`, a change of level makes the issue again (types cannot change to or from sub-task) and deletes the old one;
order with `PUT /rest/agile/1.0/issue/rank` for the `trPlace()` keys; deletes `DELETE /issue?deleteSubtasks=true`,
a 403 → `auth` with the missing permission. 401 → `auth`, 429/503 wait for `Retry-After`. `tests/jira.js`.
Obsidian / Logseq adapter (`vault`, no network): the link's `remote` is `obsidian:<id>` or `logseq:<id>`, the key of
a `FileSystemFileHandle` in IndexedDB (`vaultHandles` caches them; `syncUnlink` forgets it), from
`showSaveFilePicker` (link) or `showOpenFilePicker` (import). `token()` is constant; access is checked with
`queryPermission`, asked with `requestPermission` only in a click (manual syncs, "Sync now"), otherwise `auth`.
`vaultParse()` splits the file into the lines before its first list (`head`), the list's blocks (bullets by indent
width, tabs = 4; other indented lines are the block's note, `\-` escapes a note line that looks like an item) and
what follows (`tail`, from the first unindented non-item line). `obsParse()`/`lsParse()` read each block; what they
do not understand is kept in `info` (Tasks fields such as ✅, Logseq properties, `SCHEDULED:`, drawers, the marker,
the original priority mark and `#[[tag]]` spelling) and written back by `obsLines()`/`lsLines()`. rids are the block
IDs (`^tdt-xxxxxx`, Logseq `id::` uuids); a pull that finds blocks without one (or a duplicate) writes the file with
new ones first. `R.title` is null: the file name is not synced. Push renders the whole list again from `ops.groups`
(fields: the create's, or the pulled ones with the updates), after checking the file still holds the text the pull
read (otherwise `later`: the next sync merges). `tests/vault.js` stubs the pickers and handles.

## Self-hosting
See SELF-HOSTING.md for the user side. `<meta name="todotree-google-client-id">` in `index.html` is empty in the
repository; `tools/site.js` fills it from `GOOGLE_CLIENT_ID` (`todotree-microsoft-client-id` from `MICROSOFT_CLIENT_ID`,
`todotree-trello-key` from `TRELLO_API_KEY`, `todotree-dropbox-app-key` from `DROPBOX_APP_KEY`) and adds the manifest, service worker and icon (all with
relative paths, so a sub-path such as GitHub Pages' `/<repo>/` works). `tools/serve.js` (`npm start`) and
`tools/build.js` (`npm run build` → `_site/`) both use it; `.github/workflows/pages.yml` runs the build and publishes
it when the repository variable `DEPLOY_PAGES` is `true`: on `workflow_run` of *Test* (a push to `main` that passed;
it checks out `workflow_run.head_sha`, so it publishes the commit that was tested) or by hand, then its *live* job
builds the same site again and runs `tests/live.js` with `LIVE_URL` (the Pages URL) and `EXPECT` (that build), which
waits until the host serves exactly that `index.html` before checking the copy in Chrome. In the page, `HOST_GOOGLE_ID` is that client ID: when set,
the Drive and Send dialogs hide their client ID field (`#d-own`, `#s-own`) and use it. Switching client ID resets
what the old one could see (Drive folder and file ids, the Calendar mapping, see `setGoogleClient`). The rule for new
integrations: no client secrets in the page; services that need one use a personal token pasted by the user (as
Notion and Todoist do), services with a public-client sign-in (PKCE) or a public key use an ID the host registers
(Microsoft, Trello, Dropbox).
The static pages in `site/` (`about.html`, `privacy.html`, `terms.html` and their `pages.css`) are added to the site by
`files()` as they are; the Look panel links them (`#popfoot`, hidden on `file://` where they are not next to the page).
`tests/site.js` builds the site, serves it under `/ToDoTree/` and checks the service worker, the manifest sign-in and that every link of the three pages works.

## Interactions
Double click/tap: card · Tab: child · Enter: sibling · Space: done · Delete/Backspace: delete (a root takes its tree) ·
D: detach (the branch becomes a free node, i.e. a tree of its own) · arrows: navigate ·
Ctrl+Z / Ctrl+Y: undo/redo · Ctrl+F: search · Shift/Ctrl+click: select more · Ctrl+C/X/V: copy/cut/paste ·
Ctrl+D: duplicate · F / Shift+F: focus / show everything · Esc: clear the selection, then close the agenda, then leave
the focus · drag under a node and push its bottom edge = attach (roots too) · drag onto a node = reattach (non-roots) ·
drag into empty space = free position (and reorder if you pass a sibling) · "Tidy up" resets manual moves.

Free nodes are not a separate concept: a free node is the root of a tree of its own. `detachNodes()` moves branches
into new trees at the end of `data.trees` (so the other trees do not shift) and sets the new root's `dx/dy` so it stays
where it was. Attaching is `reparent()`, which also accepts a root (its tree is removed) and then `dropBranchDeps()`
removes wait links that now point inside the same branch (the rule `addDep()` enforces). While dragging, the target
"pushed from below" is found from the unsnapped position (`PUSH_IN`); a node within `PUSH_NEAR` is `drag.near` and is
frozen in `bubbleLoop()` so it does not run away from the node that is pushing it. `delNodes()` deletes nodes and,
for roots, their trees (one undo step; an empty canvas gets a new tree). A toast's "Undo" disappears as soon as the
history changes (`staleUndoToast()`), so it never undoes a later step.

## Tests
`npm install` then `npm test` (Playwright + an installed Chrome; or `CHROME_PATH=<exe>`).
`tests/all.js` runs the suites in parallel, one process and browser each (up to the CPU cores, `TEST_JOBS` to change it),
and prints each suite's output when it ends.
`tests/browser.js` picks the browser (`BROWSER=chromium|firefox|webkit`; Chromium uses Chrome when installed).
`tests/run.js` loads `index.html` from file:// and tries editing, drag, reattach, undo, collapse, search, zoom, saving,
offline reload, new tree, Markdown import and the node card, and checks that there are no console errors. The tests
expose the state through `window.__trees` (debug only).
In the tests, clicks must be scaled by the current zoom (`view.k`).
`tests/fuzz.js` (also part of `npm test`; `FUZZ_SEEDS=1,2 FUZZ_STEPS=60 npm run test:fuzz`) performs random actions
with the real mouse and keyboard and, after each one, checks: no overlaps, no node above the ceiling, valid model,
DOM = visible nodes, undo/redo restoring the state. On failure it prints the seed and the actions to reproduce it.
The seeds run in parallel, and after every action the fuzz waits for the animations to end (`settle()` in
`tests/browser.js`) instead of fixed pauses, so the same actions take seconds.
`tests/features.js` covers the newer features (selection, dependencies, focus, clipboard, templates, agenda,
reminders with a fake Notification, every export/import, IndexedDB with a full localStorage, two tabs, the offline app).
`tests/drive.js` tests the Drive backup against fakes; `tests/bench.js` (`npm run bench`) measures frame times.
The fuzz test also focuses, duplicates, deletes several nodes at once and links nodes; its invariants include a valid
focus and dependencies that point at existing nodes.
CI: `.github/workflows/test.yml` runs `npm test` in Chrome and `npm run test:browsers` in WebKit on every push to
`main` and on pull requests. Firefox was taken out of CI (its job failed on most runs on GitHub's runners);
`BROWSER=firefox` still works locally.
The WebKit job runs inside Playwright's Docker image, which already has the browsers: when Playwright is
updated in `package-lock.json`, update the image tag in the workflow too (a step fails with a clear message otherwise).

## Ideas not done yet
Kanban and timeline (Gantt) views of the same tree · weights or estimates with a weighted progress · WebDAV / Nextcloud
sync · Markdown notes · dragging several selected nodes at once · File System Access API to edit a `.json` file in place.
