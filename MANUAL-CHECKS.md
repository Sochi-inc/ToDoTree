# Manual checks with the real services

The test suites cover every integration against fake services. These checks, done by hand on the published copy
(https://sochi-inc.github.io/ToDoTree/), confirm the parts the suites cannot: the real sign-in windows, the hosts'
app registrations and the services' current behaviour. They take about 15 minutes; use a test tree, not real work.

Before starting: open the app in a private window (so it starts empty), or make a new tree with **New**.

## Backups

| # | Do | Expect |
|---|---|---|
| 1 | Backup → **Google Drive → Sign in with Google**, allow | The pill turns *Connected*; a `ToDoTree` folder appears in your Drive |
| 2 | Tick **Back up automatically**, rename a node, wait 10 s | The Drive button gets a green dot; `todotree-backup.json` in Drive has the new name |
| 3 | Rename the node again, then **Restore from Drive…** | The tree goes back to the backed-up name; `Ctrl+Z` undoes the restore |
| 4 | Backup → **Dropbox → Sign in with Dropbox**, allow, **Back up now** | `Apps/<app name>/todotree-backup.json` in Dropbox; green dot on the button |
| 5 | Tick **Back up automatically**, reload the page, change a node, wait 10 s | Dropbox backs up again without signing in |
| 6 | Backup → **Folder → Choose folder…** (Chrome or Edge) | `todotree-backup.json` appears in the folder after the next change |

## Two-way sync

| # | Do | Expect |
|---|---|---|
| 7 | Select a branch with 2–3 children → **Sync → Google Tasks → Sync this branch with Google Tasks** | A list named after the branch in Google Tasks, with the children as tasks |
| 8 | Tick a task in Google Tasks, then **Sync now** | The node is done in ToDoTree |
| 9 | Add a child in ToDoTree, wait a few seconds (automatic sync) | The task appears in Google Tasks |
| 10 | **Sync → Microsoft To Do → Sync this branch**, sign in with Microsoft | A To Do list with the tasks; repeat checks 8–9 there |
| 11 | Todoist (or any service with a token): paste the token, **Sync this branch** | A project with the tasks; repeat checks 8–9 |
| 12 | **Stop syncing** on a synced branch | The row disappears; both copies stay as they are |

## Send

| # | Do | Expect |
|---|---|---|
| 13 | Give a task a due date → **Sync → Google Calendar → Send to Google Calendar** | An all-day event in a `ToDoTree` calendar |
| 14 | Mark that task done, send again | The event is removed |
| 15 | On a Mac or iPhone with Things: **Send to Things** | Things opens with a new project |

## Afterwards

- Google: https://myaccount.google.com/permissions → ToDoTree → remove access (also checks that the app is listed
  with the right name and logo).
- Microsoft: https://account.live.com/consent/Manage. Dropbox: https://www.dropbox.com/account/connected_apps.
- Delete the test list, project, calendar and backup files the checks created.

If a step fails, note the number, what the dialog's status line says, and any error in the browser console
(F12 → Console), and open an issue.
