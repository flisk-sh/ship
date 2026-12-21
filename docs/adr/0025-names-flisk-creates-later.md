---
status: proposed
---
# New Flisk names win over short names

## Context

Flisk creates repositories all the time: 34 in the 30 days to 2026-12-21, up to 8 in one day, with plain names such as `maps`, `games`, `ads`, `videos` and `translate`. Each may become `<name>.flisk.si`. The reserved list (ADR 0020) is renewed only by a deploy, about once a day.

Two things can go wrong:

1. Flisk creates `chips` in the morning. At noon somebody takes `chips.flisk.sh`, and visitors think it is Flisk's.
2. Somebody has `chips.flisk.sh`. Later Flisk wants to create `chips`.

## Decision

**1. Flisk was first: check at that moment.** When a name is asked for, approved or taken with a sponsorship, Ship asks:

- GitHub: is there a repository `flisk-sh/<name>`?
- DNS: does `<name>.flisk.si` exist? (With the wildcard record every `flisk.sh` name exists, so sites there come from the reserved list.)

Yes to any means refused. No answer means "try again in a minute", never a free name. The lookalike rules of ADR 0020 use the same names.

**2. The person was first: Flisk may take it back.**

- Before asking, the person reads: "Flisk can take this name back with 30 days' notice if it needs it."
- Each time an approver opens the Requests page, Ship compares the names in use with Flisk's repositories and reserved names, and marks each clash.
- An approver decides: let the person keep it, or take it back. Taking back starts the 30 days, shows the person a notice, and offers `<name>-<login>` without a new request. The old address then sends visitors to the new one for 30 more days.
- Nothing is taken back without an approver.

## Alternatives

- **Only names with the person's login, such as `chips-anna`.** No clash is possible, but it is not the plain name people ask for.
- **A second domain only for people.** The cleanest separation, but a domain to buy and trust to build. Worth doing if clashes become common.
- **Reserve every ordinary word.** Nobody can list them all, and few good names would be left.

## Consequences

- Private repositories cannot be seen with Ship's public GitHub token. They are caught when they get an address, or by the approver.
- Between a new repository and the approver's decision, both `chips.flisk.si` and somebody else's `chips.flisk.sh` can be online.
- If GitHub or DNS is down, nobody can get a name.
