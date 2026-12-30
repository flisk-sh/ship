# ship

ship.flisk.si: paste a GitHub repo (`owner/name`), get a public URL. A Cloudflare Worker starts a Fleet pod, clones the repo, runs `flisk up`, waits for the app to answer on port 3000, and shares that port. A project can instead go to your own Sevalla account (see below).

A repo with a `package.json` start script and no `.flisk/project.json` skips `flisk up`: Fleet pods have Node and sudo but no Docker or Tilt, which `flisk up` needs. Ship then installs with the lockfile's package manager, starts a local Postgres (with `DATABASE_URL` in the app's environment) when the code mentions `DATABASE_URL` and no secret sets it, runs `db:migrate` or `migrate` (or `prisma migrate deploy`) and `build`, and runs `start` with `PORT=3000`. The pod runs the same start command, Postgres first, when it wakes up. That database is lost with the pod, so the live screen says so and takes the address of the person's own free database, which is stored as the app's secret (ADR 0042). Next.js builds get 4 workers (`CIRCLE_NODE_TOTAL=4`): the pod reports 64 CPUs but allows 512 processes, and one worker per CPU fails with `spawn EAGAIN`.

A project from `flisk create` with a website (`web/`) and an API (`api/`) runs whole, on one pod and one address: Ship builds both, starts the API, and serves the built website with the project's own Vite, which sends API paths on by the `proxy` in `vite.config.ts` (ADR 0036). JavaScript and TypeScript APIs only.

Without a start script Ship also takes: one app in a folder with a usual name, such as `frontend/` or `apps/web/` (ADR 0039), or in the folder you choose on the project's page (ADR 0048), and pages that need no build, an `index.html` in the root, `public/` or `docs/` (ADR 0038). Such pages from a public repo need no machine and no provider: Ship reads and stores them itself (ADR 0047). When an app does not answer, the deploy says why: it stopped, it took another port, or it answers with a server error, with the end of its own log (ADR 0037).

Python and Go web apps run natively too: Ship finds how they start (a `Procfile`, Django, FastAPI, Flask, Streamlit, or a Go main package), installs, migrates and starts them. A repo that only a `Dockerfile` explains is built and run with Docker, on providers whose machines can run it, such as Freestyle and Vercel (ADR 0044).

The same path installs the newer Node that `engines.node` asks for, and when the code reads them and nothing sets them: starts MongoDB for `MONGODB_URI` / `MONGO_URI` / `MONGO_URL`, sets `BASE_URL` to the project's app.flisk.si address, and sets a random `SESSION_SECRET` (ADR 0008).

The list shows each pod's provider, price and cost so far. A project's own page has Stop, Start and Delete. A pod is stopped 30 minutes after its deploy (`PODS_STOP_AFTER_MINUTES`), so none keeps costing unnoticed (ADR 0009).

**Providers**, in the menu, connects your own pod providers. Ship starts pods only on ones that are free and can give a public link (ADR 0010).

Every merge to `main` deploys, database migrations included, and a daily run picks up Fleet's provider changes. Nothing is run by hand (ADR 0011).

Sign-in is GitHub through login.flisk.si, with the shared `src/flisk-session.js` (cookies `__Host-flisk_ship` and `__Host-flisk_ship_state`, 7 days). A deploy runs for the signed-in person. Not built yet: a cleanup cron, a Vite host rewrite.

## Addresses

Every project has a long address, `<repo>-<your GitHub name>.app.flisk.si`, made by Ship (ADR 0059). Its owner can also ask for a short one, `<name>.flisk.sh`, on the project's Links screen. It works once an approver at Flisk says yes, and both then work at the same time (ADR 0018, 0022).

