# Plan for ship.flisk.si

Started 2026-12-22. One step at a time, in this order. A step is done when its check passes on the live site.

## Rules

- A new idea goes to "Later", not into the current step. Only a broken live site goes first.
- A step that needs an ADR starts with the ADR. No code before it is accepted.
- The pull request that finishes a step ticks it here.

## Steps

- [ ] **1. A new person's first deploy works.** Every live test so far had providers connected.
  - Done: a browser test in CI signs in with no provider, presses Deploy, connects one, and the deploy goes on (`test/first-deploy.test.js`). Fleet is faked.
  - Try it once on the live site with an account that has no provider.
  - ADR: no.
- [ ] **2. An app keeps its data after sleep.** Today the database is empty after each wake (ADR 0014), so Ship is only good for demos.
  - ADR: 0042 (accepted). The person's own free database. The live screen says that data is lost and takes the address.
  - Left: try it once on the live site with a real database.
  - Done when a record saved before sleep is there after a wake, checked by the canary.
- [ ] **3. The success screen shows the site.** A small live preview next to "Open your site", only while the app is up.
  - ADR: no, if it is a plain frame. Yes, if it needs a screenshot service.
- [ ] **4. The signed-in page works well on a phone.** Add, watch, open and delete a project at 375 px wide, without sideways scrolling.
  - Checked on 2026-12-25 on a local copy: the list and every tab of a failed and a live project fit 375 px. Look once on the live site.
  - ADR: no.
- [ ] **5. Other Flisk tools can deploy with Ship.** The platform already can (ADR 0030).
  - Done: agents and `flisk ship` can ask for a deploy through connectors.flisk.si (ADR 0028; 0130, 0131 and 0153 to 0156 in flisk-sh/connectors).
  - Left: one real deploy from an agent and one from the terminal, on the live site. Then `flisk ship` can leave its beta.

## Later

- Private repositories: ADR 0045 (accepted). On since 2026-12-27, when the GitHub App "Flisk Ship Repositories" was made. The owner deployed a private repository the same day.
- The Sevalla target on a real account (#30).

## Done

- 2026-12-22: Ship asks for a provider before the deploy (ADR 0029), a start page, deploy steps, a success screen, sign out, a link preview, and a cost that stops with the pod (ADR 0031).
