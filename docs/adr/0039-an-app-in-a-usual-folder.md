---
status: proposed
---
# An app in a folder with a usual name is found

## Context

Ship looks for the app in the root and in the folders of a Flisk project (ADR 0016, 0036). Many repositories keep it in `frontend/`, `client/` or `apps/web/`, often without a `package.json` in the root. Ship said there was nothing to run.

## Decision

- When nothing was found before, Ship looks in `web`, `frontend`, `client`, `app`, `site`, `website`, `server`, `backend`, `api` and in each folder of `apps/`.
- One app there is built and started as if it were in the root.
- With more than one, or with a server in another language beside it, Ship starts none and names them. It cannot know which one the person means, and half an app online looks broken.
- A pnpm workspace is installed at the root, as an npm one already is.

## Alternatives

- **A setting for the folder.** The full answer for repositories with several apps. It needs a field on the page, in the database and in the connector, so it waits until somebody needs it.
- **Take the first one.** The website would open and every call to its API would fail.

## Consequences

- A repository with a website and an API that are not a Flisk project is still refused, now with a reason.
- An app that needs other packages of its workspace built first can still fail.
