# Privacy

This page says what ship.flisk.si stores and who it talks to. It was started by GEL from what the code does, and the cookie and service lists below were checked against the code by hand. It is not legal advice.

## What is stored

The database holds these tables and fields:

- `deployments`: created_at, id, log, pod_id, project_id, pushed, sha, slept, static, status, url, woken
- `id_lookups`: checked_at, login
- `project_secrets`: name, project_id, updated_at, value_enc
- `projects`: checked_at, created_at, id, owner, provider, repo, sevalla_app_id, sevalla_env_names, slug, target, user_id, user_login
- `service_tokens`: exp, jti
- `short_names`: asked_at, decided_at, decided_by, id, name, project_id, reason, reclaim, redirect, state, until, user_id, user_login
- `site_files`: data, deployment_id, path, size, type
- `user_keys`: key_enc, provider, updated_at, user_id, user_login

From `projects` and `deployments` Ship counts, for anyone to read, how many apps went online in the last week. It is one number, without names, repositories or addresses.

Durable Object: `DEPLOY_JOB`. It is in use, but GEL could not read what is kept in it.

Durable Objects `PREVIEW_SITE` and `PREVIEW_LIST`: the pages of a pull request in a repository that has previews, and a list of its number, repository, size and last push. They are deleted when the pull request closes or after 7 days without a push.

In the browser, `localStorage` (stays on the device until cleared): `ship_mode` (light or dark) and the width of the menu. An older version kept a copy of your projects there; the page deletes it.

In the browser, `sessionStorage` (cleared when the tab closes): `ship.pendingRepo`.

## When a page breaks

If a script of a ship.flisk.si page fails, your browser tells ship.flisk.si, which writes a row to traces.flisk.si: the type of the error, the script and line, the first part of the page's path, and the message only when it is one of the browser's own sentences about our code. It holds no name, sign-in or IP address, and it is deleted after 14 days. The apps you deploy on Ship are not part of this.

## Cookies

| Name | What it holds |
| --- | --- |
| `__Host-flisk_ship` | A cookie that keeps you signed in for 30 days |
| `__Host-flisk_ship_state` | A cookie that protects the sign-in while it happens, for 10 minutes |

## Other services

- login.flisk.si, to sign you in with GitHub.
- GitHub, to read a public repository and public account details such as a login name. If you let Ship read a private repository on GitHub, Ship reads its code at each deploy and passes it to the place that runs your app. It keeps no key to it, and you can take the repository back on GitHub at any time.
- Cloudflare DNS (cloudflare-dns.com), to check whether a short name is free.
- The place that runs your app: Sevalla with your own key, or a sandbox provider from the list in the app (such as Upstash Box, E2B, Daytona or Morph).
- fleet.flisk.si, for sandboxes that Flisk starts for you.
- traces.flisk.si, when Ship itself answers with an error, is very slow or refuses a request because of a limit: the first part of the path, the status, the time and a short error message with quoted text, addresses and emails taken out. No name, and nothing about the apps you deployed or their visitors. Deleted after 14 days.
- GitHub, for your list of repositories: when you are signed in and pick what to deploy, your browser asks api.github.com for the public repositories of your account and of your public organizations. GitHub receives your IP address and the account asked for. The list is kept in that tab for 5 minutes and is not sent to Ship.
- GitHub, for pictures: the page shows your GitHub picture, so GitHub receives your IP address.
- GitHub, for the typeface: Flisk Sans loads from GitHub (raw.githubusercontent.com, with its stylesheet from flisk.si), so GitHub receives your IP address.

## Signing in

Sign-in goes through login.flisk.si (GitHub).

## What is public

The link of an app you deploy is public: anyone who has it can open the app. So is the link of a preview. Secrets you save are stored encrypted and are not shown on that link.

## Contact

Questions or a request to remove your data: open an issue at https://github.com/flisk-sh/ship/issues.

Last generated: 2026-12-22
