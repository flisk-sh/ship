---
status: proposed
---
# Agents may list the deploys of a project and ask to stop it

Stopping was accepted by itself and is built: [0060](0060-an-agent-may-stop-an-app.md). The list of deploys is still proposed.

## In short

- The connectors gateway gets two more actions that Platform already has: `deployment_list` and `project_stop`.
- Stopping waits for the person's yes. Deleting stays on Ship's page.

## Context

ADR 0028 gave the gateway four actions: list, create, deploy and read a deployment. ADR 0043 gave the list of deploys to Platform only, because "nobody asked for it" for agents.

Now somebody does. An agent that looks for the reason of a failure sees only the last deploy, not the one that worked before it. And an agent that started a test app cannot stop it, so the owner has to open Ship.

## Decision

- `connectors` gets `deployment_list` and `project_stop` in `src/service-callers.js`. The routes exist, and so do their checks: the project must belong to the person, and a stop is refused while a deploy runs.
- `why` stays `approved`. The gateway sends `project_stop` only after a yes on account.flisk.si, and the approval line names the project. The list is a read and runs at once.
- A stopped app is not woken by a visit (ADR 0014). To start it again, somebody asks for a deploy.
- No practice tokens for the gateway, as before.

## Alternatives

- **Let agents delete projects too.** It cannot be undone, and it removes saved secrets. A stop is enough to end the cost.
- **Stop without a yes, because it only saves money.** A visitor sees the difference. A text that an agent reads could take a shop offline.
- **Let test apps end by themselves.** They do already: after 30 minutes an app sleeps (ADR 0009). Pages without a machine stay online.

## Consequences

- **`stop` does not take a plain page offline.** Stored pages need no machine and stay live (ADR 0009). The gateway has to say so before it asks for a yes, or the person approves something that changes nothing. Taking such a page offline is Delete, on Ship's page.
- If the gateway's key leaks, somebody could also stop anybody's app until the key is replaced. ADR 0028 said that they could not. The owner can start it again, and no data is lost that a sleep would not lose.
- Sevalla apps are stopped at Sevalla. The answer says so, as on the page.
