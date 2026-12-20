-- sha: the commit a deploy cloned. pushed: a push made this deploy. checked_at: when ship last looked (ADR 0015).
ALTER TABLE deployments ADD COLUMN sha TEXT;
ALTER TABLE deployments ADD COLUMN pushed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN checked_at TEXT;
