# flisk-sh/ship

ship.flisk.si: a Cloudflare Worker (bun, plain JS ESM, no build step). Run `bun install` once, then the tests with `bun test`.

## Merging and deploying

Only maintainers and the GEL bot merge to `main` or push `claude/*` branches. Others open and review pull requests. The deploy token is in the `production` environment, which only `main` can use. flisk-sh/secrets checks this (ADR-0031).

## Conventions

- `src/worker.js` only re-exports `src/index.js`; helpers for tests are exported from index.js.
- All Fleet traffic goes through `fleetClient(env, login, fetchImpl)` in `src/fleet.js`. It signs every call with `FS1_KEY_<time>` for one login and one action (ADR 0027); the login comes only from an authenticated person. `src/service-jwt.js` is a copy from flisk-sh/connectors (`bun scripts/sync-service-jwt.mjs`): never edit it here. Without a key, fleet calls answer "not set up" and send nothing.
- `src/platform.js` is the only code that calls Flisk Platform, for "Pick one of your Flisk projects" (ADR 0034). Without the `PLATFORM` binding or a key it sends nothing, and every failure means an ordinary field. `projects.project_id` is a pointer written only by a press, never a right.
- Other Flisk services may call ship only for the actions in `src/service-callers.js` (ADR 0030).
- Never put unvalidated input in a shell command. Repo names pass `parseRepo` (`src/validate.js`) and `deploy` checks them again.
- `deploy()` takes injected `db`, `fleet`, `sleep`; it records every step in the deployment row and stops the pod on failure.
- Tests: `bun:test`, no mock library. `test/d1.js` is D1 over bun:sqlite using the real `schema.sql`; `test/fleet-fake.js` is a recording fleet client.
- `test/first-deploy.test.js` is a new person's first deploy in real Chrome (`test/chrome.js`). It is skipped without Chrome, but not in CI. Change it when the start page, sign-in, Providers or the deploy steps change.
- `schema.sql` is idempotent (`IF NOT EXISTS`). No secrets in wrangler.toml.
- Decisions live in `docs/adr/` (Context, Decision, Alternatives, Consequences). GEL's `adr-required` blocks a PR that changes a path listed in `docs/gel.json` without a new ADR.
