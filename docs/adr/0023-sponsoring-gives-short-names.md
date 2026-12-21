---
status: proposed
---
# One sponsored dollar gives one short name

## Context

The owner wants people who sponsor flisk-sh on GitHub to get a short name without waiting for approval. On 2026-12-21 the sponsor page was public, with monthly tiers of $5, $20 and $100, no one-time tier and nothing at $1.

## Decision

- $1 gives one short name, $2 gives two. Somebody who gave $1 and wants a second name gives another $1 or asks for approval (ADR 0022).
- At most 5 `flisk.sh` names per person, however much they give.
- A payment counts once, by its amount when it starts. A monthly sponsorship does not add names every month; a higher tier adds the difference.
- GitHub tells Ship through the sponsorship webhook, signed with a shared secret. Ship matches the sponsor's GitHub login to the signed-in person and stores the login, the amount and the event id, so the same event never counts twice.
- The Share tab shows "You sponsored $1: 1 of 1 names used", or a Sponsor button.
- A sponsored name skips the wait, not the checks. Taken, reserved, lookalike and Flisk's own names are refused (0019, 0020, 0025), and an approver can take a name back.
- Removing a name gives its place back, so the person can pick another.
- A name stays when a sponsorship ends.

## Before it can work

- A one-time $1 tier on the flisk-sh sponsor page. Its text must say what the dollar gives and that names can be refused.
- The sponsorship webhook, set up on that page.

## Alternatives

- **Ask GitHub's API who sponsors.** `isSponsoredBy` gives yes or no, not the amount. Amounts need a token of somebody who manages the sponsorships, kept in the Worker.
- **Take payment with Stripe.** Invoices, tax and refunds for one dollar.
- **Unlimited names for any sponsor.** One dollar could take every good name.

## Consequences

- A dollar does not stop a determined faker. It ties a name to a paying GitHub account and makes many names cost something.
- A company that sponsors does so under its organization's login, which matches nobody who signs in. Those people ask for approval.
- Sponsorships from before the webhook are not counted; an approver handles those.
- Ship learns about private sponsorships. It shows them only to the sponsor.
- Refunds go through GitHub. Ship does not take the name back by itself.
