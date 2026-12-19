---
status: accepted
---
# App kinds are modules behind one interface; pod commands go through one Pod module

## Context

`deploy()` built every kind of app (Jekyll, Node, `flisk up`) inline: about 17 shell-string builders, three copies of "start a background job and poll it", and the same exit-code, error-message and stop-the-pod handling repeated per step. Adding the Node kind (ADR 0001) meant editing the middle of a 240-line function, and its tests could only check text inside command strings.

## Decision

- `src/pod.js` is the only place that talks to one pod during a deploy: `step` (a command that must succeed, failing as "<what> failed: <output>"), `read` (stdout), `job` (background job with polling: "failed to start", "did not finish in time", "failed: <log>"), `stop` (twice, as before). It also owns the pod's layout: `APP_DIR`, `ENV_FILE`, `PORT`, `PATH_EXPORT`.
- `src/app-kinds.js` holds one adapter per kind with the same interface, `run(ctx)` → `{ startup }` (deploy waits for the port, shares it, keeps it as the wake-up command) or `{ url }` (finished elsewhere, the pod is stopped). `detectKind` picks one from a single command; anything unknown is `flisk up`.
- `deploy()` only orders the steps: pod, clone, secrets, kind, health, share.

## Alternatives

- **Keep the branches in `deploy()`.** Fine for two kinds; the third already made the function hard to read, and every new kind (Python, Go, a Dockerfile) would grow it again.
- **One file per kind.** Each is 10–25 lines; one module keeps the detection command next to the kinds it names.

## Consequences

- A new kind is an adapter in `KINDS` plus a branch in `siteKindCommand`, tested with a fake Pod (`test/app-kinds.test.js`) without a fake Fleet.
- The old command exports stay re-exported from `deploy.js`, and the existing deploy tests ran unchanged against the new code.
- Error messages are now built in one place, so they follow one pattern; the secrets step keeps its own wording.
