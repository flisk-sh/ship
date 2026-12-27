---
status: accepted
---
# Ship keeps the preview of a pull request

The owner accepted it on 2026-12-26, for `odykyi/agentic-comparison` only. Another repository needs a new yes. The second is `flisk-sh/website` ([ADR 0051](0051-flisk-sh-gets-previews.md)).

## In short

- Ship keeps the finished pages of a pull request at `pr-<number>--<project>.flisk.sh`, until it closes or is quiet for 7 days.
- GitHub builds the pages. Ship builds nothing, starts no machine and needs no provider.
- It stays inside Cloudflare's free plan because a whole site is packed into a few database rows.

## Context

The owner wants GEL to comment on a pull request with a link to its preview, hosted by Ship. [gel ADR 0073](https://github.com/flisk-sh/gel/blob/main/docs/adr/0073-a-pull-request-gets-a-comment-with-its-preview.md) says who builds and who comments. This one says how Ship takes the pages in and serves them.

The free plan allows 100,000 requests, 100,000 written rows in D1 and 100,000 in Durable Objects a day, for all our sites together. Since 2026-09-01 D1 refuses every query after its limit, and Durable Objects over theirs do not start until midnight UTC. So a busy day of previews must not be able to reach a limit: it would stop Ship, the ledger and others with it.

`odykyi/agentic-comparison`, the first repository, builds to 158 files and 1.3 MB, or 0.2 MB packed.

## Decision

**Who may send.** `POST /api/previews` takes the token GitHub signs for a job, so there is no key to store. Ship accepts it only when all of these hold:

- it is signed by GitHub, for Ship, and has not ended
- its repository is public, and its id is in `PREVIEW_REPOS` in `wrangler.toml`
- the event is `workflow_run` and the workflow is `.github/workflows/preview-comment.yml` on the default branch. A job started by a pull request is refused, because its author can change it

The body is one `tar.gz` with the pages. The number of the pull request and the commit come with it. A repository can be wrong only about itself.

**How it is kept.** One Durable Object for each preview. It unpacks the pages with the reader of ADR 0047, which leaves out links, and checks every path with `cleanPath`. The files are joined into rows of up to 1.9 MB, with one more row that says where each file starts. The first repository then takes 2 or 3 rows, where a row for each file would take 158.

**Limits.** 25 MB and 1,000 files for one preview, 10 open previews for one repository, 100 uploads a day and 1 GB for all together. Over a limit Ship refuses and says which one, and the comment says "coming soon" with that reason.

**The address.** `pr-<number>--<project's long name>.flisk.sh`.

- Names people pick have single hyphens only (ADR 0022), so nobody can hold one with two.
- flisk.sh and not app.flisk.si, because our sign-in sites are on flisk.si. A browser treats two addresses under one domain as related, and a preview is less trusted than a deployed app.

**Serving.** GET and HEAD only. `x-robots-tag: noindex` keeps previews out of search engines. No secret, no app settings, no waking.

**The QR code.** `/.ship/qr.svg` on a preview's address is the address as a QR code (2026-12-27, the owner asked for it). Ship draws it from the name and reads no storage.

**The end.** The preview goes when the pull request closes, and by the object's own alarm 7 days after the last push. An empty `PREVIEW_REPOS` stops new uploads.

## Alternatives

- **The table for static sites, `site_files`.** It is there already. But previews would fill the same 500 MB database as people's real sites, and use its daily rows: about 320 for one push here, counting its index, and more to delete the old files.
- **R2.** Made for files. It has to be switched on through Cloudflare's checkout, and past its free amount it bills instead of stopping. The owner wants the free plan only.
- **A machine for each pull request.** See gel ADR 0073. It is needed for apps with a server, and comes later.
- **A shared key in each repository.** One more secret to replace, and a leaked one could publish for everybody.

## Consequences

- Visits count as requests: opening one page of the first repository costs one for the page and one for each file it loads. The gate of gel ADR 0063 covers flisk.sh as a whole, but it has not been tried on previews.
- Anybody with the link can open a preview, as with the pull request itself. Private repositories are left out.
- Previews share flisk.sh with the product website and approved apps. Before pull requests from strangers get a link, flisk.sh needs a second look: a report button, and an entry in the public list that tells browsers its names belong to different people.
- When Cloudflare's daily limit is reached all the same, a preview says that it does not answer right now.
- The deploy that adds the two kinds of objects can't be rolled back: Cloudflare refuses a version from before them. Repair such a deploy with a new one.
