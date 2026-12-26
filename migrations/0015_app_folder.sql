-- The folder of the repository that the app is in, chosen by its person (ADR 0048). NULL: Ship finds the app.
ALTER TABLE projects ADD COLUMN folder TEXT;