- `GET /api/projects/<id>/look` says what a visitor gets at the address: status, title and the beginning of the text (owner only, ADR 0052). `?path=/about` asks for another page. It never wakes a sleeping app.
- `PUT /api/projects/<id>/search` with `{"on": true}` shows the app in [Flisk Search](https://search.flisk.si), `false` takes it out (owner only, ADR 0057). In the deploy form an app from a new public repo starts as on, one from a private repo as off. Whoever did not see the switch is asked on the Projects page. Ship tells Search when an app goes online and when it is gone (`src/search.js`).
- `GET /api/projects/<id>/short` gives the short name, the request and free suggestions (owner only).
- `PUT` with `{"name": "my-app"}` asks for a name, `{"name": null}` removes the working one, and `DELETE` cancels a request. A taken name answers 409 with `suggestions`.
- Approvers are the GitHub logins in `SHIP_APPROVERS` (`wrangler.toml`). They get Requests in the menu, `GET /api/requests`, and `POST /api/requests/<id>` with `{"action": "approve" | "refuse" | "takeback" | "block", "reason": "..."}`. Everything but approve needs a reason, which the person sees.
- Flisk's own names are refused: those of its sites at the last deploy (ADR 0020), and any flisk-sh repository or flisk.si address that exists at that moment (ADR 0025).
- An old name sends visitors to the new one for 30 days. Deleting a project stops all its addresses (ADR 0026).

flisk.sh needs one proxied DNS record, `*.flisk.sh` (A, `192.0.2.1`).

## How many apps went online

`GET /api/north-star` answers `{"from", "to", "apps"}` for the last finished week, to anyone: how many apps people outside Flisk put online or updated (ADR 0058). Flisk Platform publishes it every Monday.

## Previews of pull requests

The finished pages of a pull request, at `pr-<number>--<repo>-<owner>.flisk.sh`, until it closes or has no push for 7 days (ADR 0050). GitHub builds them and Ship only keeps them. The repositories are listed in `PREVIEW_REPOS` (`wrangler.toml`); an empty list turns previews off.

- `POST /api/previews?pull=<number>` with the pages as a `tar.gz` answers `{"url", "files"}`. `DELETE` takes the preview away.
- Only a GitHub job may call it, with the token GitHub signs for it (audience `https://ship.flisk.si`), from `.github/workflows/preview-comment.yml` on the default branch.

## Deploy button

Put this in a repo's README (change `owner/name`), or copy it from the project's Links screen. One press deploys it for whoever pressed: Ship signs them in with GitHub, asks for a free provider if they have none and the app needs one, and goes on by itself. They need no right to the repo. A repo they already have on Ship is opened, not deployed again (ADR 0056).

    [![Deploy to Flisk Ship](https://ship.flisk.si/button.svg)](https://ship.flisk.si/deploy?url=https://github.com/owner/name)

It starts by itself only after a real press on GitHub or a Flisk page. From anywhere else, and with the older `https://ship.flisk.si/?repo=owner/name`, the repo is filled in and the person presses Deploy.

## The pages

`web/` is made from [flisk-sh/portal-template](https://github.com/flisk-sh/portal-template), like Flisk Platform and Flisk Business, so all of them have the same menu (ADR 0046). `web/kit/` is a copy that nobody edits: `bun run --cwd web kit update` takes the newest one. The Worker serves the pages and answers the API.

    bun run build            # makes web/dist, which the Worker and the browser tests need
    bun test/look.js         # the whole of Ship on this computer, with sample projects and a played sign-in

## Run the tests

    bun install
    bun run check            # builds web/ first, then everything

## Deploy

    bunx wrangler@4 d1 create flisk-ship        # put the id in wrangler.toml
    bunx wrangler@4 d1 execute flisk-ship --remote --file schema.sql
    # FS1_KEY_<time> signs ship's calls to fleet: flisk-sh/secrets makes and replaces it, never set it by hand
    bunx wrangler@4 secret put SESSION_SECRET         # 32+ random characters, signs the session cookie
    bunx wrangler@4 secret put SECRETS_KEY            # 32+ random characters; changing it makes saved app secrets unreadable
    bunx wrangler@4 deploy

Without `SESSION_SECRET` sign-in shows "Sign-in is not set up on this copy of Ship yet." Without `SECRETS_KEY` saving secrets answers 503 (listing the names still works).

## App secrets

An app that needs an API key or an auth secret gets it from the project's secrets, not from the repo.

- `PUT /api/projects/<id>/secrets` with `{"NAME": "value", "OLD": null}` sets or removes values (owner only).
- `GET /api/projects/<id>/secrets` lists the names. Values are never sent back.
- On the page: open a project, then Secrets in the menu. Save a name and value there, then press Deploy again.

Values are sealed with AES-GCM under the `SECRETS_KEY` Worker secret before they are stored in D1. At deploy the job opens them, writes `$HOME/.ship.env` on the pod (mode 600) with Fleet's file call, so no value is ever part of a command (Fleet logs commands), and the startup command loads that file before `flisk up`, so the values are in the app's environment after every wake-up too. The deployment log shows names only.

Setup, once: `bunx wrangler@4 secret put SECRETS_KEY` (32+ random characters) and `bunx wrangler@4 d1 execute flisk-ship --remote --file migrations/0004_project_secrets.sql`.

## GitHub reads for deployed apps

An app that reads `GITHUB_TOKEN` and lets `GITHUB_API_URL` change its API base (both names appear in its code) gets them from ship when the project has not set them itself: `GITHUB_API_URL=https://ship.flisk.si/gh/<project id>` and, as `GITHUB_TOKEN`, a key derived for that project from `SECRETS_KEY`. Ship forwards `GET` and GraphQL queries (no mutations) to api.github.com with the Worker's own `GITHUB_TOKEN`, the public-read token that `flisk-sh/secrets` (`public-github-token`) copies to this Worker and rotates. The token never reaches a pod, so code in a deployed repo cannot read it. All such apps share its hourly GitHub limit. A key opens only its own project's path; changing `SECRETS_KEY` changes the keys, and the next deploy hands out the new one.

## Private repositories

On since 2026-12-27, through Ship's own GitHub App, Flisk Ship Repositories (ADR 0045). A person picks on GitHub which repositories the app may read. Ship then asks GitHub at every deploy, wake and push check whether the project's owner may write to the repository, reads it with a key for that one repository that ends after an hour, and stores none of it. The pod clones through `/api/source/<deployment>/`, so no GitHub key reaches it. The app's address is public, and has the repository's name in it.

## Deploy to Sevalla (your own account)

Written from Sevalla's API spec (https://api.sevalla.com/v3/openapi.json) on 2026-12-11. Not tried on a real Sevalla account yet (Sevalla asks for a card).

A project can run on [Sevalla](https://sevalla.com) (Kinsta's PaaS) instead of a Fleet pod. Fleet pods stay the default and work as before.

- Sevalla builds the repo with its own builder: a `Dockerfile` if the repo has one, otherwise autodetect. It does **not** run `flisk up`.
- The app must listen on `$PORT` (Sevalla sets it, 8080 by default), not on 3000.
- The repo must be public (ship creates a `publicGit` app; there is no Sevalla GitHub OAuth here).
- It runs on your Sevalla account and bills there: Frankfurt, size S1 (0.5 CPU, 1 GB, $10 a month) when offered, otherwise Sevalla's default.

How it works:

- `PUT /api/keys/sevalla` with `{"key": "svl_..."}` saves your Sevalla API key. It is sealed with AES-GCM under `SECRETS_KEY` (per person) and is never sent back or logged. `GET /api/keys` says only whether one is saved. `DELETE /api/keys/sevalla` removes it, refused while a project still has a Sevalla app (ship needs the key to delete it). While you have Sevalla apps, a new key is saved only if it can reach each of them (`GET /applications/{id}`): a new key for the same account (rotation) works, a key for another account is refused (409), and so is any change while a Sevalla deploy is running.
- `POST /api/projects` with `{"repo": "owner/name", "target": "sevalla"}` (needs a saved key).
- The first deploy creates the app, sets the project's secrets as Sevalla secret runtime env vars, starts a deployment, waits for the build (up to about 13 minutes) and shows the `*.sevalla.app` address; `<slug>.app.flisk.si` forwards to it too. A failed first deploy deletes the new app. Later deploys reuse the app, update or add the secrets, remove the ones you deleted in ship (env vars you set on Sevalla yourself are left alone), and deploy again. Only one deploy per Sevalla project runs at a time; a second one gets 409.
- Deleting the project deletes the Sevalla app first; if that fails, or the key is gone, the project is kept so it can be retried.
- `GET` and `DELETE /person-data` let account.flisk.si download or delete everything ship keeps about a person (ADR 0033). Only `account` can call them, with a signed token.

Setup, once: `bunx wrangler@4 d1 execute flisk-ship --remote --file migrations/0005_sevalla_target.sql` (`SECRETS_KEY` must be set).
