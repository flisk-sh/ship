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
  reclaim INTEGER NOT NULL DEFAULT 1
);
-- One holder per name, one working name and one waiting request per project (ADR 0019, 0022).
CREATE UNIQUE INDEX IF NOT EXISTS short_names_name ON short_names(name) WHERE state IN ('waiting', 'approved', 'old', 'blocked');
CREATE UNIQUE INDEX IF NOT EXISTS short_names_approved ON short_names(project_id) WHERE state = 'approved';
CREATE UNIQUE INDEX IF NOT EXISTS short_names_waiting ON short_names(project_id) WHERE state = 'waiting';
