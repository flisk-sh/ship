---
status: accepted
---
# Rows keep the person's GitHub id next to the login

## Context

Ship knew a person only by GitHub login name. A login can pass to someone else, who would then get the earlier person's projects, short names and saved keys. Download and delete of a person's data (flisk-sh/connectors ADR 0136) needs a key that does not move.

## Decision

- `projects`, `short_names` and `user_keys` get a nullable `user_id`, the numeric GitHub id (migration 0011).
- A new row stores the session's id. Signing in fills the person's rows that have none.
- A row with an id that is not the signed-in person's is treated as not found. A row without one is matched by login, as before.
- Old rows are filled once by the Worker: a few logins at a time, on the alarm that already watches repositories. `GET https://api.github.com/users/<login>` gives the id and when the account was made. A row older than the account was someone else's and stays empty, as does a 404. `id_lookups` remembers what was asked. The log names nobody.
- Service calls (ADR 0030) carry only the login, so they are matched by login until flisk-sh/connectors adds the id to its tokens.

## Alternatives

- **One `people(login, github_id)` table.** One id per login cannot tell an earlier holder's rows from the current holder's, which is the case to catch.
- **A cron trigger for the fill.** The free plan allows few per account, and the alarm already runs when someone opens ship.

## Consequences

- A row without an id can still be reached by a new holder of its login.
- The age test is weak for saved keys: their only time is when they were last saved.
- A person who takes over a login and saves a key replaces the earlier holder's saved key for that provider, as there is one place per login.
- Rows of a person who renamed their account stay under the old login; this change does not move them.
