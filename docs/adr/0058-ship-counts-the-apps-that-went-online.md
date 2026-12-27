---
status: accepted
---
# Ship counts the apps that went online in a week

The owner chose this on 2026-12-27, on the card "Do the top five" for Flisk Platform. Going live needs the owner's own yes.

## In short

- `GET /api/north-star` says how many apps people outside Flisk put online or updated in the last finished week. Anyone may read it.
- It is the North Star of Flisk Platform: "Apps that people outside Flisk put online or updated this week."
- Pushes no longer deploy the copies of the platform's starter page again.

## Context

Flisk Platform had a North Star that nobody ever measured: the share of visitors who save a project. A saved project helps nobody by itself. An app that is online does, and only Ship knows about those.

## Decision

- **An app counts once a week**, Monday to Monday in UTC, when a deploy that its owner or their push started went online. One that went online and was stopped or replaced later counts too.
- **Not counted:** a visit that wakes a sleeping app, a failed deploy, practice, our own accounts, and every app from a repository of flisk-sh. The last one keeps the starter page out: the person has put our page online there, not their own.
- **Deploys made on Ship directly count.** The number is about people with an app online, not about which page they pressed the button on.
- **One number.** No names, repositories or addresses, and no split that could point at one person. Each running copy of the Worker asks the database once an hour at most, so opening the address often costs nothing.
- **The starter page** ([platform ADR 0024](https://github.com/flisk-sh/platform/blob/main/docs/adr/0024-count-the-steps-and-start-with-one-press.md)) lies in the repository of the platform, which changes many times a day. The watcher leaves its copies out.

## Alternatives

- **Send an event to Flisk Analytics from each deploy.** A deploy by a push has no browser, and an event cannot be checked against what is online.
- **A signed call for the platform only.** A key and a caller list, to protect a number that we publish anyway.
- **A table with the number of each week.** Exact for good, and one more thing to store. GEL already keeps the history of what was published.

## Consequences

- Deleting an app removes it from the week, so the number can shrink until it is published on Monday.
- When a person presses Stop, Ship forgets which deploys of that app a visit had started, so one can count that should not. It is rare and at most one app.
- The list of our own accounts is in the code. A new person at Flisk has to be added.
