---
status: accepted
---
# A pod that is gone stops costing when Fleet noticed it

## Context

The cost of a pod is its list price for the time it was up (ADR 0009). It ran until the stop time from Fleet, or until now when there was none. A pod its provider ended by itself has no stop time: Fleet marks it `gone` when a call to it answers 404 or 410. Ship went on counting, so the shown cost of a sleeping project grew by $0.13 an hour for a pod that no longer existed.

## Decision

- Fleet's pod list also gives `gone`, the time it noticed. A pod's cost ends at `stopped`, else at `gone`, else now.

## Alternatives

- **End the cost at the 30-minute limit.** A pod whose stop failed can run longer, and the shown cost must stay an upper bound.
- **Let Fleet fill in `stopped`.** Nobody stopped the pod, and people read Fleet's list too.

## Consequences

- The cost stays an upper bound: the provider ended the pod some time before Fleet noticed.
- A pod Fleet only believes has stopped (`likely-stopped`) still counts until now, because it may be running.
- With a Fleet that does not send `gone`, the cost is counted as before.
