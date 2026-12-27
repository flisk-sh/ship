---
status: proposed
---
# An agent names the missing secrets, the person types them

## In short

- An agent can learn which secrets a project has, by name, and give the person a link where the missing ones are already listed.
- The person types the values on Ship's page. No value ever goes through an agent or the gateway.

## Context

An app that needs `STRIPE_KEY` fails to start without it. Its agent sees that in the log or in the code. Today it can only write "open Ship, find the project, open Secrets, add STRIPE_KEY". A person who does not know the word types it wrong, or pastes the value into the chat, where it should never be.

`GET /api/projects/:id/secrets` answers names only, but only to the signed-in person.

## Decision

- The gateway gets one new read, `secret_names`, on that route. Setting and removing secrets stays with the person's own session.
- **The page `/p/<id>/secrets?names=STRIPE_KEY,DATABASE_URL`** shows an empty field for each name that is not saved yet. A saved name says "saved" and is not opened for a change.
- Names from the link pass the same check as typed ones. At most 20, and nothing is stored until the person presses Save. The page says: "This link asks for these secrets. Fill them in only if you know what they are for."
- **The link carries names only.** Ship ignores everything else in it, so nobody can send somebody a link with a value in it.
- After Save the page offers Deploy, because a secret counts from the next deploy.
- The connector answers the missing names and this link together (flisk-sh/connectors ADR 0169).

## Alternatives

- **The agent sends the value and the person approves it.** The value would be in the conversation, in the waiting request and at the company that runs the agent.
- **Ship reads the needed names from the code.** It is often wrong: many names have a default or are for tests. The agent has read the code and can judge.
- **Only better words.** Free, but the person still searches and types the name.

## Consequences

- An agent learns the names of a project's secrets. A name can say something, such as which payment service is used. The person's own page says nothing more.
- A false link could ask a person for a secret that their app does not need. The value would go to their own project only, and the app that runs there is their own. The sentence on the page is for this case.
- The page has to work on a phone, so that no computer is needed. This is checked before it goes live.
