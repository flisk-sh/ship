---
status: accepted
---
# A live deploy stops the project's older pods

## Context

A redeploy makes a new pod and the public name follows the newest live deploy, but the old pod kept running and billing ($0.10 an hour each). Githolo's first pod was still up after its redeploy.

## Decision

After a successful Fleet deploy, the deploy job stops every other pod of the same project whose row is `live`, and marks those rows `replaced` (`retireOldPods` in `src/deploy.js`).

## Alternatives

- **Keep old pods for rollback.** Ship has no rollback, and the cleanup cron the README lists was never built, so nothing would ever stop them.
- **Stop the old pod before the new deploy.** Leaves the site down for the whole build (about two minutes) and gone if the build fails.

## Consequences

- A failed redeploy leaves the old pod live and serving, as before.
- Rows from before this change can still say `live` for pods that are gone; the public name only uses the newest one.
