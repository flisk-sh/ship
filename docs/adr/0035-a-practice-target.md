# 0035. A practice target: the steps of a deploy, and nothing started

Status: Accepted (2026-12-24). Lane B3 of [flisk-sh/connectors ADR 0151](https://github.com/flisk-sh/connectors/blob/main/docs/adr/0151-one-project-a-practice-account-and-switching.md). Uses the practice token of connectors ADR 0129.

## In short

- Ship cannot deploy to Fleet's demo provider (ship's provider list leaves it out, Fleet's demo pod only echoes and has no public address, and ship never sends the demo key). So practice in Ship is its own target, `practice`, that **starts nothing**.
- It shows the steps of a deploy: a project row, a deployment row, a log that fills in over 12 seconds, and at the end an address under `.invalid`, which can never resolve.
- No Fleet call, no Sevalla, no GitHub write, no public route, no cost.

## Decision

1. **Who.** Only a practice token of `platform` (its caller-list entry has `practice: [...]` for list, create, deploy, stop and read a deploy). A practice token reaches `src/practice.js` and nothing else. Every other route answers 404 or 401. An ordinary token never gets there.
2. **Rows.** In the same tables, under the owner `practice:<practice id>` in `user_login`, with `user_id` 0 (nobody's: the fill that asks GitHub who owns a login skips it, and no ordinary query matches it), target `practice`, no slug (so no host name reaches it) and `practice_used`. A session holds 10 projects and 30 deploys.
3. **Not an ordinary target.** `practice` is not in `TARGETS` or `TARGET_NAMES`: nobody can ask for it on `POST /api/projects`. `targetOf` answers it for a practice row, with the same five answers as the others.
4. **The steps** are written when the deploy is read, from the time since it started. There is no job, no Durable Object and no alarm.
5. **The sweep.** Every practice call first deletes practice rows that nothing used for 7 days. No cron.
6. **Delete my data and Download** do not change: they find rows by the person's GitHub id, and practice rows have none.

## Not decided here

- Platform's end alarm telling Ship to delete a session's rows at once (connectors ADR 0151 says "end alarm plus a sweep"). The sweep is here. The call needs a `practice_end` action on this caller list and a call from Platform. Until then rows of a Learn session (24 hours) stay up to 7 days. They hold nothing and cost nothing.
