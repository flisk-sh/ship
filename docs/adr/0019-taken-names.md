---
status: accepted
---
# A taken name is refused, with free ones suggested

## Context

Anyone may deploy any public repository. `odykyi` deployed `ak-lmn/githolo` first and got `githolo-ak-lmn`. When `ak-lmn` deployed their own repository the name was gone, and Ship silently added `-e480eb`. Short names (ADR 0018) have no owner in them, so two people will want the same one more often.

## Decision

- First come, first served. A short name belongs to one project until its owner changes it, removes it or deletes the project; then it is free at once. The database enforces this with a unique index, so two people asking at the same moment cannot both get it.
- Asking for a taken name answers "taken" and up to three names that are free now: the name with the repository owner, with the person's login, then `-app`, `-site`, `-2`, `-3`. One click takes a suggestion.
- The Share tab offers free names before the person types anything, the repository's own name first.
- If the person's own other project holds the name, Ship says which one.
- Names have 3 to 40 lower-case letters, digits and single hyphens. Names Flisk uses or could be mistaken for (`www`, `mcp`, `login`, `install`, anything with `flisk`) are reserved.
- One short name per project, and 5 per person.
- Long names stay automatic, with random letters when taken.

## Alternatives

- **The repository's owner may take the name from whoever has it.** Fairer to authors, but a live link would start showing another app.
- **Add random letters silently, as for long names.** That is what the person complained about.
- **Say who holds the name.** Not needed to pick another one.

## Consequences

- Somebody can deploy another person's repository and hold its plain name. A maintainer has to free it by hand.
- A freed name can go to somebody else, so an old short link may later show another app.
- A name stays held while its app is asleep or stopped.
- A suggestion can be taken between showing it and the click; the person then gets new ones.
