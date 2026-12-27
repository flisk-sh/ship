---
status: accepted
---
# One press on a deploy button deploys

Asked for by the owner on 2026-12-27: "It need to be only one click", for any repo, without a claim to it, and "why only to ship?". This changes [ADR 0005](0005-deploy-button-link.md), where the button only filled the repo in. The owner said yes to going live the same day.

## In short

- A button links to `https://ship.flisk.si/deploy?url=https://github.com/<owner>/<name>`. Pressing it is pressing Deploy. Sign-in and a missing provider are asked for on the way, and the deploy goes on by itself.
- It starts by itself only when the browser says that a person pressed it on GitHub or a Flisk page. Every other way to that address fills the repo in and waits for Deploy, as before.
- It never touches an app the person has already. It opens that app.
- Ship is the default and not the only place: Ship's form also opens the same repo on Vercel, Netlify, Cloudflare or Render.

## Context

From a README it took three presses: the button, Sign in with GitHub, and Deploy. ADR 0005 left the last one in on purpose, because any page could otherwise start an app on a visitor's account by linking to the address.

Browsers now tell the server what ADR 0005 could not know. [`Sec-Fetch-User`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Sec-Fetch-User) is sent only when a person pressed something, and no page can set it.

Nobody has to own the repo. Ship already deploys any public repo for whoever is signed in, and a private one only for a person who may write to it (ADR 0045).

## Decision

1. **`/deploy?url=`** takes the address of a repo. `/?repo=owner/name` stays and keeps its old meaning, because READMEs we do not control have it, and Platform uses it for links that must not deploy.
2. **A press counts** when the request has `Sec-Fetch-User: ?1`, is a whole page and not a frame, and comes from `github.com`, `flisk.sh`, `flisk.si` or `platform.flisk.si`. Not from `pages.flisk.si`, `*.flisk.sh` or `*.app.flisk.si`, where other people's pages are.
3. **The press lasts 15 minutes in one tab**, enough to sign in. It is used once, so a reload does not deploy again.
4. **Only a new app starts by itself.** For a repo the person has on Ship, the button opens the app. A link can so never deploy over an app, its data or its secrets. If the list of apps cannot be read, Ship waits for Deploy.
5. **An address that says less than a repo** waits too: a folder or a branch, because Ship deploys the default branch, and `octo.github.io/shop`, which is filled in as `octo/shop`. Any other website does not say where its code is, so Ship asks for the repo and does not guess.
6. **Every project's Links screen has its button** to copy into a README.

## Why Ship, and what about the other places

| Place | With one press? | What we do |
| --- | --- | --- |
| **Ship** | Yes | The button. It finds what the repo is: plain pages go online without a provider, an app runs on the person's own free one, a Dockerfile where Docker works |
| **Flisk Platform** | It runs nothing itself | It deploys through Ship, or prepares Pages ([platform ADR 0012](https://github.com/flisk-sh/platform/blob/main/docs/adr/0012-a-project-is-deployed-where-it-fits.md)). A button to it would be one more stop on the way to Ship |
| **Flisk Pages** | No, a file has to be committed | Only the owner of a repo can publish it there, and the owner of Flisk kept it so. That is the opposite of a button for everybody |
| **Vercel, Netlify, Cloudflare, Render** | Their own page, their own sign-in | A link with the same repo under Ship's form. Ship has no key there and learns nothing about it |
| **Sevalla** | No, it costs money | Stays a choice in the form. A press in a README must not start a bill |

So one button has one default, and the choice is one step away for those who want it. A row of buttons in each README would ask a newcomer to know the difference between clouds before they have seen anything run.

## Alternatives

- **Deploy whenever the address opens.** Simplest, and any page could start apps on a visitor's account without a press.
- **Keep the last press.** Safest, and not what was asked for.
- **A page that first asks "where?".** Honest about the choice, and a second press for everybody.
- **Find the repo of any website** by reading its page for a GitHub link. It would often be the wrong one, such as the framework in the footer.
- **An app without any account, on Flisk's own machines.** The shortest way of all. It costs money and invites abuse (ADR 0029).

## Consequences

- The first time is not one press for an app with a server: the person signs in, and connects a free provider once. After that it is one.
- Somebody can still write a link on GitHub that says "docs" and points to a button address, also through a redirect. A person who presses it gets a new app from that repo on their own free account, sees it at once, and can delete it. The code gets no key and no secret of theirs.
- A browser that does not send these headers, and GitHub's phone app, fall back to the filled-in form.
- `/deploy` and the list of pages in `src/button.js` are a public contract like `/button.svg`.
- The four outside addresses are not ours and can change. They were read in each cloud's documentation on 2026-12-27, not tried with an account.
