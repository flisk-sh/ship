---
status: accepted
---
# A canary checks ship from the outside

## Context

Nothing tested the deployed ship. A broken page script (the template-literal slip behind ship#51) or a dead deploy path was found only when somebody looked.

## Decision

- A GitHub Actions workflow runs every day at 05:43 UTC, with no secrets and no login.
- Daily: ship's page answers, and the static test site (`odykyi/ship-path-hello`) loads.
- Mondays: it visits the sleeping `flisk-sh/hackathon-starter` the way a person would, so ship wakes it (ADR 0014), then signs up and saves a profile. This tests the deploy, the wake and the app's database in one pass.
- A failure opens an issue in this repository; a later pass that succeeds closes it.

## Alternatives

- **Deploy as a signed-in user.** Needs a stored session or token for a person.
- **Check every day.** Each wake runs a pod for about 30 minutes of the free credit, so it is weekly.
- **A Worker cron trigger.** The free plan allows five for the whole account.

## Consequences

- If the test apps are deleted, the canary fails until its addresses are changed.
- Each Monday adds about 6 minutes of runner time (free for a public repository) and about 30 pod minutes.
