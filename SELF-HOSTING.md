# Host your own ToDoTree

ToDoTree is a template: one static page, no server, no accounts. Anyone can publish their own copy, and the features
that talk to other services follow two rules:

1. **No server and no secrets.** The page only uses sign-in methods that need a *public* identifier (an OAuth client
   ID), or a personal token that each user pastes into their own browser. Nothing secret is ever stored in the
   repository or in the page.
2. **Whoever hosts a copy registers it once** with each provider (for example a Google OAuth client ID) and writes
   that identifier into their copy. Their users then just press **Sign in with Google**. A copy without an
   identifier still works: each user can enter their own in the dialogs.

Without any of this, the app works fully offline: open `index.html` with a double click. Only the Google features
(Drive backup, Google Tasks, Google Calendar), Microsoft To Do and the Dropbox backup need the page to be served over `http://localhost`
or `https`.

## 1. Choose where it runs

| Where | How | Google, Microsoft, Trello and Dropbox settings |
|---|---|---|
| Your computer only | `npm start` → <http://localhost:5173> | `GOOGLE_CLIENT_ID=… MICROSOFT_CLIENT_ID=… TRELLO_API_KEY=… DROPBOX_APP_KEY=… npm start` |
| GitHub Pages (a fork) | the *Publish to GitHub Pages* workflow, see below | repository variables `GOOGLE_CLIENT_ID`, `MICROSOFT_CLIENT_ID`, `TRELLO_API_KEY`, `DROPBOX_APP_KEY` |
| Any static host | `GOOGLE_CLIENT_ID=… MICROSOFT_CLIENT_ID=… TRELLO_API_KEY=… DROPBOX_APP_KEY=… npm run build`, then upload the `_site` folder | written in at build time |

All four are optional and public (none is a secret): without one, each user enters their own in the dialogs.

`npm run build` writes `index.html` plus the files that make it installable (`manifest.webmanifest`, `sw.js`,
`icon.svg`). Every path is relative, so the site works at the root of a domain or under a sub-path.

### GitHub Pages

1. Fork the repository.
2. *Settings → Pages → Build and deployment → Source*: **GitHub Actions**.
3. *Settings → Secrets and variables → Actions → Variables*: add `DEPLOY_PAGES` = `true` and, once you have it (step 2
   below), `GOOGLE_CLIENT_ID` = your client ID, `MICROSOFT_CLIENT_ID` (step 3), `TRELLO_API_KEY` (step 4) and `DROPBOX_APP_KEY` (step 5).
4. Push to `main` (or run the workflow by hand from the *Actions* tab). The app is published at
   `https://<owner>.github.io/<repository>/`.

The *Publish to GitHub Pages* workflow waits for the *Test* workflow: it publishes a commit of `main` only once every
test suite has passed on it (all of them on Chrome, the main ones on WebKit). Then it opens the published
copy in a real browser (`tests/live.js`): the page is the one just built, with your settings, the files of the web
app are there, the app starts, the service worker takes over and the app still opens offline. You can run the same
check against any copy: `LIVE_URL=https://<owner>.github.io/<repository>/ npm run test:live`.

The workflow does nothing in repositories without `DEPLOY_PAGES`, so forks never publish by accident. On a public
repository GitHub Actions minutes and Pages are free.

## 2. Google sign-in (Drive backup, Google Tasks, Google Calendar)

Do this once, with the Google account that will own the app:

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and create a project.
2. *APIs & Services → Library*: enable the APIs of the features you want: **Google Drive API** (backup),
   **Google Tasks API** and **Google Calendar API** (Send).
3. *Google Auth Platform* (called *OAuth consent screen* in older consoles):
   - **Branding**: app name, support email, and later the links to your home page and privacy policy.
   - **Audience**: *External*. While the app is in *Testing*, add the Google accounts that may use it under
     **Test users** (up to 100).
   - **Data access**: add the scopes the app asks for:

     | Scope | Used by | What it allows |
     |---|---|---|
     | `https://www.googleapis.com/auth/drive.file` | Drive backup | only the files the app created itself |
     | `https://www.googleapis.com/auth/tasks` | Send → Google Tasks | the user's task lists |
     | `https://www.googleapis.com/auth/calendar.app.created` | Send → Google Calendar | only the calendars the app created itself |

