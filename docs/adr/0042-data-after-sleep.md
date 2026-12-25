---
status: proposed
---
# An app keeps its data after sleep

Not built. It needs the owner's choice, because one option means that Flisk keeps the data of people's visitors.

## Context

An app that asks for a database gets one on its own pod (ADR 0001, 0008). Ship stops the pod after 30 minutes, and a wake is a whole new deploy, so the database is empty again (ADR 0014). The start page says so, but people notice when their records are gone. A person can already set `DATABASE_URL` in Secrets, but nothing points them there when it matters.

## Decision

Option B, proposed:

- When Ship starts a database on the pod, the deploy records it, and the live screen says: "This app's data is lost when it sleeps."
- Next to it is one field for the address of a database of their own, with the steps to get a free one. Saving it stores the secret and deploys again. From then on no database starts on the pod.

## Options

| Option | For | Against |
| --- | --- | --- |
| A. Ship copies the database before the stop and puts it back at the wake | Nothing to do for the person | Flisk stores the data of strangers' visitors: storage, limits, download, delete and privacy text. A pod that ends by itself still loses everything since the last copy |
| **B. The person's own free database, asked for at the right moment (proposed)** | Data stays with the person and survives everything. Small to build | One more account to make |
| C. Leave it | No work | Ship stays good only for demos |

## Consequences

- With B a person who does nothing still loses data, but knows it before it happens.
- MongoDB works the same way through `MONGODB_URI`.
- Uploaded files on the pod are still lost. That needs its own decision.
- Which free database the steps name is chosen when this is built, from the plans at that time.
