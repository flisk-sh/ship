-- The names of the database addresses Ship made up for this deploy, 'DATABASE_URL,MONGODB_URI': those databases are lost with the pod
-- (ADR 0042). NULL when it started none, and for deploys from before this column.
ALTER TABLE deployments ADD COLUMN pod_databases TEXT;
