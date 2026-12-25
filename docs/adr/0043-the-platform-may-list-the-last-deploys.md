---
status: accepted
---
# The platform may list the last deploys of a project

## In short

- Flisk Platform shows the last 10 deploys of a project on its own Deploy screen, so a person does not have to change websites to see them.
- Ship gets one new read, `GET /api/projects/{id}/deployments`, and the platform gets one new action for it, `deployment_list`.
- The list has the time, the state, the commit, the reason of a failure, and if a push or a visit started it. It has no log.

## Context

The owner approved one menu in Flisk Platform (flisk-sh/platform ADR 0017). The approved design has a list of earlier deploys. Ship tells the platform only the last deploy of a project, so that screen links to Ship. ADR 0030 allows five actions, and none of them gives a list.

## Decision

1. The route checks the owner of the project as the others do, and answers "not found" for everybody else's.
2. Only the platform may use the action, for a person who opened the screen (`why: person`). The connectors gateway does not get it: nobody asked for it there.
3. A practice session has the same action on its own rows, as with the other five (ADR 0035).
4. The log is read one deploy at a time, with `deployment_read`, and only when a person opens it.
5. 10 deploys. Nobody has asked for more, and the rows stay in Ship.

## Alternatives

- **Put the list in `GET /api/projects`.** No new action. Every page that needs one status would read up to 10 rows for each project.
- **Let the platform remember the deploys it started.** It would miss those that Ship starts after a push, and keep a copy that goes stale.

## Consequences

- If the platform's key leaks, someone could also read when a person deployed, which commit, and why a deploy failed, until the key is replaced. Logs of a known deploy could be read before this too; now their ids can be found.
- A Ship that does not have this yet refuses the action, so it goes live before the platform uses it.
