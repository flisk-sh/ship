-- The Flisk project (in flisk-sh/platform) a project here is, or NULL. Only a pointer, written when the person presses "Link" or picks a
-- project: who owns a project here is still decided by user_id (flisk-sh/connectors ADR 0151, docs/adr/0034).
ALTER TABLE projects ADD COLUMN project_id TEXT;
