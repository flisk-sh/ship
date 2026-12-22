---
status: accepted
---
# Rows keep the person's GitHub id next to the login

## Context

Ship knew a person only by GitHub login name. A login can pass to someone else, who would then get the earlier person's projects, short names and saved keys. Download and delete of a person's data (flisk-sh/connectors ADR 0136) needs a key that does not move.

## Decision

- `projects`, `short_names` and `user_keys` get a nullable `user_id`, the numeric GitHub id (migration 0011).
- A new row stores the session's id.
- An old row is settled by `GET https://api.github.com/users/<login>`, which gives the id that has the login now and when that account was made. A row at least as new as the account gets the id. An older one was someone else's and gets `user_id = 0`, the mark for "not theirs".
- Signing in settles the person's rows that have no id, only when GitHub's id for the login is the signed-in one. GitHub is asked only when there is such a row. Without an answer nothing is claimed and the sign-in goes on.
- A marked row is not found for anyone, in lists, keys, names and service calls too. Nothing wakes or redeploys a marked project. A row with an id that is not the signed-in person's is also not found. A row not looked up yet is matched by login, as before.
- A saved key with another id or the mark is never replaced or removed: ship may still need it to delete a running Sevalla app. The new holder is told to ask Flisk.
- Old rows are also filled once by the Worker: a few logins at a time, on the alarm that already watches repositories. A login GitHub does not know leaves its rows empty. `id_lookups` remembers what was asked. The log names nobody.
- Service calls (ADR 0030) are matched by login. flisk-sh/connectors now has an optional id claim in its tokens; Ship does not read it yet.

## Alternatives

- **One `people(login, github_id)` table.** One id per login cannot tell an earlier holder's rows from the current holder's, which is the case to catch.
- **A cron trigger for the fill.** The free plan allows few per account, and the alarm already runs when someone opens ship.

## Consequences

- A row not looked up yet (GitHub gave no answer) can still be reached by a new holder of its login until it is.
- The age test cannot catch an account that is older than the rows and was renamed to the login later.
- The age test is weak for saved keys: their only time is when they were last saved.
- A new holder of a login cannot save a key for a provider where the earlier holder's key is kept, until Flisk removes it by hand.
- A marked project's static site stays online, and its owner cannot manage it from this login.
- Rows of a person who renamed their account stay under the old login; this change does not move them.
