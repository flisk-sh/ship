---
status: accepted
---
# The person can name the app's folder

ADR 0039 left this setting for later. The project's coordinator asked for it on 2026-12-26. It goes live only with the owner's yes.

## Context

Ship finds an app at the top of a repository and in folders with usual names. Two kinds of repositories still got no app online: one with several apps, where Ship cannot choose, and one whose folder has a name nobody would guess, such as `code/shop`. The only way out was to change the repository.

## Decision

- A project has an optional folder, `projects.folder`. Empty means that Ship looks by itself, as before.
- With a folder, Ship looks only in there, by the same rules, so every kind of app works in it. An app at the top no longer matters.
- When a deploy finds several apps, the page asks which one and shows a button for each. One press saves the folder and deploys again. Otherwise the field "App folder" is on the project's page.
- `PUT /api/projects/:id/folder` saves it, only for the project's owner on the web page. It counts from the next deploy.
- The folder goes into shell commands. So Ship takes plain names only (letters, digits, dots, `-`, `_`), without `..`, and checks them when saving and again before each use.

## Limits

- A repository is still one project, so a second app of the same repository cannot be online beside the first.
- The API for agents and `flisk ship` cannot set the folder yet. Their deploy uses the one saved on the page, and the error names where to set it.
- Projects on Sevalla do not use it.

## Alternatives

- **A file in the repository.** It makes the person change their code before the first deploy.
- **Ask for the folder in the deploy form.** One more question for everybody, while few need it.
- **Start all apps found.** Ship cannot know how they belong together (ADR 0039).
