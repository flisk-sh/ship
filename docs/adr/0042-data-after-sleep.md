---
status: accepted
---
# An app keeps its data after sleep

The owner chose option B on 2026-12-25: each person connects their own free database.

## Context

An app that asks for a database gets one on its own pod (ADR 0001, 0008). Ship stops the pod after 30 minutes, and a wake is a whole new deploy, so the database is empty again (ADR 0014). The start page says so, but people notice when their records are gone. A person can already set `DATABASE_URL` in Secrets, but nothing points them there when it matters.

## Decision

Option B:

- When Ship starts a database on the pod, the deploy records it, and the live screen says: "This app's data is lost when it sleeps."
- Next to it is one field for the address of a database of their own, with the steps to get a free one. Saving it stores the secret and deploys again. From then on no database starts on the pod.

## Options

| Option | For | Against |
| --- | --- | --- |
| A. Ship copies the database before the stop and puts it back at the wake | Nothing to do for the person | Flisk stores the data of strangers' visitors: storage, limits, download, delete and privacy text. A pod that ends by itself still loses everything since the last copy |
| **B. The person's own free database, asked for at the right moment (chosen)** | Data stays with the person and survives everything. Small to build | One more account to make |
| C. Leave it | No work | Ship stays good only for demos |

## Consequences

- With B a person who does nothing still loses data, but knows it before it happens.
- MongoDB works the same way through `MONGODB_URI`.
- Uploaded files on the pod are still lost. That needs its own decision.
- The switch does not copy what is in the pod's database. The page says so.

## The databases the steps name

Chosen on 2026-12-25 from the plans of that day. Any other address works too.

- Postgres: [Neon](https://neon.com/pricing). Free without a card or an end date, 1 GB per project, and a project is not paused or deleted when nobody uses it. The steps ask for the direct address, because migrations need one.
- MongoDB: [Atlas](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations.md). Free, 0.5 GB. Atlas pauses a cluster after 30 days without a connection, and the person can resume it. A pod gets a new address at each wake, so Atlas has to allow every address and only the password protects the data. The step says that.
