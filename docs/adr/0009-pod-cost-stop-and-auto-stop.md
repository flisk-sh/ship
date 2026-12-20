---
status: accepted
---
# Ship shows what pods cost, can stop them, and stops them by itself

## Context

A deployed server app keeps a Fleet pod running on the person's own provider key until something stops it. The page showed a status and a link: no price, no running time, no way to stop or delete. Two deploys of the same project could run at once and leave a second pod nobody saw. The owner's rule is that running a demo must not cost them anything.

## Decision

- `GET /api/projects` (`src/overview.js`) lists a person's projects with the pod behind each: provider, size, list price, start and stop times from Fleet, the most it can have cost (list price for the whole time up), and when it will be stopped.
- `POST /api/projects/:id/stop` stops every pod of a project and keeps the project. Static sites stored on ship stay live. The page also offers Start and Delete.
- A live pod is stopped `PODS_STOP_AFTER_MINUTES` (30) after its deploy, by the deploy job's alarm. An unconfirmed stop is retried every 5 minutes. `0` turns it off.
- One deploy per project at a time, for every target, and one project per person, repo and target: adding a repo again answers the project that exists.

## Alternatives

- **Sleep idle pods and wake them on a request.** Better for visitors, but Fleet has no sleep call; Upstash pauses idle boxes itself on its own plans.
- **Cap spend per month.** Ship does not see the provider's bill, only list prices and times.
- **Only show the cost.** Leaves the pod running until somebody remembers.

## Consequences

- A deployed server app goes offline after 30 minutes; "Start" deploys it again, with an empty database.
- The shown cost is an upper bound: Upstash bills active CPU only, and its free plan charges nothing.
- Pods deployed before this change have no alarm.
