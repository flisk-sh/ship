-- slept: ship itself stopped this deploy, so a visit may start it again. woken: a visit made this deploy (ADR 0014).
ALTER TABLE deployments ADD COLUMN slept INTEGER NOT NULL DEFAULT 0;
ALTER TABLE deployments ADD COLUMN woken INTEGER NOT NULL DEFAULT 0;
UPDATE deployments SET slept = 1 WHERE status = 'stopped' AND log LIKE '%so it stops costing%';
