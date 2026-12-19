---
status: accepted
---
# Deployed apps read GitHub through ship, never with a token of their own

## Context

AK-Lmn/Githolo needs `GITHUB_TOKEN`: its contribution streak uses GitHub's GraphQL API, which needs auth even for public data. Asking each person to make a personal access token by hand is the step this product exists to remove, and flisk-sh/secrets forbids asking for one. flisk-sh already has a public-read token (`public-github-token` in flisk-sh/secrets) that the rotator copies into Workers and keeps fresh.

## Decision

The `flisk-ship` Worker receives that token as `GITHUB_TOKEN` (flisk-sh/secrets#46). It never goes to a pod. `/gh/<project id>/<GitHub path>` forwards `GET` and GraphQL queries (no mutations, no other methods) to api.github.com with it. An app whose code mentions both `GITHUB_TOKEN` and `GITHUB_API_URL`, in a project that has not set either, gets `GITHUB_API_URL=https://ship.flisk.si/gh/<id>` and, as its `GITHUB_TOKEN`, an HMAC of the project id under `SECRETS_KEY`. A key opens only its own path. A project's own `GITHUB_TOKEN` secret always wins.

## Alternatives

- **Copy the shared token into each app's env file.** Simplest, but any repo anyone deploys could read it from its environment and burn the org's hourly limit, or worse.
- **login.flisk.si's GitHub grant.** login throws the sign-in token away on purpose, and its read grants last 8 hours and allow only a fixed list of paths.
- **A GitHub App installation token per deploy.** Expires after an hour; apps read the token once at start.

## Consequences

- Only apps that let `GITHUB_API_URL` move their API base get this. An app with a hard-coded `api.github.com` gets nothing (sending it a ship key would turn its unauthenticated 60 calls an hour into 401s).
- All proxied apps share the token's hourly limit, as the Workers in `public-github-token` already do. Githolo caches for 6 hours.
- Every proxied call is a Worker request on the free plan's 100k a day.
- Changing `SECRETS_KEY` changes every key; the next deploy hands out the new one.
