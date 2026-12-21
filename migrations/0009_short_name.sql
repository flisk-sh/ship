-- The short address a person picked for a project, <short>.flisk.sh (ADR 0018). NULL means none.
ALTER TABLE projects ADD COLUMN short TEXT;
-- A name belongs to one project at a time (ADR 0019).
CREATE UNIQUE INDEX IF NOT EXISTS projects_short ON projects(short) WHERE short IS NOT NULL;
