# Security policy

ToDoTree runs entirely in your browser. There is no ToDoTree server: your trees are stored in the browser
(`localStorage` and IndexedDB), and they only leave it when you turn on a backup, sync a branch or send it to
another app. Tokens and keys you paste stay in the same browser and are sent only to the service they belong to.
That keeps the attack surface small, and it is also why a bug here matters: it runs next to your data and your
tokens.

## Supported versions

Only the latest version on `main` (and the copy published at <https://sochi-inc.github.io/ToDoTree/>) gets fixes.
If you host your own copy, update it from `main` to receive them.

| Version | Supported |
| --- | --- |
| latest `main` | ✅ |
| older copies | ❌ |

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

Report it privately through GitHub: open the repository's
[Security tab → Report a vulnerability](https://github.com/Sochi-inc/ToDoTree/security/advisories/new). Only the
maintainers can see the report. Please include:

- what an attacker can do, and what they need first (a link the victim opens, a crafted file to import, a
  malicious service answer…);
- the steps to reproduce it, with the browser and version;
- a proof of concept if you have one, using test data and test accounts only.

What to expect:

- an acknowledgement within **7 days**;
- an assessment, and a fix or a plan, within **30 days** for confirmed issues;
- credit in the advisory and the release notes, if you would like it.

## In scope

- Cross-site scripting or HTML injection through node titles, notes, tags, imported files (JSON, Markdown, OPML,
  FreeMind) or answers from the synced services.
- Leaks of tokens, keys or tree data to anyone other than the service the user chose.
- Ways a page or a file could make the app send data somewhere without the user asking.
- Problems in the build and hosting tools (`tools/`) or the GitHub workflows that could tamper with a published copy.

## Out of scope

- Problems in the third-party services themselves (Google, Microsoft, Dropbox, Todoist, Trello…): report them to
  those services.
- Attacks that need full control of the user's browser or computer, or a malicious browser extension.
- Self-hosted copies changed by their host.
- Missing security headers on GitHub Pages, which the project cannot set.

## Safe harbor

We will not take action against research done in good faith that follows this policy: test only on your own
accounts and data, do not access or change other people's data, and give us a reasonable time to fix the problem
before you disclose it.
