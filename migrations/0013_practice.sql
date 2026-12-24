-- A practice row (flisk-sh/connectors ADR 0151, lane B3): a project of a practice session. Its owner is practice:<practice id> in
-- user_login, its user_id is 0 (nobody's: no sweep asks GitHub about it), and practice_used is when a practice call last used it, in ms.
-- Rows not used for 7 days are deleted by the next practice call. NULL for every ordinary project.
ALTER TABLE projects ADD COLUMN practice_used INTEGER;
CREATE INDEX IF NOT EXISTS projects_practice ON projects(practice_used) WHERE practice_used IS NOT NULL;
