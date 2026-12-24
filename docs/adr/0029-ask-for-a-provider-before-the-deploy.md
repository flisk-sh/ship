---
status: accepted
---
# Ship asks for a provider before the deploy, not in its log

## Context

A pod starts only on the person's own free providers (ADR 0010). A new person has none. Ship accepted their first deploy anyway, and it failed with "no free provider to run on" in the log. The Providers screen was behind a small button that nothing pointed to.

The page also asked for every project each 30 seconds, hidden tabs included, and for a running deploy each 2 seconds. Each project list costs a request at Ship and one at Fleet. All Flisk sites share one free limit of 100,000 requests a day, and Ship was down for it on 2026-12-21.

## Decision

- A target answers one more question, `ready`: could a deploy the person asks for now work? The deploy route asks it before it queues anything. Without a usable provider it answers 409 with `needs: "provider"`.
- The page then opens the Providers screen with one recommended provider and the steps. Connecting it goes on with the deploy the person already pressed.
- The recommended one is Upstash. It is the only provider Ship's build steps have run on, and its free plan renews each month.
- Waking and push deploys do not ask `ready`. Nobody is there to answer, and `run` still refuses to start without a provider.
- A hidden tab asks for nothing. A visible one asks every minute while something runs, otherwise every 5 minutes. A deploy is followed every 3 seconds for a minute, then every 8.

## Alternatives

- **Put the check in `canUse`.** Waking and push deploys use it too, so each would cost one more Fleet request.
- **Let Ship pay for a first pod.** The best first try, but it costs money and invites abuse.

## Consequences

- Each deploy a person starts costs one more Fleet request.
- When Fleet does not answer, the deploy is refused at once instead of failing later.
- A static site also needs a provider, because a pod builds it.
- A change made elsewhere can take up to 5 minutes to show in an open tab.
