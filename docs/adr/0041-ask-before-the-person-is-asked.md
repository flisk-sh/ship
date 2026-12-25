---
status: proposed
---
# Ship says whether a deploy could work before the person approves it

## Context

Agents and `flisk ship` ask for a deploy through connectors.flisk.si, and the person approves it on account.flisk.si. Only after that yes did Ship look for a provider. A new person has none, so their first yes always led to a refusal. A private or misspelled repository was noticed even later: a machine started, and git failed on it.

## Decision

- `GET /api/projects?deploy=owner/name` answers the list as before, plus `deploy`: `null`, or `{ error, needs }` with `needs` `provider` or `repo`.
- It asks what the deploy route asks: is there a provider for this project, and does GitHub show the repository without an account. The deploy route now asks both before it starts a machine.
- When Fleet or GitHub gives no answer, it says nothing. The deploy asks again.
- The connector asks this before it stores the request, so the person is not asked for a yes that leads nowhere (flisk-sh/connectors ADR 0158).

## Alternatives

- **A new action in the caller list.** It would give the gateway a new right for something it may already read (ADR 0028).
- **Let the gateway ask Fleet and GitHub itself.** Ship's rules would live in two places.

## Consequences

- No caller gets a new right: the question is part of `project_list` and changes nothing.
- It says whether the person has a usable provider, but not which one.
- One more request at Fleet and one at GitHub for each deploy an agent asks for.
