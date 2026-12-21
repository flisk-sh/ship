---
status: accepted
---
# Ship deploys itself

## Context

Ship was deployed by hand with `wrangler deploy`, database migrations were run by hand, and the provider facts (ADR 0010) needed a script run after Fleet changed. The owner's rule: no step is left for a person.

## Decision

`.github/workflows/deploy.yml` runs on every push to `main`: it regenerates the provider facts from Fleet, tests, applies `migrations/` with `wrangler d1 migrations apply`, and deploys. A daily run does the same, so it deploys the regenerated facts and commits nothing. Since the move to the shared deploy-worker workflow (flisk-sh/.github) it deploys every day, also when the facts did not change: that workflow cannot skip its own deploy. The Cloudflare token comes from flisk-sh/secrets' rotator, which finds the workflow by itself and starts it after storing a token.

## Alternatives

- **A token pasted into repository secrets.** A hand step every time it expires.
- **Cloudflare Workers Builds.** Set up by clicks in the dashboard, and would not run the sync.

## Consequences

- A merge is live without further action, so a bad merge is live too; tests run first.
- A new column needs a file in `migrations/`. The migrations applied by hand before this are recorded as applied.
- The committed facts can lag behind what is deployed; the next merge deploys fresh ones either way.
