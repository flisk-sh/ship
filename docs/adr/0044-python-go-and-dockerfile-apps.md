---
status: accepted
---
# Python, Go and Dockerfile apps go online too

## In short

- Today Ship refuses a repository without a `package.json` or an `index.html`. A Flask app, a Go server or a repo with a Dockerfile ends in "nothing to run".
- Ship will find how a Python or Go app starts and run it on the pod, as it does with Node. The person changes nothing and presses the same Deploy button.
- A repo that only its Dockerfile explains is built and run with Docker. That works only on providers whose machines can run Docker.

## Context

Ship starts Node apps natively (ADR 0001) because the pods it was built on, Upstash Box, are containers without Docker. ADR 0036 and 0039 refuse servers in other languages with a reason. Since then Ship can use more providers (ADR 0010), and some of them are real virtual machines: [Freestyle](https://www.freestyle.sh/docs/guides/run-docker-in-a-sandbox) has Docker running from the start, and on [Vercel](https://vercel.com/kb/guide/docker) it can be installed.

## Decision

1. **Order.** Everything found today is found first, so no app changes. Then a Python or Go server that says how it starts, then a Dockerfile at the top of the repo, then a Python `main.py` or `app.py` that says nothing about being a server. Native goes before Docker because it works on every provider and is faster.
2. **Where.** At the top, or in one of the usual folders of ADR 0039. A website beside a Python or Go server is still refused, unless a Dockerfile at the top builds both.
3. **Python.** Ship looks for a `requirements.txt` or `pyproject.toml`, and starts, in this order: the `web` line of a `Procfile` (its `release` line runs first), Django, then FastAPI, Flask, Streamlit and similar apps by the line that makes them. Of several, it takes the one that uses the others. [uv](https://docs.astral.sh/uv/) installs, also the Python version the project asks for. Django, Alembic and Flask-Migrate migrations run.
4. **Django behind Ship's address.** Django answers only host names it knows, and a pod's name is different each time. Ship starts it with a small settings file on top of the project's own that allows every host name and accepts forms from the project's long address.
5. **Go.** The main package at the top, or the only one in the repo, or the one named `server`, `api`, `web` or `app`. Go comes from apt and fetches the version `go.mod` asks for.
6. **Dockerfile.** Ship builds the image and runs it, with the project's secrets as environment variables. The app gets `PORT`. Port 3000 of the pod leads to the port in `EXPOSE` (of several, the image's own `PORT`, then the last in the repo's Dockerfile), else to the image's own `PORT`, else to 3000.
7. **Databases and keys** work as for Node (ADR 0001, 0008): a local Postgres or MongoDB when the code names its variable and no secret sets it, and for Postgres only when the app has a driver for it, so an app with SQLite to fall back on keeps it. Also random values for `SECRET_KEY`, `DJANGO_SECRET_KEY` and `SESSION_SECRET`. Beside a Dockerfile app the databases are containers too. The live screen offers the person's own database as before (ADR 0042).
8. **Honest failures.** Ship says when the provider cannot run Docker and which can, when code was found but not how it starts, and when the app in a container listens on another port or only on localhost.

## Alternatives

- **Docker for everything.** One way to run any app, but it shuts out Upstash, and each deploy would wait for an image.
- **Dockerfile before Python and Go.** The author's own instructions, with their system packages. But many small apps have a Dockerfile from a template and run without it, also where Docker does not. Worth turning around if native starts turn out to fail often.
- **Build images without Docker (Buildah, Kaniko) or read the Dockerfile as a script.** The first needs rights that a container pod does not have, or runs only the build. The second runs the app on another system than the one it names.
- **Move to a provider with Docker by itself.** Ship knows what the app is only after the clone, on a pod that has started. With the automatic choice Freestyle already goes first (ADR 0010).
- **Ask the person for a start command.** The full answer for unusual apps. It needs a field on the page, in the database and in the connector, so it waits until somebody needs it.

## Consequences

- Django runs with its development server, which also serves its style sheets. That fits a pod that sleeps after 30 minutes, like Vite's `preview` in ADR 0036.
- Allowing every host name turns off a Django check that protects links built from the host name, such as those in password reset mails. Forms on a short address are refused until the project adds it to `CSRF_TRUSTED_ORIGINS`.
- The local Postgres address starts with `postgresql://`. An app that needs `postgresql+asyncpg://` has to set its own.
- Streamlit's own check of the visitor's address is turned off, because Ship's address is never the pod's.
- On Amazon Linux, Vercel's own image, Ship installs Python, Go and Docker with `dnf`, but a local Postgres still needs a Debian or Ubuntu pod, as for Node.
- Secrets are not given to `docker build`, only to the running app.
- Docker Hub limits downloads without an account by address, and pods share addresses, so a build can fail for that reason.
- uv and the images of the databases are pinned in `src/server-apps.js`. Nothing updates them by itself.
- Not now: `docker-compose.yml`, Pipenv, a website with a Python or Go API, a Python API in a project from `flisk create` that has a website.

## Checked before asking

The real deploy steps ran on a computer against Ubuntu 24.04 containers in place of the pods. These came online, and again from their wake-up command: FastAPI with Postgres, Flask from a factory, Flask with SQLite and with migrations on Postgres, Django with its admin sign-in and style sheets, Django in a folder behind a Procfile, Streamlit, a Go server with Postgres, Caddy and a Python server from Dockerfiles, the second with Postgres beside it. A container without the rights for Docker, a wrong port and an app that listens only on localhost each gave their reason. It has not run on a real pod, and not on Amazon Linux.
