---
status: accepted
---
# Only trusted people change main, and only main can deploy

## Context

A merge to `main` deploys (ADR 0011) with a Cloudflare token that covers the account's Workers and databases. More people can push to this repository than are meant to hold that reach, and the secrets rotator gives no token to a repository in that state.

## Decision

- A ruleset lets only repository admins and the flisk-gel App update, delete or force-push `main`.
- The token lives in the `production` environment, which only `main` can use, so a workflow on another branch cannot read it.
- The token is a target in flisk-sh/secrets' `rotator/targets.json`; the rotator makes, stores and replaces it.

## Alternatives

- **Token for everyone with write access.** Each of them could deploy over any Worker.
- **Remove their write access.** Stops them pushing branches and reviewing, for a deploy concern.
- **Keep deploying by hand.** A step left for a person.

## Consequences

- Others can push branches and open pull requests; a trusted person or the flisk-gel App merges them.
- A new trusted person needs the admin role.
- No workflow can commit to `main` with the built-in token.
