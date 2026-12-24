-- The numeric GitHub id next to the login, in every table where a person owns rows (docs/adr/0032).
ALTER TABLE projects ADD COLUMN user_id INTEGER;
ALTER TABLE short_names ADD COLUMN user_id INTEGER;
ALTER TABLE user_keys ADD COLUMN user_id INTEGER;

-- Logins already asked about, so the one-time fill does not ask again for rows it had to leave empty.
CREATE TABLE IF NOT EXISTS id_lookups (
  login TEXT PRIMARY KEY,
  checked_at TEXT NOT NULL
);
