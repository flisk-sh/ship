---
status: proposed
---
# A short name is asked for, and an approver decides

## Context

No list can tell whether a name will confuse visitors or clash with something Flisk plans. A person at Flisk can.

## Decision

- In the Share tab the owner of a project presses **Request**. The name is held for that request, so nobody else can ask for it meanwhile.
- Approvers sign in like everyone else. Ship shows them an extra **Requests** page and a count of what is waiting. There is no separate admin account.
- The approvers are the GitHub logins in `SHIP_APPROVERS` in `wrangler.toml`, today `odykyi`. The server checks the list on every request; hiding the button is not the protection.
- Each request shows the name, the repository, the long link to look at, who asks, their other short names, and the result of the checks in ADR 0020 and 0025.
- The approver presses **Approve** or **Refuse** with a short reason, which the person sees. The checks run again at that moment.
- An approver's own request goes through the same step. They may approve it themselves.
- Ship records who decided, when and why.
- A person can have 3 requests waiting. A request nobody decides in 30 days ends, and its name is free.

| State | Address works | Who else can ask for the name |
| --- | --- | --- |
| Waiting | No | Nobody |
| Approved | Yes | Nobody |
| Refused or ended | No | Anyone |

An approver can also take back an approved name, with a reason, for example when the site turns into a fake sign-in page. It then stops at once.

## Alternatives

- **An admin role in the database.** Somebody would need a page to give it out. A list in the repository changes only by a reviewed pull request.
- **Approve through a GitHub issue.** Makes every request public.
- **Give the name now, check later.** A fake page would be online until somebody looks.

## Consequences

- People wait for a person. If nobody looks, nothing happens, so the count must be easy to see.
- Whoever controls an approver's GitHub account can approve names.
- What the app shows can change after approval.
