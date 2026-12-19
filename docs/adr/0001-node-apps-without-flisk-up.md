---
status: accepted
---
# Node apps run natively on the pod, not through `flisk up`

## Context

Ship promised "paste a repo, run `flisk up`". Fleet pods are Upstash Box containers: Node 22, bun, sudo and apt, but no `flisk` binary, no Docker and no Tilt, and `flisk up` needs all three. Every deploy that was not a Jekyll site died at once and timed out at "wait for port 3000" (for example `odykyi/ship-path-hello`, 2026-12-11). The pod also reports 64 CPUs while allowing 512 processes (`pids.max`).

## Decision

A repo with a `package.json` `start` script and no `.flisk/project.json` gets its own path in `deploy()` (`siteKindCommand` answers `node`). In one background job on the pod: a local Postgres from apt when the code mentions `DATABASE_URL` and no secret sets it (its URL is appended to `~/.ship.env`), install with the lockfile's package manager, `db:migrate` / `migrate` / `prisma migrate deploy`, `build` with `CIRCLE_NODE_TOTAL=4`, then `start` with `PORT=3000`. The same start command, Postgres first, is the pod's wake-up command. Flisk projects and repos without a start script still go to `flisk up`.

## Alternatives

- **Install flisk on the pod.** Done by hand on a test pod (`npm i -g @flisk-sh/flisk` works), but `flisk up` then fails on Docker and Tilt. Docker in an Upstash Box container is not available.
- **A managed database (Neon, Supabase).** Needs an account per user and a connection secret; a local Postgres starts in about 20 seconds and needs nothing.
- **Sevalla for apps.** Already a target, but on the user's own card; the default should be free.

## Consequences

- Detection is by text: a README that merely mentions `DATABASE_URL` also gets a Postgres. Cheap, and harmless.
- The database lives on the pod. A redeploy makes a new pod, so data does not carry over between deploys (Githolo only caches there).
- `CIRCLE_NODE_TOTAL` is the variable Next.js reads for its build workers; without it Next fails with `spawn EAGAIN` on this pod. Other frameworks ignore it.
- When pods get Docker, Flisk projects can use `flisk up` as before; this path stays for plain Node repos.
