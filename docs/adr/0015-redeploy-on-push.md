---
status: accepted
---
# A push redeploys a running app

## Context

A live app stayed on the code it was deployed with until its owner pressed Redeploy.

## Decision

- Every 2 minutes a Durable Object alarm compares each live Fleet project's deployed commit with the repository's `HEAD`, read over the git protocol.
- A difference starts a deploy. The old pod serves until the new one is live; if the new one fails, the old one stays and that commit is not tried again.
- At most 10 push deploys per project in a day. Sleeping and stopped apps are not redeployed: a wake clones the newest code.
- The watcher stops when nothing is live, and any visit to Ship or new deploy starts it again.

## Alternatives

- **A GitHub webhook or App.** The owner of every repository would have to install it.
- **A cron trigger.** The free plan allows five for the whole account.
- **A GitHub Actions schedule.** Runs hours late.

## Consequences

- A push shows up after a few minutes, not at once.
- Every push deploy gives the app another 30 minutes of running on the owner's free credit.
- Only public repositories are watched, as only those can be deployed.
