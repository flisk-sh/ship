---
status: proposed
---
# A website and its API run together, on one address

## In short

- `flisk create` writes a website (`web/`, React) and an API (`api/`). Today Ship says there is nothing to run.
- Ship will build both, start both on one pod, and give them one address. The page opens there, and its calls to the API work with no change to the code.
- The person changes nothing in their project and presses the same Deploy button.

## Context

Ship looks for an app in the root `package.json` and in `services/*/*` (ADR 0016). `flisk create` puts its parts in `web/` and `api/`, so Ship finds neither and the deploy fails. Finding them is not enough: ADR 0016 starts one app, and a pod shares one port. In development, Vite solves this: `vite.config.ts` sends `/api` and `/health` to the API on port 4000.

## Decision

1. **What counts.** Under a root `package.json`, Ship also looks at the root's own folders that have a `service.json`. A website (`appType: frontend`, a `build` script and an `index.html`) whose `service.json` names a backend is deployed together with that backend. Both need a `command`, which marks parts that run without Docker. A `start` script at the root still wins.
2. **Build.** One install, then the API's migrations and build, then the website's build, in the same background job as today.
3. **Run.** A small script on the pod starts the API with its `start` script, on the port its `service.json` names. When the API answers, the script opens port 3000 with the project's own Vite (`preview`). Vite serves the built files and sends API paths on by the `proxy` in `vite.config.ts`, so an address that works in development works online, also after the person adds one.
4. **Honest failures.** If the API does not start, the deploy fails and shows the end of its log. If the API stops later, the page stops too. An API that is not JavaScript or TypeScript, a website with an API that is not built by Vite, and an API on port 3000 beside a website are refused with that reason.
5. **One part only.** A project with only `web/` becomes a static site. One with only `api/` starts through the same script, which leads port 3000 to the API: `flisk create` binds an API to localhost, where a public link may not reach it. A website goes before an API or a worker that does not belong to it, and the parts left out are named in the log.
6. **No needless database.** The search for `DATABASE_URL` skips the folders Flisk writes beside the code (`.agents`, `.claude`, `.flisk`, `shared-platform-engineering`). They mention it, so every such project would install a Postgres it never uses.

## Alternatives

- **Website stored on Ship, API on the pod.** The page would stay up while the API sleeps, but Ship would have to know which paths belong to the API, and a visitor would see a page whose data fails. Worth another look with step 2 of the plan (data after sleep).
- **Two addresses.** Needs CORS and an API address in the website's build, so every project would have to change.
- **Our own small proxy with fixed paths (`/api`).** Breaks as soon as the person adds a path in `vite.config.ts`.
- **`flisk up` on the pod.** Runs the development servers, not the build, and for other projects needs Docker (ADR 0001).

## Consequences

- Vite calls `preview` a way to look at a build, not a production server. That fits what Ship is for: a pod that sleeps after 30 minutes.
- It needs a Vite website, which every website of `flisk create` is except Next.js.
- One website and one API. Other parts (a worker, a second API) are named in the log and not started.
- The API gets the `env` of its `service.json`, in its build too, and the project's secrets win over it. The website's `env` is not used: its values name addresses on the developer's own computer.
- Yarn without a `node_modules` folder (Plug'n'Play) does not start.
- Data in the pod is lost after sleep, as for every app today (ADR 0014).
- Not now: Python, Go and Rust APIs.

## Checked before writing this

A prototype ran the real deploy steps on a computer, with a local folder in place of the pod, on new projects from `flisk` 1.4.91: React + Express, Vue + Node, only a website, only an API. The first two served the page and the API on one port. React + Express and the API alone came back from their wake-up command, and an API that crashes at the start failed the deploy with its error. It has not run on a real pod.
