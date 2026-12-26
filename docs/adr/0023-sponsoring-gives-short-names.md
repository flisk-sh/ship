---
status: rejected
---
# One sponsored dollar gives one short name

Rejected by the owner on 2026-12-26, for now. A sponsorship gives no short name. People ask for one, and an approver approves or refuses each request (ADR 0022).

The code already works this way: it does not read sponsorships, and a new name waits for an approver. Two names come without a new approval, and neither is about money: a person's own approved name that they take back within 30 days, and the replacement Ship offers when Flisk takes a name back (ADR 0025).

## Context

The owner wants people who sponsor flisk-sh on GitHub to get a short name without waiting for approval. On 2026-12-21 the sponsor page was public, with monthly tiers of $5, $20 and $100, and a box for any amount, monthly or one-time. So $1 can be given today, with no new tier.

## Decision

- $1 gives one short name, $2 gives two. Somebody who gave $1 and wants a second name gives another $1 or asks for approval (ADR 0022).
- At most 5 `flisk.sh` names per person, however much they give.
- A payment counts once, by its amount when it starts. A monthly sponsorship does not add names every month; a higher tier adds the difference.
- GitHub tells Ship through the sponsorship webhook, signed with a shared secret. Ship matches the sponsor's GitHub login to the signed-in person and stores the login, the amount and the event id, so the same event never counts twice.
- The Share tab shows "You sponsored $1: 1 of 1 names used", or a Sponsor button. Next to the button it says: choose One-time, enter 1, and that a name can still be refused.
- A sponsored name skips the wait, not the checks. Taken, reserved, lookalike and Flisk's own names are refused (0019, 0020, 0025), and an approver can take a name back.
- Removing a name gives its place back, so the person can pick another.
- A name stays when a sponsorship ends.

## Before it can work

- The sponsorship webhook, set up on the flisk-sh sponsor page.
- One real $1 payment as a test, to see that the webhook reports a typed-in amount.

## Alternatives

- **Ask GitHub's API who sponsors.** `isSponsoredBy` gives yes or no, not the amount. Amounts need a token of somebody who manages the sponsorships, kept in the Worker.
- **A $1 tier.** One click instead of typing, but it puts a $1 choice next to $5 and may draw people away from it.
- **Take payment with Stripe.** Invoices, tax and refunds for one dollar.
- **Unlimited names for any sponsor.** One dollar could take every good name.

## Consequences

- A dollar does not stop a determined faker. It ties a name to a paying GitHub account and makes many names cost something.
- A company that sponsors does so under its organization's login, which matches nobody who signs in. Those people ask for approval.
- Sponsorships from before the webhook are not counted; an approver handles those.
- Ship learns about private sponsorships. It shows them only to the sponsor.
- Refunds go through GitHub. Ship does not take the name back by itself.
