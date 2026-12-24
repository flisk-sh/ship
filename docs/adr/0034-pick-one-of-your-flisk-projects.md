---
status: accepted
---
# Pick one of your Flisk projects

## Context

flisk-sh/connectors ADR 0151 (accepted 2026-12-24) keeps a person's project once, in Flisk Platform, and lets Ship and Analytics offer it next to their own field. Ship starts. Platform answers `project_list` and `project_add` to a signed call from `ship` (flisk-sh/platform ADR 0010, flisk-sh/secrets key pair).

## Decision

- **A pick next to the repository field.** "Pick one of your Flisk projects" lists the person's projects that have a repository. Picking only fills the field. The list is asked once when the page opens after sign-in, waits 2 seconds, is kept for 60 seconds in the Worker, and on any failure (no binding, no key, no GitHub id, no answer, a bad answer) the page shows its ordinary field. A save never asks the platform and never waits for it: a picked project is written only if the list the page asked for when it opened has it.
- **Without a key Ship sends nothing** and works as before. `src/platform.js` is the only code that calls; it signs with `FS1_KEY_<time>` as `ship` for one person and one action, with the GitHub id in `sub_id` (0129, 0136).
- **An empty column.** `projects.project_id` (migration 0012). Nothing copies into it and nothing needs it.
- **An exact soft match.** A Ship project says "This is your Flisk project X" when exactly one Flisk project has an equal repository, ignoring case. Two matches or none: nothing is said.
- **The pointer is written only by a press**: "Link" on that line, or a project picked in the field when the person presses Deploy. The server writes it only for the owner of the project and only for an id the platform lists now. It is a pointer and never a right: who may deploy a project is still decided here by `user_id`.
- **"Save to my projects"** shows when the typed repository is not among the person's Flisk projects. Only that button makes `project_add`. Ship cannot edit or delete there.

## Alternatives

- **Copy the list into Ship.** Two writers, and the platform's page would no longer be the one place.
- **Ask on every page.** Each ask is a request of the shared daily limit.
- **Write the pointer when the match is exact.** Rejected by 0151: a guess must never be written.

## Consequences

- The binding `PLATFORM` makes Ship and the platform call each other. Ship deploys before the platform or the key is live without any change for people.
- One more request to the platform when a signed-in page opens and the answer is older than 60 seconds in that Worker.
