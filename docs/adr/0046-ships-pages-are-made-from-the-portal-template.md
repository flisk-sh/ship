---
status: accepted
---
# Ship's pages are made from the portal template

The owner accepted this on 2026-12-26.

## In short

- Ship gets the same menu on the left as Flisk Platform and Flisk Business, because its pages are now made from the same template.
- Ship's service, API, database and addresses stay where they are.
- The menu is about one project: Deploy, Links, Secrets, Pod and cost. Under it are Projects and Providers.

![The old page, then the new list, a live project and a failed deploy](0046-desktop.png)

![The same on a phone, and the menu open](0046-phone.png)

## Context

Ship drew its own page: one file of 948 lines with its own styles. The template, [flisk-sh/portal-template](https://github.com/flisk-sh/portal-template), came later.

No decision ever put Ship on it. The template's ADRs 0001 to 0005 bind only a site that is made from it, and 0005 says so: another site "has to become a portal, or be a screen of one". [Platform ADR 0017](https://github.com/flisk-sh/platform/blob/main/docs/adr/0017-one-menu-the-screens-move-in-the-services-stay.md) gave Platform its own deploy screen and left ship.flisk.si as it was. So the menu changed everywhere but here.

Ship is not an ordinary portal in one way: the same Worker answers for the apps people deployed, on `*.app.flisk.si` and `*.flisk.sh`.

## Decision

1. **Ship becomes a portal.** `web/` is made from the template. `web/kit/` is an exact copy that nobody edits; a test compares its fingerprint and a weekly check fails when it is behind.
2. **The Worker stays as it is.** `src/` keeps the API, sign-in, deploys and visits to apps. It serves the pages itself (`src/pages.js`), with their security headers.
3. **Only `/_ship/` skips the Worker.** Cloudflare serves a static file by its path on every host of a Worker. With the template's `/assets/`, an app's own `/assets/...` or `/index.html` could be answered by Ship. So the built files get a folder of their own, and every other path goes to the Worker first.
4. **A project has an address.** `/p/<id>` and its screens replace the cards and tabs, so a link, a reload and the back button work. The buttons of a card (Stop, Deploy again, Delete) are on the project's page.
5. **The browser keeps no copy of the projects.** The old page did, to draw faster.

## Alternatives

- **Copy only the look of the menu into the old page.** Smallest change. It would differ again after the next change to the template, which is how Ship got here.
- **Move Ship's screens into Platform and close the page.** One site fewer. But Deploy buttons in other people's READMEs, the CLI and approvers use ship.flisk.si, and Platform would need rights to Ship's secrets and providers.
- **Move the whole Worker into the template's layout.** One layout everywhere. It moves code that starts machines and holds keys, and a person would see no difference.

## Consequences

Good:

- The menu, search, account switch, light and dark, and the phone layout come from one place, and a fix there reaches Ship with one command.
- `/privacy`, `/terms`, `/about` and `/contact` of a deployed app are its own again. The old `_redirects` file sent them to flisk.si on every host.
- The page runs no inline script, so its security policy no longer allows any.

Bad:

- The page needs a build, and its script is about 380 kB compressed; the old page had no libraries.
- The menu, and the look of every shared part, is no longer Ship's to decide.
- When Ship cannot say who is signed in, the page looks signed out until it can. The kit does the same in every portal.
