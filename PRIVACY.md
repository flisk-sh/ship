# Privacy

<!-- gel:privacy facts=2de6eb93 -->

This page says what this app stores and who it talks to. GEL wrote it from what the code does, so it only lists what the code shows.

## What is stored

The database holds these tables and fields:

- `deployments`: pushed, sha, slept, static, woken
- `project_secrets`: name, project_id, updated_at, value_enc
- `projects`: checked_at, provider, sevalla_app_id, sevalla_env_names, slug, target, user_login
- `service_tokens`: exp, jti
- `short_names`: asked_at, decided_at, decided_by, id, name, project_id, reason, reclaim, redirect, state, until, user_login
- `site_files`: data, deployment_id, path, size, type
- `user_keys`: key_enc, provider, updated_at, user_login

## Cookies

The app sets these cookies:

- `__Host-flisk_ship`: keeps you signed in, for 7 days
- `__Host-flisk_ship_state`: protects the sign-in and remembers the page to open after it, for 600 seconds

## Other services

Not found in the code.

## Signing in

Sign-in goes through login.flisk.si, which uses github.com (GitHub). The session cookie belongs to this site only.

## What is public

Not found in the code.

## Contact

Questions or a request to remove your data: open an issue at https://github.com/flisk-sh/ship/issues.

Last generated: 2026-12-22