4. *Clients → Create client → Web application*. Under **Authorized JavaScript origins** add where your copy runs,
   origin only, without a path: for example `https://<owner>.github.io` and `http://localhost:5173`. No redirect URI
   is needed.
5. Copy the client ID (it ends with `.apps.googleusercontent.com`) into your copy: the `GOOGLE_CLIENT_ID` repository
   variable, or the `GOOGLE_CLIENT_ID` environment variable for `npm start` / `npm run build`.

The client ID is public by design: it identifies your app to Google, it does not give access to anything.
The page asks for each permission only when a feature needs it (the Drive backup does not ask for Tasks or Calendar).

### Opening it to everyone

In *Testing* only the test users can sign in. Switching the app to *In production* lets anyone sign in, but until
Google has **verified** it, users see a "Google hasn't verified this app" warning, and Google limits how many people
can use the scopes it considers sensitive. The console shows, under *Data access*, which of your scopes are sensitive.

Verification is free and can take from a few days to a few weeks. What Google asks for, and what the site already
has:

| Google asks for | Where it is |
|---|---|
| A home page that describes the app and links the privacy policy | `about.html` (for example `https://<owner>.github.io/ToDoTree/about.html`) |
| A privacy policy, with the *Limited Use* statement for Google user data | `privacy.html` |
| Terms of service (optional) | `terms.html` |
| Why each scope is needed | the table on `about.html`, and the scope table above |

The three pages are in `site/` and are published with the app; edit them if your copy differs (another contact,
other services). Then:

