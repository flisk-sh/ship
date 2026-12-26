---
status: accepted
---
# A deploy can name the app's folder

This is the follow-up that ADR 0048 names. It goes live only with the owner's yes.

## Context

The folder of ADR 0048 can be set only on the project's page. An agent, or a person with `flisk ship`, whose repository holds several apps got an error and had to open the page, set the folder and start again.

## Decision

- `POST /api/projects/:id/deploy` takes an optional `{"folder": "apps/web"}`. Ship checks it by the rules of ADR 0048, saves it on the project and deploys that folder. A deploy without it uses the saved folder.
- It is saved only when the deploy starts. A refused deploy changes nothing.
- `GET /api/projects?deploy=owner/name&folder=apps/web` answers for that folder, so nobody is asked to approve a deploy that cannot work (ADR 0041).
- No caller gets a new action. The folder is part of the deploy that the person approves, and the gateway names it in the approval line (flisk-sh/connectors ADR 0162).

## Limits

- A deploy cannot empty the folder. That stays on the project's page.
- An older Ship ignores the folder, so Ship goes live before the connector.

## Alternatives

- **Give agents the route that sets the folder.** One more action for a caller, and a second approval for one deploy.
- **Use the folder for one deploy only.** The next push would deploy again by itself and fail.
