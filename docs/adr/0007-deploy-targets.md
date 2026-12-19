---
status: accepted
---
# Deploy targets are modules behind one interface

## Context

A project runs on a Fleet pod (default) or on the owner's Sevalla account. The difference was decided in about 17 places: creating a project (Sevalla needs a saved key), starting a deploy (Sevalla allows one at a time, so two first deploys cannot make two apps), the deploy job (which deploy function), and deleting a project (stop pods, or delete the Sevalla app). Each new place repeated `if (project.target === 'sevalla')`.

## Decision

`src/targets.js` holds one module per target with the same four parts: `canUse(env, login)`, `admit(db, project, deploymentId, now)`, `run(env, { project, deploymentId, login, secrets })` and `remove(env, project, login, opts)`. Routes and the deploy job call `targetOf(project)` and never name a target. A project row without a target is Fleet.

## Alternatives

- **Keep the branches.** Two targets made it bearable; a third (Render, Railway, the user's own server) would add a branch in each of the four places and the deletion rules are easy to miss.
- **A class per target.** The targets hold no state; plain objects are enough and are easier to fake in tests.

## Consequences

- A new target is one module in `TARGETS` (and its name accepted by the page), tested on its own in `test/targets.test.js`.
- Deleting a Sevalla project no longer looks for pods; Sevalla deploys never start one.
- The Durable Object alarm still stops a pod by `pod_id` for any target: only Fleet rows have one.
