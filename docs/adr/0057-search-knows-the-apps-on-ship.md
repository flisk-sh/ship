---
status: accepted
---
# Flisk Search knows the apps on Ship

## In short

- When an app goes online, Ship tells [Flisk Search](https://search.flisk.si) its address, and Search reads its pages. When it is stopped or deleted, Ship says that too.
- New apps from a public repository are included, and the person can turn it off before the deploy or later. Apps from a private repository are left out until the person turns it on.
- Apps that are online already are not added in silence. One press adds them all.

## Context

The owner, 2026-12-27: Search should cover everything that was deployed with Ship. The index is Search's: [its ADR 0008](https://github.com/flisk-sh/search/blob/main/docs/adr/0008-sites-people-add-are-indexed.md). This page is about what Ship says, and about whom.

The address of an app is public today: anyone who has it can open the app. That is not the same as being found. Somebody may have put a draft for one client online and count on nobody knowing the address.

An app with a server is stopped 30 minutes after its deploy. A visit wakes it, but only from a browser that opens a page (`src/wake.js`), so a program that reads the page does not.

## Decision

1. **One setting for each app: "Show in Flisk Search".** It is in the deploy form and on the project's Links screen, with one line: "People can find this app by searching. Off: only people with the link."

   | App | Starts as |
   | --- | --- |
   | New, public repository | On |
   | New, private repository | Off |
   | Online before this | Off, with one button for all: "Add my apps to Search" |
   | Deployed by an agent | As the first two rows, and the line that asks for the person's yes says it |
   | Deployed before the person could see the setting: a press on a deploy button in a README, or a caller that does not say it | Off, and the same button asks later |
   | Previews and practice | Never |

2. **Ship tells Search** in two moments, with a signed call for the owner of the app ([connectors ADR 0171](https://github.com/flisk-sh/connectors/blob/main/docs/adr/0171-search-joins-the-signed-calls.md)):
   - `app_live`: the address, the project's id and if it is a static site. Sent when a deploy is live, so Search can read it before it sleeps.
   - `app_gone`: stopped by a person, deleted, or the setting is off. Falling asleep is not gone.
3. **A deploy never waits for Search and never fails because of it.** A call that is lost is found again: once a day Search asks Ship for the list of included apps (`app_list`).
4. **One address for each app:** the short name if it has one, else `<name>.app.flisk.si`.
5. **What the app says wins.** `robots.txt` and `noindex` are obeyed whatever the setting is.
6. Ship passes on no log, no name of a secret, no repository name and no name of the person.

## Alternatives

| Option | Impact | Confidence | Ease | ICE | Why |
| --- | --- | --- | --- | --- | --- |
| **On for new public ones, with a switch** | 8 | 5 | 6 | **240** | Search gets filled, and the person sees it before it happens |
| Off for all until turned on | 4 | 6 | 7 | 168 | The most careful. Almost nobody looks for such a switch, so the index stays empty |
| On for everything, old and private ones too | 9 | 3 | 7 | 189 | Closest to the words "everything deployed". It would publish drafts whose owners were told that only the link opens them |
| Search finds the apps by itself | 5 | 3 | 5 | 75 | There is no public list of them, and there should not be one |

The scores are our judgement, from 1 to 10.

## Consequences

- One column more in `projects`. The privacy page gets a line under "What is public".
- Many people can deploy the same repository. Search keeps one page of each text, so the others are "the same text as another page".
- Somebody who opens an app from Search may have to wait a few minutes while it wakes, and an app wakes 8 times a day at most. More visitors means more wakes on the owner's own provider. The setting's text says so for an app with a server.
- Search has to be able to forget. If a call to remove a page fails, Ship tries again until Search says yes.
