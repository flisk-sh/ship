-- Service tokens already used for a change (docs/adr/0030). A row is only needed until the token ends, 60 seconds.
CREATE TABLE IF NOT EXISTS service_tokens (
  jti TEXT PRIMARY KEY,
  exp INTEGER NOT NULL
);
