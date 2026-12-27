---
status: accepted
---
# Ship says what a visitor gets at an app's address

The owner accepted it on 2026-12-27.

## In short

- After a deploy, an agent can ask Ship what the public address answers: the status, the title and the beginning of the text.
- It needs no browser and no access to `*.app.flisk.si`. It never wakes a sleeping app.

## Context

"Live" means that the app answered on its own machine (ADR 0037). It does not say what a visitor gets, or if it is the right page. A person opens the link. An agent in the cloud often cannot: its network allows only known hosts. On 2026-12-27 nobody but the owner could see if a test deploy had worked.

## Decision

- `GET /api/projects/:id/look` answers `{ state, status, ms, type, title, text, script }` for the start page of the person's own project. `?path=/about` asks for another page of the same app.
- **It goes the way a visitor goes**: the stored files, or the machine behind the address. Ship calls that code directly and not its own address, so the check cannot run in a circle.
- **It does not wake an app.** A sleeping or stopped one answers `state: "sleeping"` or `"stopped"` and no page. The same goes for every other app that is not live: `state` is then the state of its last deploy, or `"none"`. A wake costs the owner's credit (ADR 0014).
- **It says when a visitor still gets the old version.** While a new deploy runs, and after one failed, the version before it stays online. Then the answer has `newest: { id, state }`, the deploy that a visitor does not see.
- **Small and plain.** One GET, 10 seconds, no cookies. At most 256 KB are read. `text` is the visible text without tags, at most 1,000 characters. For anything but HTML there is only the type and the `size`.
- **A redirect is reported, not followed.** The answer names the address in `location`. So the call cannot be used to open other sites.
- `path` starts with `/`, has at most 200 characters and no `?`. Ship checks it.
- The action is `project_look`. The connectors gateway gets it for agents (flisk-sh/connectors ADR 0169).

## Alternatives

- **Open the host for cloud agents.** It works only for the person who changes that setting, and it lets the agent send anything to an app.
- **Look by itself at the end of every deploy.** Good for the person's page too, and it can come later. It costs one more request on each deploy, and does not help when a page breaks afterwards.
- **A picture of the page.** It needs a browser on a machine. The text answers most questions.

## Consequences

- It does not test the way from the internet to Ship: the name, the certificate and the Worker in front of `*.app.flisk.si`. The canary (ADR 0017) opens such an address every day.
- A page that is built in the visitor's browser shows little text. `script: true` says that the page has scripts, so an agent does not call it empty.
- `text` and `title` come from the app and can hold instructions for a model. Callers must treat them as data.
- If the gateway's key leaks, this shows nothing that the public address does not show already.
- Each look is one request on the free plan, and one at the machine.
