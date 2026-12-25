---
status: proposed
---
# Apps from private repositories

Proposed on 2026-12-25. The owner asked for this ADR and a draft of the code, and has not accepted the design. It is a new access right.

## In short

- A person picks the private repositories Ship may read, on GitHub's own page, and can take them back there.
- Ship can read them and nothing else. It cannot write to any repository.
- The machine that builds the app gets the code and never a GitHub key.
- It stays off until the owner registers one GitHub App. Public repositories work as before.

## Context

Ship clones without an account, so it sees public repositories only. A private one is refused before a machine starts (ADR 0041).

Three things make this different from other tools that read a repository:

- **Ship works while the person is away.** A visit wakes an app (ADR 0014) and a push deploys it (ADR 0015), days or months after the person signed in.
- **The code runs on a machine at a provider**, next to packages from the internet. A GitHub key there could be read by any of them.
- **The app is public.** Anyone with the link can open what was built from a private repository.

connectors holds a sign-in for chosen repositories, for Chat ([ADR 0160](https://github.com/flisk-sh/connectors/blob/main/docs/adr/0160-github-for-chosen-repositories.md)). It is built, switched off, and its GitHub App ("Flisk Projects") is not registered yet. That app may read **and write** code and pull requests. The sign-in acts as the person, ends after 30 days, and ends when they sign out of Chat.

## Decision

1. **Ship gets a GitHub App of its own, "Flisk Ship", that can only read.** Contents: read. Metadata: read, which GitHub requires. No webhook and no sign-in through it.
2. **Ship asks as the app, not as the person.** For each read it makes a key for that one repository, read only, which [ends after an hour](https://docs.github.com/en/rest/apps/apps#create-an-installation-access-token-for-an-app). Nothing is stored: no key, no list of repositories, no new column.
3. **Before each read Ship asks GitHub whether the project's owner may write to the repository**, by login and by GitHub id (ADR 0032). That a repository was picked proves nothing about who asks. Reading alone is not enough: a deploy publishes, and who can push can change a live app already.
4. **One refusal for every reason.** Not there, not picked and not allowed read the same, so Ship tells nobody that a private repository exists.
5. **The machine clones through Ship.** `git clone` goes to `/api/source/<deployment>/<owner>/<repo>.git` with a key that works for this one deployment, only while it runs. Ship adds the GitHub key and passes the answer on. Only the two calls of a clone are passed. The machine's key is written as a file, not in a command, because Fleet logs commands, and is deleted after the clone.
6. **Public first.** Ship reads as before, without an account, and asks as the app only when GitHub does not show the repository.
7. **A private repository with its page at the top is refused.** Such a page goes online as the whole folder (ADR 0038), so notes and drafts would go with it. Ship asks to move the page to `public/`.
8. **Off by default.** Without the app's three values nothing changes.

## What the person sees

1. They enter a private repository and press Deploy. "Ship cannot read octo/shop. Check the name. If it is private, let Ship read it on GitHub."
2. GitHub's page: they pick repositories. In an organisation an owner may have to agree.
3. Back on Ship the repository is still filled in. They press Deploy.

Taking the repository back on GitHub stops the next deploy, wake or push. What is already online stays until the project is stopped or deleted.

## Options

| Option | For | Against |
| --- | --- | --- |
| **A. An app of Ship's own, read only (proposed)** | The smallest right. Works while the person is away. All of it is in this repository | The owner registers a second app. A person who also uses Chat for code picks repositories twice |
| B. The app and sign-in of connectors | One app to register, one page to pick on | A person who only wants a site online must allow writing. A wake fails 30 days after connecting, or after a sign-out of Chat. connectors needs a new caller and a new action |
| C. The app of connectors, with its private key used for Ship | One app, and no 30 days | That key can write to every picked repository of everybody. ADR 0160 leaves it out on purpose |
| D. A deploy key or token the person pastes | No app | A key to make by hand for each repository, easily too wide. ADR 0002 rejected this step |
| E. Send the GitHub key to the machine | Less code | Every package in the build could read it. ADR 0002 rejected this too |

B stays possible: only `src/private-repo.js` knows where the right comes from.

## Consequences

- The Worker holds the app's private key. Whoever takes it can read every repository picked for Ship, until the key is replaced on GitHub. It cannot write.
- The repository's name is in the app's address (`shop-octo.app.flisk.si`) and on its "Waking" page. A private name becomes public with the first deploy.
- A Jekyll site copies files it does not know into the site, from a private repository too. `exclude` in `_config.yml` keeps them out.
- Files in Git LFS and private submodules are not fetched.
- Sevalla stays public only: it clones by itself.
- A check for pushes costs five requests for a private repository instead of one. The free plan allows 50 in one run, so one run stops early and the next goes on with the rest.
- `flisk ship` and agents get the new sentence with the link by themselves. The texts in flisk-sh/connectors that say "public repository" change after this is switched on.

## What the owner has to do

Only an owner of flisk-sh on GitHub can do this. Never paste the key into a chat, a file or a pull request.

1. Register a GitHub App named `Flisk Ship` in the organisation's settings. Homepage and Setup URL `https://ship.flisk.si/`. Webhook off. Repository permissions: Contents read-only, Metadata read-only, everything else no access. Installable on any account.
2. Generate a private key. GitHub downloads it as a file.
3. In Cloudflare, at `flisk-ship`, Settings, Variables and Secrets, add three values, all of the type **Secret** (a deploy deletes the type Text): `GITHUB_READ_APP_ID` (the App ID), `GITHUB_READ_APP_SLUG` (the last part of the app's public address) and `GITHUB_READ_APP_KEY` (the whole content of the file). Then delete the file.
4. Try it with one private test repository.

To switch it off, delete `GITHUB_READ_APP_KEY`.
