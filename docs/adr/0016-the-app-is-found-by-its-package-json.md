---
status: accepted
---
# The app is found by its package.json, also in a Flisk project

## Context

A repo with `.flisk/project.json` went to `flisk up`, which needs Docker and Tilt. A pod has neither, so every such deploy failed (ADR 0001).

## Decision

- Ship looks at the root `package.json`, then at `services/*/*/package.json`.
- The first one with a `start` script is built and started. Otherwise the first one with a `build` script and an `index.html` is built and published as a static site.
- `flisk up` stays only for a repo where neither exists.

## Alternatives

- **Install Docker and Tilt on the pod.** Slow, and the free pods do not allow Docker.
- **Run every service of a Flisk project.** A pod shares one port; a project with several apps needs routing that ship does not have.

## Consequences

- A Flisk project with several services gets one of them.
- Its local stacks (proxy, database containers) do not run; a database comes from the `DATABASE_URL` rules.
