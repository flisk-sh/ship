---
status: accepted
---
# Three ways to a short address, and their order

Since 2026-12-26 only the first way, asking for approval, is open. The owner rejected own domains (ADR 0024) and sponsoring (ADR 0023) for now.

## Context

ADR 0018 lets a project have a short address. Giving names out to whoever asks first is too risky on Flisk's own domain. The owner wants three ways, all of them built: ask and be approved, sponsor, or bring an own domain.

## Decision

ICE scores each way by Impact, Confidence and Ease, 1 to 10 each, multiplied. The scores are estimates.

| Order | Way | Address | I | C | E | ICE | ADR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Ask, a Flisk approver decides | `name.flisk.sh` | 7 | 9 | 8 | 504 | 0022 |
| 2 | Own domain | `app.anna.com` | 8 | 7 | 3 | 168 | 0024 |
| 3 | Sponsor $1 for each name | `name.flisk.sh` | 4 | 5 | 6 | 120 | 0023 |

- **Approval** is first: Ship already knows who is signed in, and a person sees every name.
- **Own domain** has the most value and no risk for Flisk's names, but is the most work.
- **Sponsoring** depends on people paying. The sponsor page already takes $1.
- Each way is its own pull request. Until approval works, nobody can get a short name.
- The rules for taken names (0019), reserved names (0020), new Flisk names (0025) and changes (0026) hold for both ways to a `flisk.sh` name.

## Alternatives

- **All three in one pull request.** Hard to review, and the hardest one would hold up the others.
- **Only own domains.** No risk for Flisk's names, but most people with a small project have no domain.

## Consequences

- Three ways to explain on one Share tab.
- The order changes if the scores do. The first real requests will show whether people want this at all.
