---
status: accepted
---
# Pods start only on the person's own free providers, managed inside ship

## Context

Ship sent Fleet no preference, so Fleet took the cheapest list price among the person's connected providers. List price ignores free plans (Upstash, 5 CPU hours a month, sorted before Freestyle, 200), Fleet could pick a provider that cannot give a public link, and ship had no screen to add or see providers. The owner's rule: only free providers, and only ones a person added themselves.

## Decision

- A Providers screen lists Fleet's providers and connects or disconnects them for the signed-in person through Fleet's `/v1/connections`. Keys are stored sealed by Fleet; ship keeps no copy.
- Ship starts a pod with an explicit `order`: the person's connected providers that have a free plan or free credit, need no card, can give a public link and are not blocked. Renewing plans first (Freestyle, Upstash, Vercel, Tensorlake), then one-time credits. An empty order starts nothing.
- A project can be set to one provider.
- The provider facts are generated from flisk-sh/fleet by `scripts/sync-providers.mjs`; CI fails when the copy is stale.

## Alternatives

- **Publish the facts in Fleet's `/v1/prices`.** Cleaner, but needs a hand-run Fleet deploy. Worth moving to when Fleet deploys next.
- **Let Fleet keep choosing.** Cannot express "free only" or "can give a link".

## Consequences

- "Free" describes the provider's offer. Ship cannot see whether a key belongs to a paid plan, or how much free allowance is left.
- Ship's build steps have only run on Upstash. A deploy on another provider may fail at install.
- A change in Fleet's provider files makes ship's CI fail until the script is run again.
- Sevalla, a paid target the person chooses explicitly, is unchanged.
