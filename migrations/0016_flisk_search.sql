-- "Show in Flisk Search" (ADR 0057): 'on' or 'off'. 'new': not deployed yet, the first deploy decides by the repository.
-- NULL: nobody has asked its person yet, as for every project from before this. It stays out until they press "Add my apps to Search".
ALTER TABLE projects ADD COLUMN search TEXT;

-- Apps that Search must forget and has not confirmed yet. Asked again until it does. Nothing here says whose the app was.
CREATE TABLE IF NOT EXISTS search_gone (
  project_id TEXT PRIMARY KEY,
  tries INTEGER NOT NULL DEFAULT 0,
  -- When to ask next, in ms.
  next_at INTEGER NOT NULL DEFAULT 0
);
