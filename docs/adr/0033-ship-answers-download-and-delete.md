---
status: accepted
---
# Ship answers download and delete for account.flisk.si

## Context

A person downloads or deletes everything Flisk keeps about them on one page of account.flisk.si (flisk-sh/connectors ADR 0136, accepted). Account asks each service with `GET` and `DELETE /person-data`. Ship keeps projects, deployments, stored sites, app secrets, short names and saved keys, and its projects cost money while they run.

## Decision

- The two calls follow the shared file `src/person-data.js` (source: flisk-sh/gel). Only `account` may make them, for one person and one action. The platform still cannot delete (ADR 0030).
- Rows are found by GitHub id only. Old rows under the login are settled first (ADR 0032). If GitHub gives no answer, the call fails and says so.
- Delete goes in this order: stop every pod and delete every Sevalla app, then delete the rows, which also takes stored sites offline. If one stop fails, nothing is deleted. While a deploy runs the answer is `in_progress` and nothing is deleted.
- A short name in use is held for 30 days as after any project deletion, but the row no longer says whose it was. A blocked name stays blocked, also without a person.
- The answer lists what stays: held names with their date, the person's own key at Sevalla, and backups.
- The download has the names of secrets and keys, never values. It leaves out deploy logs, because an app can print a secret, and the files of stored sites. It says so.
- People deleted in the last hour are counted in `service_tokens`, as `person:<id>` with an end time. More than 20 are refused.

## Alternatives

- **Delete project by project.** A pod that cannot be stopped would leave half of the projects gone and the person unsure which.
- **Free the short names at once.** Someone could take the name on the same day and look like the person who left.
- **A new table for the count.** It needs a migration for a number that lives one hour.

## Consequences

- A pod or Sevalla app that cannot be stopped blocks the whole deletion until it can. The person sees that ship is not done.
- The former owner of a held name cannot get it back early: ship no longer knows it was theirs.
