---
status: accepted
---
# An app that does not start says why

## Context

After the build Ship asks the app for `/` until it answers with a 2xx or 3xx code. Two things went wrong, both seen by running the deploy steps on small test apps:

- An API answers 404 on `/`, and an app behind a sign-in answers 401. Both run, but Ship stopped them after two minutes.
- Every other failure ended in "health check timed out after 40 tries". The app's own error was in a log on the pod, and the pod was stopped with it. A failed build showed only its last 300 characters, usually the end of a stack trace.

## Decision

- Any answer below 500 means the app runs. The start script of ADR 0036 already works this way.
- When the app does not answer, Ship looks on the pod before it stops it, and says one of four things: the app stopped, it listens on another port (which one), it answers with a server error, or it did not answer in time.
- The app's log follows, and also the log of a failed build: first the line that names the error, then the last 1,500 characters, in whole lines.
- Values of the project's secrets are replaced by their names in these messages. The log is cut only between lines, so no half of a value is left.
- pnpm, yarn and bun are installed when the pod does not have them. Node 25 and newer come without corepack.
- A build is looked at every 6 seconds for the first minute and then every 15, because each look is a request at Fleet.

## Alternatives

- **Send visitors to the port the app took.** Works until the app is woken with another setup, and hides a mistake that breaks the app on other hosts too.
- **A setting for the health path.** One more thing to fill in, for a question the app answers anyway.
- **Keep the pod for a look.** It would cost money after a failure.

## Consequences

- An app whose every page is a 404 counts as online.
- The log can hold what the app printed. Only the owner, and an agent they connected, can read it.
- A secret shorter than 8 characters is not hidden: hiding "true" or a port would garble the text.
- Ship learns up to 15 seconds later that a long build is done.
