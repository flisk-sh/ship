# flisk-sh/ship

ship.flisk.si: a Cloudflare Worker (bun, plain JS ESM) and its pages in `web/` (React, made from flisk-sh/portal-template). Run `bun install` once, then `bun run check`. The browser tests read `web/dist`: run `bun run build` after a change in `web/`.

## Merging and deploying

Only maintainers and the GEL bot merge to `main` or push `claude/*` branches. Others open and review pull requests. The deploy token is in the `production` environment, which only `main` can use. flisk-sh/secrets checks this (ADR-0031).

## Conventions

- `src/worker.js` only re-exports `src/index.js`; helpers for tests are exported from index.js.
- `web/kit/` is a copy from flisk-sh/portal-template: never edit it here, `bun run --cwd web kit update` renews it (ADR 0046). Screens are listed in `web/portal.config.tsx` and `web/src/project-screens.ts`; a new address also goes in `src/pages.js`, which serves the pages.
- Built files live only under `/_ship/`. Cloudflare serves static files by path on every host of this Worker, the addresses of deployed apps included, so nothing else may skip the Worker (`run_worker_first` in `wrangler.toml`).
- All Fleet traffic goes through `fleetClient(env, login, fetchImpl)` in `src/fleet.js`. It signs every call with `FS1_KEY_<time>` for one login and one action (ADR 0027); the login comes only from an authenticated person. `src/service-jwt.js` is a copy from flisk-sh/connectors (`bun scripts/sync-service-jwt.mjs`): never edit it here. Without a key, fleet calls answer "not set up" and send nothing.
- `src/platform.js` is the only code that calls Flisk Platform, for "Pick one of your Flisk projects" (ADR 0034). Without the `PLATFORM` binding or a key it sends nothing, and every failure means an ordinary field. `projects.project_id` is a pointer written only by a press, never a right.
- `src/private-repo.js` is the only code that reads private repositories (ADR 0045), as Ship's own read-only GitHub App. Its key never leaves the Worker: a pod clones through `/api/source/`. Without the three `GITHUB_READ_APP_*` secrets it does nothing.
- `src/previews.js` and `src/preview-store.js` keep the previews of pull requests (ADR 0050). Their pages come from pull requests: never serve them on ship.flisk.si or under flisk.si. Store them in few rows, because the free plan stops every Durable Object of the account after 100,000 written rows a day.
- Other Flisk services may call ship only for the actions in `src/service-callers.js` (ADR 0030).
- Never put unvalidated input in a shell command. Repo names pass `parseRepo` (`src/validate.js`) and `deploy` checks them again.
- `deploy()` takes injected `db`, `fleet`, `sleep`; it records every step in the deployment row and stops the pod on failure.
- Tests: `bun:test`, no mock library. `test/d1.js` is D1 over bun:sqlite using the real `schema.sql`; `test/fleet-fake.js` is a recording fleet client.
- `test/first-deploy.test.js` is a new person's first deploy in real Chrome (`test/chrome.js`). It is skipped without Chrome, but not in CI. `bun test/look.js` runs the same Ship to look at. Change the test when the start page, sign-in, Providers or the deploy steps change.
- `schema.sql` is idempotent (`IF NOT EXISTS`). No secrets in wrangler.toml.
- Decisions live in `docs/adr/` (Context, Decision, Alternatives, Consequences). GEL's `adr-required` blocks a PR that changes a path listed in `docs/gel.json` without a new ADR.

<!-- gel:principles:start -->
## Flisk principles

These hold for every Flisk repository. This repository's own documents win where they differ.

- Before you change what a person sees, or decide what to build: [product principles](https://github.com/flisk-sh/.github/blob/main/docs/PRODUCT.md) and [design principles](https://github.com/flisk-sh/.github/blob/main/docs/DESIGN.md).
- Before you add or change what a person can do on a product: [a program can do it too](https://github.com/flisk-sh/.github/blob/main/docs/PRODUCT.md#a-program-can-use-it-too), through one main way in (a script tag or SDK, an HTTP API, or MCP, chosen by who uses it), or with a written reason why not.
- Before you add or judge a security measure: the [threat model](https://github.com/flisk-sh/.github/blob/main/docs/SECURITY.md). It says what we accept, too.
- Before you name a thing, in code or on a page: the [shared glossary](https://github.com/flisk-sh/.github/blob/main/docs/GLOSSARY.md). One thing has one word in every repository, and here the shared word wins over a repository's own.
- Before you open a pull request: run `/code-review` on the change and check the result in the running product ([why](https://github.com/flisk-sh/.github/blob/main/docs/adr/0009-claude-reviews-and-the-merge-job-approves.md)).
- A pull request that fixes a bug names the kind of mistake and what keeps it away, each on a line of its own in its description: `Mistake: list-read-one-page` and `Keeps: rule unread-page`. The second time a kind is seen, a test of one case is not enough ([why](https://github.com/flisk-sh/gel/blob/main/docs/adr/0105-a-fix-says-what-keeps-its-mistake-away.md)).
- A pull request that waits for the owner stays a draft and says for what, on a line of its own in its description: `Waits for: the owner, to say if it goes live`. Without that line it counts as forgotten after three hours ([why](https://github.com/flisk-sh/gel/blob/main/docs/adr/0057-a-draft-that-waits-for-the-owner-is-told-from-a-forgotten-one.md)).

GEL writes this block. Change it [in flisk-sh/gel](https://github.com/flisk-sh/gel/blob/main/lib/batch/principles.mjs).
<!-- gel:principles:end -->
