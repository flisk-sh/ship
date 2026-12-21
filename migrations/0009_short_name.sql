-- Short names people asked for, <name>.flisk.sh (ADR 0022, 0026). schema.sql explains the columns; a test keeps both the same.
CREATE TABLE IF NOT EXISTS short_names (id TEXT PRIMARY KEY, name TEXT NOT NULL, project_id TEXT NOT NULL, user_login TEXT NOT NULL,
  state TEXT NOT NULL, asked_at TEXT NOT NULL, decided_at TEXT, decided_by TEXT, reason TEXT, until TEXT,
  redirect INTEGER NOT NULL DEFAULT 0, reclaim INTEGER NOT NULL DEFAULT 1);
CREATE UNIQUE INDEX IF NOT EXISTS short_names_name ON short_names(name) WHERE state IN ('waiting', 'approved', 'old', 'blocked');
CREATE UNIQUE INDEX IF NOT EXISTS short_names_approved ON short_names(project_id) WHERE state = 'approved';
CREATE UNIQUE INDEX IF NOT EXISTS short_names_waiting ON short_names(project_id) WHERE state = 'waiting';
