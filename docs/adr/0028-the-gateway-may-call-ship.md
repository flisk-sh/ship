---
status: proposed
---
# The connectors gateway may call Ship

## Context

The Flisk CLI and agents cannot use Ship: they have no cookie of ship.flisk.si. flisk-sh/connectors ADR 0130 (proposed) adds a `ship` connector for them. In that gateway a read is immediate, and a change waits until the person approves it.

ADR 0030 built Ship's side for the platform: a caller list in `src/service-callers.js`, tokens for one person and one action, and a change token that works once. This ADR adds a second caller to that list.

## Decision

- Ship accepts a service JWT from `connectors`, for four actions: `project_list`, `project_create`, `project_deploy` and `deployment_read`. They are routes the platform already uses, so there is no new route.
- The caller's `why` list is `approved` only. The gateway sends it for a read too, as it does to Fleet and Analytics.
- The gateway's one `deploy` action makes two calls, each with its own token: `POST /api/projects` with the repository, which finds or creates the project, then `POST /api/projects/<id>/deploy`. The person approves once, for the repository.
- The gateway sends the person's GitHub id (`sub_id`), so someone who takes over an old GitHub name does not reach its projects (ADR 0032).
- Ship's calls to Fleet stay `why: person`. A deploy after a push or a visit already runs that way without a new press. Ship's log keeps who called, for whom, and that it was `approved`.
- No stop, no practice tokens, no settings, keys or names. They stay on Ship's page.

## Alternatives

- **One new route that creates and deploys.** One call less, but a second way to deploy beside the page's.
- **Pass `why: approved` on to Fleet.** Fleet would have to allow it for Ship first, and every step of the deploy job would have to carry it. Fleet treats both the same, so only its log would change.
- **Ship makes its own API keys.** One more kind of key to store, limit and revoke.
- **Accept the cookie from the CLI.** It would mean copying a browser session onto disk, with every right the person has.

## Consequences

- If the gateway's key leaks, someone could add and deploy projects as any Ship user, and read their deploy logs, until the key is replaced. They could not stop or delete projects, or read or change settings and keys.
- Ship cannot check that a person approved. It believes the gateway, as Fleet does.
- If the second call fails, a project without a deploy stays in the list. Trying again finds the same project.
- Approving a deploy also accepts later ones: a push to a live project deploys it again (ADR 0015). The gateway's approval page has to say so.
- Order of work: flisk-sh/secrets gives Ship the public key of `connectors`, Ship adds the caller, then connectors adds the connector. Fleet does not change.
- Removing `connectors` from the list, or its public key, cuts the gateway off at once.
