-- Idempotent: re-run with `bunx wrangler@4 d1 execute flisk-ship --remote --file schema.sql`.

-- A GitHub repo someone wants online. owner/repo are validated before they are stored.
-- user_login is the signed-in person who added it; only they can deploy or read it. user_id is their GitHub id, in every
-- table a person owns rows in: a login can pass to someone else (docs/adr/0032). NULL for rows not matched yet, 0 for rows that were
-- an earlier holder's of the login.
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  repo TEXT NOT NULL,
  user_login TEXT NOT NULL DEFAULT '',
  slug TEXT,
  created_at TEXT NOT NULL,
  -- Where it runs: 'fleet' (a Fleet pod running `flisk up`, the default) or 'sevalla' (the owner's Sevalla account).
  target TEXT NOT NULL DEFAULT 'fleet',
  -- The Sevalla application id, once ship created one. Deleting the project deletes that app.
  sevalla_app_id TEXT,
  -- JSON array of the secret names ship set as env vars on that app, so a secret removed in ship is removed there too.
  sevalla_env_names TEXT,
  -- The one provider this project's pods start on; NULL lets ship pick among the person's free ones (ADR 0010).
  provider TEXT,
  -- The folder of the repository that the app is in; NULL lets ship find it (ADR 0048).
  folder TEXT,
  checked_at TEXT,
  user_id INTEGER,
  -- The id of the Flisk project in flisk-sh/platform this one is, or NULL. A pointer only (migrations/0012).
  project_id TEXT,
  -- Practice rows only (migrations/0013): when a practice call last used the project, in ms. NULL for an ordinary project.
  practice_used INTEGER,
  -- "Show in Flisk Search" (ADR 0057): 'on', 'off', 'new' until the first deploy decides, or NULL while its person was not asked.
  search TEXT
);

-- Apps that Search must forget and has not confirmed yet (src/search.js). Nothing here says whose the app was.
CREATE TABLE IF NOT EXISTS search_gone (
  project_id TEXT PRIMARY KEY,
  tries INTEGER NOT NULL DEFAULT 0,
  -- When to ask next, in ms.
  next_at INTEGER NOT NULL DEFAULT 0
);

-- One attempt to put a project online. status: queued, running, live, failed. log is plain text, one line per step.
CREATE TABLE IF NOT EXISTS deployments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  pod_id TEXT,
  status TEXT NOT NULL,
  url TEXT,
  log TEXT NOT NULL DEFAULT '',
  static INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  slept INTEGER NOT NULL DEFAULT 0,
  woken INTEGER NOT NULL DEFAULT 0,
  sha TEXT,
  pushed INTEGER NOT NULL DEFAULT 0,
  pod_databases TEXT
);
CREATE INDEX IF NOT EXISTS deployments_project ON deployments(project_id, created_at);

CREATE INDEX IF NOT EXISTS projects_slug ON projects(slug);

-- Short names people asked for, <name>.flisk.sh, and what was decided (ADR 0022, 0026).
CREATE TABLE IF NOT EXISTS short_names (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  project_id TEXT NOT NULL,
  user_login TEXT NOT NULL,
  -- waiting: asked for. approved: works. old: was in use, held for its person until `until`. blocked: taken back for abuse,
  -- nobody gets it again. refused, ended: only a record, the name is free.
  state TEXT NOT NULL,
  asked_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT,
  reason TEXT,
  -- approved: Flisk takes the name back at this time. old: held until then.
  until TEXT,
  -- old only: 1 sends visitors to the project's new name, and 1 lets the person have it back without a new approval.
  redirect INTEGER NOT NULL DEFAULT 0,
  reclaim INTEGER NOT NULL DEFAULT 1,
  user_id INTEGER
);
-- One holder per name, one working name and one waiting request per project (ADR 0019, 0022).
CREATE UNIQUE INDEX IF NOT EXISTS short_names_name ON short_names(name) WHERE state IN ('waiting', 'approved', 'old', 'blocked');
CREATE UNIQUE INDEX IF NOT EXISTS short_names_approved ON short_names(project_id) WHERE state = 'approved';
CREATE UNIQUE INDEX IF NOT EXISTS short_names_waiting ON short_names(project_id) WHERE state = 'waiting';

-- Environment values a project's app needs (API keys, auth secrets). value_enc is AES-GCM sealed under the
-- SECRETS_KEY Worker secret (src/secrets.js); only names are ever shown back.
CREATE TABLE IF NOT EXISTS project_secrets (
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  value_enc TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (project_id, name)
);

-- A person's own API key for a deploy target (provider 'sevalla'). key_enc is AES-GCM sealed under SECRETS_KEY
-- (src/secrets.js); the key is never sent back or logged.
CREATE TABLE IF NOT EXISTS user_keys (
  user_login TEXT NOT NULL,
  provider TEXT NOT NULL,
  key_enc TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  user_id INTEGER,
  PRIMARY KEY (user_login, provider)
);

-- The built files of a static site (Jekyll _site). Served by ship itself, so the site outlives its pod.
CREATE TABLE IF NOT EXISTS site_files (
  deployment_id TEXT NOT NULL,
  path TEXT NOT NULL,
  type TEXT NOT NULL,
  size INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (deployment_id, path)
);

-- Service tokens already used for a change (docs/adr/0030). A row is only needed until the token ends, 60 seconds.
CREATE TABLE IF NOT EXISTS service_tokens (
  jti TEXT PRIMARY KEY,
  exp INTEGER NOT NULL
);

-- Logins the one-time id fill already asked GitHub about (src/people.js).
CREATE TABLE IF NOT EXISTS id_lookups (
  login TEXT PRIMARY KEY,
  checked_at TEXT NOT NULL
);
