# Privacy

<!-- gel:privacy facts=8d2f3a28 -->

This page says what this app stores and who it talks to. GEL wrote it from what the code does, so it only lists what the code shows. Where GEL could not read a fact, the page says so.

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

Durable Object: `DEPLOY_JOB`. It is in use, but GEL could not read what is kept in it.

In the browser, `localStorage` (stays on the device until cleared): `ship.projects`.

In the browser, `sessionStorage` (cleared when the tab closes): `ship.pendingRepo`.

## Cookies

GEL found no cookie names in the code it can read. This does not mean no cookie is set: a name built at run time is unread.

## Other services

GEL found nothing here in the code it can read.

## Signing in

Sign-in goes through login.flisk.si (GitHub).

## What is public

GEL found nothing here in the code it can read.

## Contact

Questions or a request to remove your data: open an issue at https://github.com/flisk-sh/ship/issues.

Last generated: 2026-12-22
