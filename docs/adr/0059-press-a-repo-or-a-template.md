---
status: accepted
---
# Press your repository or a template to deploy it

## Context

The owner, 2026-12-29: Ship asks a signed-in person to type `owner/repo` from memory and offers no template to start from. "You cannot
do anything in one click."

## Decision

- Under the box, the person's public repositories are listed (`kit/RepoPicks.tsx`, portal-template ADR 0013), with the Flisk templates
  as buttons under them.
- A press fills the box and deploys, as the press on a deploy button does (ADR 0056). For an app the person has already, it opens the app.
- The pages may call `api.github.com` (Content-Security-Policy). Private repositories are not listed: they are typed, as before.

## Alternatives

- **A press only fills the box.** Safer against a slip, and one press more for everybody. An app made by a slip can be deleted.
- **List the private repositories picked for Ship's GitHub App.** Needs a new route that reads the installation. Later, if missed.
- **A dropdown.** It hides the answer until the box is pressed.

## Consequences

- A press starts a public app from a public repository on the person's own provider.
- The templates are the ones Flisk Platform shows. A real deploy of each from this list was not tried.
