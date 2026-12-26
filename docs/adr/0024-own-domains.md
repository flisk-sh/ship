---
status: rejected
---
# A project can use its owner's own domain

Rejected by the owner on 2026-12-26, for now. Flisk spends nothing on it, and nobody has checked whether Cloudflare asks for a payment card. Open it again when a user asks for their own domain.

## Context

Somebody who bought a domain wants their app on it. It needs a DNS setting at the company where they bought it, and a certificate for a domain that is not Flisk's.

## Decision

Cloudflare for SaaS on the flisk.sh zone (custom hostnames).

1. The person types `app.anna.com` in the Share tab.
2. Ship shows two DNS records to copy: a `TXT` that proves the domain is theirs, and a `CNAME` from `app.anna.com` to `domains.flisk.sh`.
3. Ship checks every few minutes and shows one state: waiting for DNS, making the certificate, live, or what is wrong.
4. The domain opens the same app. The long address keeps working.

- **DNS records, not nameservers.** Changing nameservers would hand Flisk the whole domain, email included.
- **Only names with a part in front**, such as `www.anna.com` or `app.anna.com`. Bare `anna.com` needs a Cloudflare Enterprise add-on. Ship says so and suggests `www`, with a redirect set where they bought the domain.
- No approval: the name is theirs. Addresses under Flisk's own domains are refused here.
- At most 3 own domains per person and 100 in total. At 100 Ship refuses new ones, so the bill stays at zero.
- A small separate Worker holds the Cloudflare token (`SSL and Certificates Write`, flisk.sh only). Ship calls it through a service binding, and it can only add, read and remove custom hostnames.
- Every day Ship checks that each domain still points here. After 7 days without it, the domain is removed and its place is free.

## Alternatives

- **Nameservers moved to Flisk.** Bare domains would work, but Flisk would answer for people's email and every other record.
- **A Worker custom domain per person.** Works only for domains in Flisk's own Cloudflare account.
- **Our own server with Let's Encrypt.** No limit of 100, but a machine to run and pay for.

## Consequences

- The most work of the three, and the most support: wrong DNS settings look like "Ship is broken".
- Cloudflare includes 100 names, then takes $0.10 for each more. Not checked yet: whether switching it on asks for a payment card.
- A domain with a `CAA` record may block the certificate. Ship shows that as the reason.
- Custom hostnames send traffic through flisk.sh, so the wildcard route of ADR 0018 must grow to cover them, and `keep-hosts.mjs` must run first.
