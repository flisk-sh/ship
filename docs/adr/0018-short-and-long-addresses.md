---
status: accepted
---
# A project has a long address and may have a short one

## Context

Ship names every project `<repo>-<owner>.app.flisk.si` by itself. Somebody deployed `githolo`, got `githolo-ak-lmn-e480eb.app.flisk.si`, wanted plain `githolo`, and found nothing on the site to change it.

## Decision

| | Long | Short |
| --- | --- | --- |
| Address | `<repo>-<owner>.app.flisk.si` | `<name>.flisk.sh` |
| Who picks it | Ship, when the project is made | The owner, in the Share tab |
| Can change | No | Yes, or be removed, at any time |

- Both serve the same app; the short one does not redirect. A short name also wakes a sleeping app (ADR 0014).
- The long address always works, so a link already shared never breaks when a short name changes.
- `BASE_URL` in the app stays the long address.
- One wildcard route, `*.flisk.sh/*`, sends short names to this Worker. A route runs before a custom domain, so it would also catch `mcp.flisk.sh` and `demo.flisk.sh`. Before each deploy `scripts/keep-hosts.mjs` therefore gives every custom domain on flisk.sh a more specific route with no Worker, which switches the wildcard off for it.
- Who gets which name is ADR 0019.

## Alternatives

- **`<name>.flisk.si`, as asked.** Flisk's own services and their sign-in live there, and a wildcard would sit in front of all of them.
- **One custom domain per name, as Founder does.** 100 per zone, and Ship would hold a Cloudflare token that can change every Worker.
- **One route per name.** 1,000 per zone, and still a token in the running Worker.
- **Redirect short to long.** The address bar would show the name the person did not want.

## Consequences

- flisk.sh needs one proxied wildcard DNS record, `*.flisk.sh`. Its certificate already covers one level of names.
- Any made-up `*.flisk.sh` name now reaches this Worker and gets a 404, which uses the free plan's daily requests.
- A new custom domain on flisk.sh is caught by the wildcard until Ship's next deploy, at most a day. If its name is reserved (ADR 0019), the Worker passes it on meanwhile.
- An app that builds links or sign-in callbacks from `BASE_URL` sends visitors from the short address to the long one.
- People's apps share the flisk.sh domain with the product website, so flisk.sh must not keep sign-in cookies for the whole domain.
