---
status: proposed
---
# Plain HTML pages go online as they are

## Context

The simplest thing a person can have is a folder with an `index.html`. Ship refused it with "nothing to run", because it looks for a `package.json`.

## Decision

- When nothing else is found (ADR 0016, 0036, 0039) and there is an `index.html` in the root, `public/` or `docs/`, that folder goes online as a static site. It is stored on Ship and does not sleep.
- Hidden files, links to other files and `node_modules` stay behind. `.well-known` goes along.
- It does not apply when it would put half an app online: when the repo has a server in another language or a Dockerfile, a `package.json` with dependencies but no start script, an app folder with a `package.json`, or when the page loads TypeScript or JSX, which a browser cannot run.

## Alternatives

- **Read the files in Ship's own Worker, without a pod.** A person would need no provider at all, and it would take seconds. It needs its own limits for size and time in the Worker. Worth doing next.
- **Ask for a `package.json` with a build script.** Work for nothing.

## Consequences

- A pod still starts, to clone and send the files, so the person still connects a provider first.
- Other files in that folder, such as the README, are public too. They already are on GitHub.
