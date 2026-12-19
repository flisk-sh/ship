---
status: accepted
---
# The Node path also provides a newer Node, MongoDB, BASE_URL and SESSION_SECRET

## Context

flisk-sh/hackathon-starter (an Express app) asks for Node 24.18 or newer while Fleet pods have Node 22, keeps its data and sessions in MongoDB, builds absolute links and secure cookies from `BASE_URL`, and reads `SESSION_SECRET`. It loads `.env.example` at startup, whose values point at localhost and include a public session secret. The pods run Debian 13, which has no MongoDB package.

## Decision

In the Node build (ADR 0001):

- When `engines.node` asks for a newer major version than the pod has, install it with `n`.
- When the code reads `process.env.MONGODB_URI` (or `MONGO_URI`, `MONGO_URL`) and nothing sets it, unpack MongoDB's own Ubuntu tarball into `/opt/mongodb`, start it on localhost and set the variable. The wake-up command starts it again.
- When the code reads `process.env.BASE_URL` and nothing sets it, set it to the project's `https://<slug>.app.flisk.si`.
- When the code reads `process.env.SESSION_SECRET` and nothing sets it, set a random one.

A project's own secret always wins.

## Alternatives

- **MongoDB Atlas.** Needs an account and a connection string from each person before an app can start.
- **The MongoDB apt repository.** No Debian 13 release.
- **Keep the example file's values.** A public session secret lets anyone forge a session.

## Consequences

- The database lives on the pod; a redeploy starts empty.
- `SESSION_SECRET` is new on each deploy, so a redeploy signs people out.
- Sign-in with Google, GitHub and the other providers still needs keys set in the project's Secrets tab.
- The MongoDB version is pinned in `src/app-kinds.js`; nothing updates it by itself.
