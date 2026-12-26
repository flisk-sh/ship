---
status: accepted
---
# Plain HTML pages need no machine

ADR 0038 named this as the next step. The project's coordinator asked for it on 2026-12-26. It goes live only with the owner's yes.

## Context

A folder with an `index.html` goes online as it is (ADR 0038). Ship still started a machine for it, only to clone the repository and send the files back. So a person had to open an account at a provider and paste a key, for the simplest site there is.

## Decision

- Before each deploy Ship reads the public repository's archive from GitHub itself: one request for the newest commit, one for the files. No account and no GitHub API limit is involved.
- When the repository is nothing but pages, Ship stores the files and the site is live. No machine starts and no provider is needed.
- Ship says "only pages" when a machine would say so too (`src/find-app.js`), and in no other case. Reading stops at the first file that means more, such as a `package.json` with a start script. Then the deploy goes on as before.
- The question "is a provider missing?" comes after "are these only pages?". That holds for the page, for agents and for `flisk ship`, because they ask the same route (ADR 0041).
- The archive is unpacked in the deploy's Durable Object. A plain request has too little computing time on the free plan.

## Limits

- At most 25 MB unpacked and 3000 files. A larger repository uses a machine, as today.
- A private repository uses a machine, as today (ADR 0045).
- When `.gitattributes` tells GitHub to leave files out of an archive, a machine clones instead.

## Alternatives

- **GitHub's API, file by file.** 60 requests an hour without an account, or Ship's own token for strangers' deploys.
- **Ask the person whether it is a plain site.** They may not know, and the files say it.

## Consequences

- Every deploy of a public repository costs up to two more requests to GitHub, and a few more seconds at most.
- The rules for "only pages" exist twice, for a machine and here. The tests give both the same repositories and compare the answers.
