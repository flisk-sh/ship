---
status: accepted
---
# Pull requests of flisk.sh get previews

The owner chose it on 2026-12-27: flisk.sh next, and only flisk.sh. Another repository needs a new yes.

## In short

- `flisk-sh/website` joins `odykyi/agentic-comparison` in `PREVIEW_REPOS`. Its previews are at `pr-<number>--website-flisk-sh.flisk.sh`.
- The rules and limits of [ADR 0050](0050-previews-of-pull-requests.md) stay as they are.

## Context

Previews work on `odykyi/agentic-comparison` since 2026-12-27. The website is ten times as large, so it was measured first, with Ship's own storage code:

| | Website | Limit for one preview |
| --- | --- | --- |
| Files | 294 | 1,000 |
| Unpacked size | 10.4 MB | 25 MB |
| Stored rows | 7 | none; 100,000 written a day for all our sites |
| Requests for one view of the home page | 34 | none; 100,000 a day for all our sites |

Every file came back unchanged, and every link inside the site had an answer. Its busiest day in December had 19 pull requests.

## Decision

Add `1223529559:flisk-sh/website` to `PREVIEW_REPOS`. The number is GitHub's id of the repository, so a renamed or replaced repository does not inherit the right.

The website builds its previews without the visitor counter, so they do not count as visits to flisk.sh.

## Alternatives

- **All our websites at once.** The daily limits are shared, so one site at a time shows what previews cost.
- **Every repository of `flisk-sh`, without a list.** A new repository would get the right without anybody deciding it.

## Consequences

- A preview lacks what the website's own Worker adds: security headers, and Markdown for agents that ask for it. A change to `workers/apex-headers` can't be judged on a preview.
- One person who reads ten pages of a preview uses up to 340 of the day's 100,000 requests. Previews are not for sending to many people.
- GitHub starts no job for a pull request with a merge conflict, not even when it closes. Such a preview ends by itself, 7 days after the last push.
- To take it back, remove the entry and deploy. The website's comment then says "coming soon".
