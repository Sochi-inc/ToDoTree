# Contributing to ToDoTree

Thank you for wanting to help! Bug reports, ideas, fixes, new integrations and better docs are all welcome.
By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Before you start

- **Found a bug?** Open an issue with the *Bug report* form: what you did, what you expected, what happened, and
  your browser.
- **Have an idea, or want another app to sync with?** Open an issue with the *Feature request* or *New integration*
  form first, so we can agree on the shape before you write code.
- **Found a security problem?** Do not open an issue: see [SECURITY.md](SECURITY.md).

## How the project is built

ToDoTree is a single file, [`index.html`](index.html): its HTML, CSS and JavaScript, with no framework, no bundler
and no build step to run the app. Open it in a browser and it works. [DEVELOPMENT.md](DEVELOPMENT.md) explains the
data model, the structure of the file and the rules inside it.

```bash
git clone https://github.com/Sochi-inc/ToDoTree.git
cd ToDoTree
npm install          # only the test tools (Playwright, axe-core…)
npm start            # http://localhost:5173, needed for Google, Microsoft and Dropbox sign-in
```

## Making a change

1. Fork the repository and create a branch from `main` (`fix-agenda-dates`, `sync-ticktick`…).
2. Make the change in `index.html` (and in `tools/` or `site/` when needed).
3. Add or update the tests that cover it (see below), and the README or DEVELOPMENT notes if what users or
   developers see changes.
4. Run the tests: `npm test`.
5. Open a pull request to `main` and describe what changes for the user.

### The rules of the code

- **One file, no dependencies at runtime.** Everything the app needs is inside `index.html`. The only things it
  loads from the network are the ones the user asks for (a sign-in library, a font from the picker).
- **Nothing leaves the browser by itself.** Data goes to a service only after the user connects it, and only to that
  service.
- **No secrets in the page.** The app is published as is: a host may only register public IDs (an OAuth client ID,
  a Microsoft application ID, a Trello key, a Dropbox app key). A service that needs a secret uses a token that
  each user pastes. See [SELF-HOSTING.md](SELF-HOSTING.md).
- **Works offline and from a `file://` page** wherever the service allows it.
- **English** for code, comments, the interface and the docs. Comments say *why*, not *what*.
- **Accessible**: every control has a name, the keyboard reaches everything, and the axe test must stay green.

## Tests

The suites are Playwright scripts in `tests/`. Every external service is replaced by a fake, so they need no account
and no network.

```bash
npm test                         # every suite, side by side (TEST_JOBS=1 runs them one at a time)
node tests/all.js run features   # only some suites
BROWSER=webkit npm run test:browsers
npm run test:visual              # screenshots compared with tests/visual/*.png
```

- **Wait for what you check, never for a fixed time.** Use `waitForFunction`, `waitForSelector` or the `settle`
  helper instead of `waitForTimeout` before an assertion: a slower machine must not change the result.
- **Find nodes by their text, and click what you mean** (`.node:has(.txt:text-is("Assembly")) .chk`), not a
  position in pixels.
- A new integration comes with its own suite against a fake API, like `tests/todoist.js` or `tests/trello.js`:
  linking, changes on either side and on both, import, errors and a deleted container.

### Visual references

`tests/visual/*.png` must come from the CI container, not from your computer (fonts and anti-aliasing differ). When a
change of the look is intended: push, let the **Visual** job fail, download its `visual-differences` artifact and copy
the `*.actual.png` files over the references.

The README pictures in `assets/screenshots/` come from `node tools/screenshots.js`.

## Pull requests

- Keep each pull request about one thing.
- All four checks must pass: **Chrome (all suites)**, **webkit (main scenario, features, fuzz)**, **Visual
  (screenshots)** and **Commit attribution**.
- Commit messages: a short first line in the imperative or a plain description ("Agenda: show the late tasks
  first"), then the details if needed. Co-authors must be GitHub accounts (`…@users.noreply.github.com`);
  generated-by footers are not accepted.
- A maintainer reviews the change and merges it with a squash.

## License

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).
