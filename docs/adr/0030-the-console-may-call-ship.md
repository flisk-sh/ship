---
status: accepted
---
# The platform may call Ship

## Context

Flisk Platform (flisk-sh/platform) shows a person all Flisk services. Its Deploy button could only open ship.flisk.si, because Ship knows a person by the cookie of its own site. The owner accepted flisk-sh/connectors ADR 0132 on 2026-12-22: the platform may act for a person in a fixed list of actions, starting with Ship.

## Decision

- Ship accepts a service JWT (flisk-sh/connectors ADR 0129) from one caller, `platform`, checked with that caller's public key. The person is the token's `sub`.
- It opens five things: list projects, add a project, deploy, stop, and read a deployment (and since [0037](0043-the-platform-may-list-the-last-deploys.md), the last deploys of a project). The list is in `src/service-callers.js`. On every other route a token is refused, also when a cookie comes with it.
- The routes are the same ones the page uses, so the rules are the same too: a project belongs to the person who added it, one deploy at a time, the person's own free providers.
- A token for a change works once. Used tokens are kept in D1 until they end, 60 seconds.
- `GET /fs1/check` tells flisk-sh/secrets whether Ship knows a new key. It gives nothing else.

## Alternatives

- **A separate set of routes for services.** Two copies of the ownership checks could drift apart.
- **The platform sends the person's Ship cookie.** It cannot read it, and it should not.
- **Wait for the gateway (draft ADR 0028).** The gateway is for models, where each change waits for a yes. A person who just pressed Deploy gave that yes. Both can exist: 0028 would add a second caller to the same list.

## Consequences

- If the platform's key leaks, someone could add, deploy and stop projects as any Ship user until the key is replaced. They could not read or change settings and keys, or delete a project.
- Removing `platform` from the list, or its public key, cuts the platform off at once.
