---
status: accepted
---
# A stopped app wakes when somebody opens it

## Context

Ship stops a pod 30 minutes after its deploy (ADR 0009), so the public link went dead until the owner pressed Start.

## Decision

- A pod ship stopped itself leaves its deploy marked `slept`. A browser opening a page of that project (`Sec-Fetch-Mode: navigate`) deploys it again and sees a waiting page that reloads until the app answers.
- At most 8 wakes per project in a day; a failed wake is tried again after 10 minutes.
- Stop, pressed by the owner, ends this: the app stays off.
- A wake runs on the owner's free providers only, as every deploy does (ADR 0010).

## Alternatives

- **Never stop.** Uses the owner's credit around the clock.
- **Wake on any request.** Crawlers, link previews and monitors would keep every app up.
- **Keep the pod paused.** Fleet has no pause call (ADR 0009).

## Consequences

- The first visitor waits a few minutes: a wake is a whole deploy, and it starts with an empty database.
- Strangers can spend the owner's free credit, up to 8 half-hour runs per project a day.
