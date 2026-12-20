---
status: accepted
---
# Generated provider facts list only what differs from the defaults

## Context

`src/fleet-providers.generated.js` wrote every field of every provider on its own line, mostly the same values over and over, and the duplication gate on new code failed. The same gate asked for an explicit compare function on the three sorts of secret names.

## Decision

- `src/provider-facts.js` holds the shape and the defaults of a provider and of a key field. The generator writes one line per provider with only what differs from them.
- Secret names are sorted with `byName` (`src/secrets.js`), which keeps the code-unit order a bare `sort()` gives.

## Alternatives

- **Write the facts as JSON.** The checker does not read JSON for duplication, so it hides the repetition instead of removing it.
- **Exclude the generated file.** Weakens the gate.
- **`localeCompare` for names.** Changes the order in logs (`A_B` moves before `AB`) for no gain.

## Consequences

- `FACTS` has the same values as before.
- A new fact needs a default in `src/provider-facts.js`.
