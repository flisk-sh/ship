---
status: accepted
---
# The long address names the person who deploys

## Context

The long address was `<repo>-<owner>.app.flisk.si`, with the repository's owner. Many people can deploy one public repository, and everybody deploys the same one when they put Flisk Platform's starter page online. The first person got `platform-flisk-sh`. Everybody after them got `platform-flisk-sh-e480eb`: not a name they can say, and not theirs. Flisk Analytics also refused to count visits for those addresses, because an address that ends in `-flisk-sh` is Flisk's own. Anybody could also take `<repo>-<owner>` of somebody else's repository before its owner deployed it.

## Decision

- A new project's long address is `<repo>-<login>.app.flisk.si`, where the login is the person who deploys. For your own repository that is the same address as before.
- The starter page is `page-<login>.app.flisk.si`.
- A name that is taken still gets six random characters. That now takes the same person twice (two targets), or two logins that read the same after the hyphen.
- Addresses that exist do not change.

This replaces the long-address row of ADR 0018. Short names (ADR 0019) do not change.

## Alternatives

- **Owner first, login only when taken.** Keeps one more case as it was, but the first person to deploy somebody else's repository still takes the owner's name, and the starter page still says `flisk-sh` for one person.
- **Always random characters.** Never collides, and nobody can remember the address.

## Consequences

- A repository of an organization gets the name of the member who deploys it. Flisk Analytics then accepts it, which it did not before.
- Two members who deploy one repository get two readable addresses.
- A project that already has a `-flisk-sh` address keeps it. Its person can delete it in Ship and deploy again for a name of their own.
