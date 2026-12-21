---
status: accepted
---
# Flisk's own names are reserved

## Context

Short names (ADR 0018) are on flisk.sh, Flisk's own domain. Whoever got `ship.flisk.sh` or `login.flisk.sh` could show a copy of a Flisk page there and collect passwords, and visitors would have good reason to trust the address. Flisk may also want such a name later.

## Decision

Nobody can pick a reserved name, and Ship never suggests one. Reserved are:

- **Every Flisk site.** Before each deploy, at least once a day, `scripts/keep-hosts.mjs` reads the Worker addresses on flisk.si and flisk.sh from Cloudflare and reserves their names. A new site needs no step here. Pages of Founder's customers are left out.
- **Every public flisk-sh repository** as of this ADR, in `src/reserved.generated.js`, because it may get a site.
- **Words that sound official:** `login`, `admin`, `support`, `billing`, `install` and others in `src/short-name.js`.
- **Any name containing `flisk`.**

Reserving stops new claims only. A name a project already holds keeps working.

## Alternatives

- **A list kept by hand.** The next new service would be missing from it.
- **Check Cloudflare when somebody asks for a name.** The running Worker would need a Cloudflare token.
- **Approve every name by hand.** Slow, and a step for a person.

## Consequences

- A new site's name can be taken until the next deploy, at most a day. Then a maintainer frees it by hand.
- A Flisk site that does not run on a Worker is found only if it is in the committed list.
- Lookalikes such as `sh1p` or `ship-login` are not caught, so a fake page can still appear and must be taken down by hand.
- Somebody whose project is called `maps` or `games` cannot use the plain name and gets suggestions.
