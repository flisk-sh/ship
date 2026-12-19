---
status: accepted
---
# The app.flisk.si proxy double-encodes [ and ] for Upstash pods

## Context

Upstash Box public URLs (`*.box.upstash.dev`) answer 404 for any path containing `[` or `]`, encoded or not, while the pod itself serves it. Every Next.js dynamic route ships its code from such a path (`/_next/static/chunks/app/[username]/...`), so Githolo's profile page crashed with `ChunkLoadError` after a name was submitted. The edge decodes a path once: `%255B` reaches the pod as `%5B`, which Next.js serves.

## Decision

`proxyToPod` (`src/domain.js`) rewrites `[`, `]`, `%5B` and `%5D` in the path to `%255B` / `%255D` when the pod's URL is an Upstash host. Visitors keep using `<slug>.app.flisk.si`; nothing changes in the app.

## Alternatives

- **Rewrite the app's build** (no brackets in chunk names). Framework-specific and changes the user's repo.
- **Report it to Upstash and wait.** Still worth doing, but deployed sites are broken until then.
- **Serve `/_next/static` from ship.** Would need ship to copy every build's static files, like the Jekyll upload; larger than the bug.

## Consequences

- Only the app.flisk.si name works for such apps; the raw `*.box.upstash.dev` link that the Share tab also shows still 404s on these paths.
- If Upstash fixes its edge, `%255B` would reach the pod as `%255B` and break. The test in `test/domain.test.js` describes the current edge; re-check when it changes.
