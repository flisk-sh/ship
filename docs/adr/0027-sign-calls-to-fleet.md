---
status: accepted
---
# Ship signs its calls to Fleet

## Context

Ship called Fleet with one shared secret that never expired and worked for any person and any action. flisk-sh/connectors ADR 0126 and 0127 replace such secrets with a signed token for one service, one person and one action, valid for 60 seconds.

## Decision

- `fleetClient` signs each call with ship's own key, `FS1_KEY_<time>`. flisk-sh/secrets makes and replaces the key (its ADR 0033).
- The token says why ship calls:
  - `person`: somebody uses ship. This includes waking a sleeping app when its link is opened (ADR 0014) and deploying again after a push (ADR 0015). Nobody presses Deploy then, but the owner made that app on ship and these are part of it.
  - `cleanup`: ship stops a pod by itself, because its time is up or its deploy hung. Fleet lets a cleanup only stop pods.
- Without a key, ship uses the shared secret as before. That path goes when the secret is removed from Fleet.
- Changed on 2026-12-22: the token is a standard JWT, signed with `jose` (flisk-sh/connectors ADR 0129). At first it was Flisk's own `fs1` format. `jose` is ship's only dependency.

## Alternatives

- **Go through the connectors gateway.** Every change there waits for a person's yes, and one deploy runs many commands.
- **Fall back to the shared secret when Fleet refuses a token.** It would hide a broken key.

## Consequences

- A leaked token is worth little: 60 seconds, one action, and once only for anything that is not a read.
- If Fleet refuses ship's key, deploys fail until the key is replaced or this change is reverted.
- `src/service-jwt.js` is a copy from flisk-sh/connectors, and CI fails when it differs.
