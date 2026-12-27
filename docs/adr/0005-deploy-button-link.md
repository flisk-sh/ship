---
status: accepted
---
# A deploy button is a link that fills the repo in, not one that deploys

> Changed by [ADR 0056](0056-one-press-on-a-button-deploys.md): a new address, `/deploy?url=`, deploys on one press. What this page says about `/?repo=` still holds.

## Context

Repos want a "Deploy to Flisk Ship" button in their README, like the deploy buttons in flisk-sh/flisk-cli-starter. Whatever URL the button uses becomes a public contract: READMEs we do not control will keep it for years.

## Decision

The button is `https://ship.flisk.si/button.svg` linking to `https://ship.flisk.si/?repo=<owner>/<name>`. The page checks the name, keeps it in `sessionStorage` across the GitHub sign-in (login.flisk.si returns to `/`), puts it in the box and asks the person to press Deploy. The SVG is served by ship, so every README shows the current design.

## Alternatives

- **Deploy as soon as the link opens.** One click fewer, but any page could then start pods on a signed-in visitor's account by linking or redirecting to the URL.
- **Pass the repo through login.flisk.si's return URL.** Works, but ties the button to how sign-in redirects; `sessionStorage` keeps the change inside the page.
- **An SVG copied into each repo** (as flisk-cli-starter does). Copies drift and cannot be updated; one served file can.

## Consequences

- `/?repo=` and `/button.svg` must keep working; change them only with a redirect.
- The repo is kept per tab: opening the link in a new tab after signing in elsewhere still fills it in.
- The button text uses system fonts with a fixed width, so it can look slightly different from the outlined-text buttons in flisk-cli-starter.
