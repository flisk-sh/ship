---
status: proposed
---
# The connectors gateway may call Ship

## Context

Ship's API knows a person only by the session cookie of ship.flisk.si. The Flisk CLI and agents have no cookie. flisk-sh/connectors ADR 0130 adds a `ship` connector for them, and its ADR 0129 says how one Flisk service proves itself to another: a JWT for one service, one person and one action, valid for 60 seconds.

## Decision

- Ship accepts a service JWT from one caller, `connectors`, checked with that caller's public key. The person is the token's `sub`.
- It opens three things only: list projects, read a deployment, and deploy a repository. Every other route still needs the cookie.
- Deploying a repository is one new call. It finds or creates the project, then starts the deployment, with the same checks as the page: a public repository, the person's own free providers, and one deploy at a time.
- Ship accepts a deploy only when the token says `why: approved`, and each deploy token only once.
- The cookie and the JWT end in the same functions, so the rules cannot drift apart.

## Alternatives

- **Ship makes its own API keys.** One more kind of key to store, limit and revoke.
- **Accept the cookie from the CLI.** It would mean copying a browser session onto disk, with every right the person has.

## Consequences

- If the gateway's key leaks, someone could deploy as any Ship user until the key is replaced. They still could not read secrets, delete projects or change provider keys.
- Fleet changes first: Ship passes `why: approved` on, and Fleet's caller list (`src/service-callers.js`) allows Ship only `person` and `cleanup` today.
- What Ship can do does not change: public repositories only, and a pod stops after 30 minutes and wakes with an empty database (ADR 0009, 0014).