1. **Verify the domain** in [Google Search Console](https://search.google.com/search-console). Google wants the
   domain of the home page verified by you. On GitHub Pages the domain is `<owner>.github.io`, whose root is served
   by a separate repository named `<owner>.github.io`: create it, add the verification file Search Console gives you
   (`google….html`) and enable Pages on it; or give your copy a custom domain and verify that instead (a DNS record).
2. In *Google Auth Platform → Branding*: the home page (`…/about.html`), the privacy policy (`…/privacy.html`), the
   terms (`…/terms.html`) and under **Authorized domains** the verified domain.
3. In *Audience* press **Publish app**, then in *Verification Center* start the verification. For the sensitive
   scopes Google asks for a short video showing the sign-in (with the consent screen in English and the client ID
   visible in the address bar) and each feature using its scope: Drive backup and restore, a branch synced with
   Google Tasks, a branch sent to Google Calendar.

### Without a host client ID

If a copy has no `GOOGLE_CLIENT_ID`, the Drive and Send dialogs show a field where each user pastes their own client
ID, created with the same steps above (origin: where they open the page).

## 3. Microsoft sign-in (Microsoft To Do)

Do this once, with the Microsoft account (personal, work or school) that will own the app:

1. Open the [Microsoft Entra admin center](https://entra.microsoft.com/) (or the Azure portal), *App registrations →
   New registration*.
2. **Supported account types**: *Accounts in any organizational directory and personal Microsoft accounts* (the app
   signs in through `login.microsoftonline.com/common`).
3. **Redirect URI**: platform **Single-page application (SPA)**, the exact address of your copy, with its path: for
   example `https://<owner>.github.io/ToDoTree/` and `http://localhost:5173/`. Add one per address (Authentication →
   *Add URI*). The Send dialog shows the address to use when it has no host app ID.
4. *API permissions*: Microsoft Graph, delegated, **Tasks.ReadWrite** (`offline_access` and `User.Read` are fine to
   keep). No admin consent is needed for personal accounts.
5. Do **not** create a client secret: the page signs in with PKCE, which needs none.
6. Copy the **Application (client) ID** (36 characters, like `12345678-abcd-…`) into your copy: the
   `MICROSOFT_CLIENT_ID` repository variable, or the `MICROSOFT_CLIENT_ID` environment variable for `npm start` /
   `npm run build`.

Users then press **Sync this branch with Microsoft To Do**: a small Microsoft window asks them to sign in and allow
access to their tasks. Microsoft gives a page like this one a refresh token valid for 24 hours, so syncs in the
background keep working for a day; after that **Sync now** opens the window again. Without `MICROSOFT_CLIENT_ID`, the
dialog asks each user for the ID of an app they registered themselves with the same steps.

## 4. Trello API key (Trello)

Trello identifies the app by an API key, which is public; each user then gives the app a token for their own account.
Do this once:

1. Open [trello.com/power-ups/admin](https://trello.com/power-ups/admin) and create a Power-Up (*New*): any name, a
   Workspace of yours, and your contact details as Trello asks. It does not need to be published or installed.
2. In the Power-Up, *API key → Generate a new API key*, and copy the **API key** (32 letters and digits). Do not use
   the *Secret* shown next to it: the page never needs it.
3. Put the key into your copy: the `TRELLO_API_KEY` repository variable, or the `TRELLO_API_KEY` environment variable
   for `npm start` / `npm run build`.

Users then press **Get a token…** in the Send dialog: Trello asks them to allow access to their boards (read and
write, no expiry) and shows a token, which they paste in the dialog. The token stays in their browser; they can revoke
it in Trello under *Settings → Applications*. Without `TRELLO_API_KEY`, the dialog asks each user for the key of a
Power-Up of their own, made with the same steps. Trello accepts calls from any web page, so this also works from a
`file://` page.

## 5. Dropbox app key (Dropbox backup)

Do this once, with the Dropbox account that will own the app:

1. Open the [Dropbox App Console](https://www.dropbox.com/developers/apps) → *Create app*: **Scoped access**,
   **App folder** (the app then only sees its own folder, *Apps/<app name>*), and a name.
2. *Permissions*: tick **files.content.write** and **files.content.read**, then *Submit*.
3. *Settings → OAuth 2 → Redirect URIs*: add the exact address of your copy, with its path, for example
   `https://<owner>.github.io/ToDoTree/` and `http://localhost:5173/`. The Dropbox dialog shows the address to use when
   it has no host app key. Leave *Allow public clients (Implicit Grant & PKCE)* on: the page signs in with PKCE.
4. Copy the **App key** (not the *App secret*, which the page never needs) into your copy: the `DROPBOX_APP_KEY`
   repository variable, or the `DROPBOX_APP_KEY` environment variable for `npm start` / `npm run build`.

A new app is in *development* status, which Dropbox limits to a small number of users; *Apply for production* on the
same page lifts that limit. Users then press **Dropbox → Sign in with Dropbox**. Dropbox gives the page a refresh token that does not
expire, so automatic backups keep working until the user presses **Disconnect** (or removes the app from their
Dropbox settings). Without `DROPBOX_APP_KEY`, the dialog asks each user for the key of an app of their own, made with
the same steps.

## Integrations with other services

The same rules decide how each service connects. Google, webhooks, Notion, Todoist, Microsoft To Do, Trello, Asana,
Linear, GitHub, Jira, Dropbox, Obsidian, Logseq and Things are available now:

| Service | How users connect | What the host does |
|---|---|---|
| Google Drive, Calendar; Google Tasks (two-way sync) | Sign in with Google | registers an OAuth client ID (above) |
| Webhooks (Zapier, Make, n8n, Slack) | paste a webhook URL | nothing |
| Things 3 (send) | the Things app on the same Mac, iPhone or iPad | nothing |
| Notion (two-way sync) | paste the secret of an internal integration, and the link of a page shared with it | nothing |
| Todoist (two-way sync) | paste the personal API token | nothing |
| Microsoft To Do (two-way sync) | Sign in with Microsoft | registers a public app ID (above) |
| Trello (two-way sync) | get a token on Trello's page and paste it | registers a public API key (above) |
| Asana (two-way sync) | paste a personal access token | nothing |
| Linear (two-way sync) | paste a personal API key | nothing |
| GitHub issues (two-way sync) | paste a personal access token | nothing |
| Jira Cloud (two-way sync) | enter the site ID, email and an API token with scopes | nothing |
| Dropbox (backup) | Sign in with Dropbox | registers a public app key (above) |
| Obsidian, Logseq (two-way sync with a Markdown file) | pick the file (Chromium browsers) | nothing |

Services whose sign-in needs a client *secret* use personal tokens instead, because a page without a server cannot
keep a secret. Tokens and webhook URLs stay in the user's browser (`localStorage`) and go only to that service.
