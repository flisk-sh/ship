---
status: proposed
---
# What happens when a name changes or its app is deleted

## Context

People share links. If an old name is free at once, a stranger can take it a second later and receive those visitors. ADR 0019 first allowed that. Deleting an app must also remove its addresses.

## Decision

| What happens | Old `flisk.sh` name | Own domain |
| --- | --- | --- |
| Name changed | Sends visitors to the new name for 30 days, then stops | Not affected |
| Name removed | Stops at once | Not affected |
| App deleted | Stops at once | Removed from Cloudflare at once |
| Taken back for abuse | Stops at once, nobody can have it again | Removed at once, cannot be added again |

- An old name is **held for 30 days**: only the same person can have it back, without a new approval. After that anyone may ask for it.
- A new name needs approval or a sponsored place, like the first one. The old name keeps working until the new one is approved.
- A held name does not count towards the person's limit.
- Deleting an app also ends its waiting requests. The question before deleting lists every address that will stop.
- If Cloudflare cannot remove an own domain, the app is kept and the person can try again, as for pods. A daily check removes leftovers.
- Stopping an app, or letting it sleep, changes no name.
- Redirects are temporary ones (307), because browsers remember permanent ones after the 30 days.

## Alternatives

- **Free at once.** Lets a stranger catch the visitors of old links.
- **Never give a used name to anyone else.** Safest, but names run out.
- **No redirect.** Simpler, but every rename breaks shared links.

## Consequences

- A good name that somebody only tried is blocked for others for 30 days.
- After 30 days an old link can still reach somebody else's app.
- A person who deletes an own domain here must also delete their DNS records. Until then the domain shows an error.
