---
status: accepted
---
# An agent may stop an app after the person's yes

Accepted on 2026-12-31 as part of [ADR 0178 of flisk-sh/connectors](https://github.com/flisk-sh/connectors/blob/main/docs/adr/0178-an-agent-reads-apart-and-reaches-business-and-pages.md), and built that day (#185). This page was written on 2027-01-02, because the code already named it.

## Context

ADR 0053 proposed two more actions for agents: the list of deploys, and stop. An agent that started a test app could not stop it, so the owner had to open Ship.

## Decision

- The connectors gateway gets `project_stop` in `src/service-callers.js`. The route and its checks are the ones of the page: the project must belong to the person, and a stop is refused while a deploy runs.
- The gateway asks the person first, on account.flisk.si. **Ship cannot check that yes, it believes the gateway**, as it does for a deploy (ADR 0028).
- The person approves a repository, not an id. With several projects of one repository the agent has to name the folder.
- The list of deploys stays proposed in ADR 0053. Deleting stays on Ship's page.

## Alternatives

- **Stop without a yes, because it only saves money.** A text that an agent reads could take a shop offline.
- **Let agents delete too.** It cannot be undone, and it removes saved secrets.

## Consequences

- If the gateway's key leaks, somebody could stop anybody's app until the key is replaced. The owner can deploy it again.
- Data that the app keeps on its computer is lost at a stop, and the approval says so.
- A site without a server stays online after a stop, and the approval says that too.
