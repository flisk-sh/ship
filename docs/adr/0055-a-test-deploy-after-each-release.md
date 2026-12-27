---
status: proposed
---
# After a release, Ship deploys a test page by itself

## In short

- When a new version of Ship goes live, a job on GitHub asks it to deploy one fixed test page and looks at the result.
- Today only a signed-in person can start a deploy, so a new version stays untried until somebody opens Ship.

## Context

The canary (ADR 0017) visits Ship from the outside. Once a week it wakes a sleeping app, which is a whole deploy of an app with a server. Every day it opens a page that was deployed long ago. It does not start a deploy from the button's route, because that "needs a stored session or token for a person".

The versions of 2026-12-26 were therefore tried by the owner by hand, a day later, after three attempts to reach their computer.

Since then two things are new. Plain pages need no machine and no provider (ADR 0047). And Ship can check the token that GitHub signs for a job, which it does for previews (ADR 0050). So a job can prove who it is without a stored key.

## Decision

- `POST /api/canary` starts a deploy of **one repository, fixed in the code**, with one HTML page in it. `GET /api/canary` answers the state of the last one, and its log.
- **Who:** only a token that GitHub signed for `flisk-sh/ship`, on `main`, for the workflow file of the canary, with Ship as the audience. The request has no other input: it cannot name a repository, a folder or a person.
- **The same path as a person's deploy**, from the question if it could work to the stored files. The rows belong to an owner that is nobody's account, as practice rows do (ADR 0035), so no person's list shows them. Fleet is never asked.
- **The job** runs after each deploy of Ship to `main`. It starts the test, waits up to 3 minutes and opens the page. The page must show the commit of the test repository. A failure opens an issue, as the canary does today.
- **One at a time, and at most 20 a day**, so that a busy day does not use up the free storage limit that all Flisk sites share.
- The weekly wake stays the test of an app with a server.

## Alternatives

- **A test account at GitHub, signed in like a person.** It would test the sign-in too. But it needs a stored session, and that is a key to a real account.
- **The agent deploys through the connector.** It works once flisk-sh/connectors ADR 0165 exists, but each test waits for a person's yes.
- **Roll back when the test fails.** Not now. First see for a month how often it fails without a reason.
- **An app with a server after each release.** It would use somebody's credit at a provider for each release.

## Consequences

- A broken deploy path is found minutes after a release, not when a person tries it.
- It does not test the sign-in, the page's buttons, or a deploy that needs a machine.
- One more public route. A stranger's request is refused before anything is read from the database.
- To measure before it is built: how many rows one such deploy writes.
- To choose before it is built: the test repository, in `flisk-sh`.
