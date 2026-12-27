// How ship answers account.flisk.si when a person downloads or deletes their data (docs/adr/0033, flisk-sh/connectors ADR 0136).
// The rules of the two calls are in person-data.js, which is shared. This file says what ship keeps and in which order it goes.
import { personData } from './person-data.js';
import { claimRows } from './people.js';
import { firstUse } from './service-callers.js';
import * as jwt from './service-jwt.js';
import { releaseProject } from './short-requests.js';
import { appGone, beforeDelete } from './search.js';
import { shortDomainOf } from './short-name.js';
import { targetOf } from './targets.js';

const HOUR = 3600;
const BACKUP_DAYS = 30;
const rows = async (stmt) => (await stmt.all()).results || [];

// Everything ship stored for one project. What the project runs on must be gone before this.
export async function deleteProjectRows(db, projectId) {
  await db.prepare('DELETE FROM site_files WHERE deployment_id IN (SELECT id FROM deployments WHERE project_id = ?)').bind(projectId).run();
  await db.prepare('DELETE FROM deployments WHERE project_id = ?').bind(projectId).run();
  await db.prepare('DELETE FROM project_secrets WHERE project_id = ?').bind(projectId).run();
  await releaseProject(db, projectId);
  await db.prepare('DELETE FROM projects WHERE id = ?').bind(projectId).run();
}

// Rows are found by the GitHub id only. Old rows under the login get their id first; when GitHub cannot say whose they are, the
// call fails, because "that is all" would not be true.
async function settle(env, { login, githubId }, opts) {
  await claimRows(env, { login, id: githubId }, opts);
  const open = await env.DB.prepare(`SELECT 1 AS open WHERE EXISTS (SELECT 1 FROM projects WHERE user_login = ?1 AND user_id IS NULL)
    OR EXISTS (SELECT 1 FROM short_names WHERE user_login = ?1 AND user_id IS NULL) OR EXISTS (SELECT 1 FROM user_keys WHERE user_login = ?1 AND user_id IS NULL)`).bind(login).first();
  if (open) throw new Error('some rows have no GitHub id yet');
}

async function read(env, person, opts) {
  await settle(env, person, opts);
  const id = person.githubId;
  const projects = await rows(env.DB.prepare('SELECT id, owner, repo, slug, target, provider, folder, search AS show_in_flisk_search, sevalla_app_id, created_at FROM projects WHERE user_id = ? ORDER BY created_at').bind(id));
  const deployments = await rows(env.DB.prepare(`SELECT d.project_id, d.status, d.url, d.sha, d.pod_databases, d.created_at, (SELECT COUNT(*) FROM site_files f WHERE f.deployment_id = d.id) AS stored_files
    FROM deployments d JOIN projects p ON p.id = d.project_id WHERE p.user_id = ? ORDER BY d.created_at`).bind(id));
  const names = await rows(env.DB.prepare('SELECT s.project_id, s.name, s.updated_at FROM project_secrets s JOIN projects p ON p.id = s.project_id WHERE p.user_id = ? ORDER BY s.name').bind(id));
  const of = (list, project) => list.filter((r) => r.project_id === project).map(({ project_id: _, ...rest }) => rest);
  return {
    projects: projects.map(({ id: project, ...p }) => ({ ...p, deployments: of(deployments, project), app_secret_names: of(names, project) })),
    short_names: await rows(env.DB.prepare('SELECT name, state, asked_at, decided_at, reason, until FROM short_names WHERE user_id = ? ORDER BY asked_at').bind(id)),
    saved_keys: await rows(env.DB.prepare('SELECT provider, updated_at FROM user_keys WHERE user_id = ? ORDER BY provider').bind(id)),
    not_in_this_file: ['The values of secrets and keys.', 'Deploy logs, because an app can print a secret. Read them on ship.flisk.si.', 'The files of a stored site. They were built from your repository.'],
  };
}

const busy = (db, id) => db.prepare(`SELECT 1 AS busy FROM deployments d JOIN projects p ON p.id = d.project_id
  WHERE p.user_id = ? AND d.status IN ('queued', 'running') LIMIT 1`).bind(id).first();
const WAIT = { status: 'in_progress', stays: [] };

async function remove(env, person, now, opts) {
  await settle(env, person, opts);
  const { DB: db } = env;
  const id = person.githubId;
  // A running deploy would start a pod that nobody stops later. Nothing is deleted; account asks again.
  if (await busy(db, id)) return WAIT;
  const projects = await rows(db.prepare('SELECT id, target, sevalla_app_id, user_id, user_login, search FROM projects WHERE user_id = ?').bind(id));
  // 1. Stop all of it, before anything is deleted. A stopped pod can be stopped again, so a second try is safe.
  for (const project of projects) {
    const left = await targetOf(project).remove(env, project, project.user_login, opts);
    if (left) throw new Error(left.error);
  }
  // A visit or a push may have started one meanwhile.
  if (await busy(db, id)) return WAIT;
  // 2. Nothing to give back at another company: a Sevalla key is made and ended at Sevalla.
  const keys = await rows(db.prepare('SELECT provider FROM user_keys WHERE user_id = ?').bind(id));
  // 3 and 4. A project's site goes offline with its rows.
  for (const project of projects) {
    await beforeDelete(env, project, opts);
    await deleteProjectRows(db, project.id);
    if (project.search === 'on') await appGone(env, project.id, opts);
  }
  await db.prepare('DELETE FROM user_keys WHERE user_id = ?').bind(id).run();
  const held = await rows(db.prepare("SELECT name, until FROM short_names WHERE user_id = ? AND state = 'old' ORDER BY name").bind(id));
  await db.prepare("DELETE FROM short_names WHERE user_id = ? AND state NOT IN ('old', 'blocked')").bind(id).run();
  // The name stays held, without a word about whose it was.
  await db.prepare("UPDATE short_names SET user_login = '', user_id = NULL, project_id = '', reason = NULL, redirect = 0, reclaim = 0 WHERE user_id = ?").bind(id).run();
  await db.prepare('DELETE FROM id_lookups WHERE login = ?').bind(person.login).run();
  return {
    status: 'completed',
    stays: [
      ...held.map(({ name, until }) => ({ what: `The name ${shortDomainOf(name)}, without yours`, why: 'It is held, so nobody can take it and pretend to be you.', until: until.slice(0, 10) })),
      ...keys.map(({ provider }) => ({ what: `Your API key at ${provider}`, why: 'Ship deleted its copy. Only you can end the key itself, in your account there.', until: null })),
      { what: "Copies in our provider's backups", why: 'They cannot be deleted one by one. They expire by themselves.', until: new Date(now + BACKUP_DAYS * 24 * HOUR * 1000).toISOString().slice(0, 10) },
    ],
  };
}

// The people deleted in the last hour, in the table of used tokens: a row there goes away by itself after its time.
const recent = async (db, seconds) => (await db.prepare("SELECT COUNT(*) AS n FROM service_tokens WHERE jti LIKE 'person:%' AND exp > ?").bind(seconds).first()).n;
async function countDelete(db, { githubId }, seconds) {
  await db.prepare('INSERT INTO service_tokens (jti, exp) VALUES (?, ?) ON CONFLICT(jti) DO UPDATE SET exp = excluded.exp').bind(`person:${githubId}`, seconds + HOUR).run();
  return recent(db, seconds);
}

// The answer to /person-data, or null for every other path.
export function personRoute(env, request, opts = {}) {
  const now = opts.now ?? Date.now();
  const seconds = Math.floor(now / 1000);
  return personData(request, {
    jwt, env, now, service: 'ship', origin: env.PUBLIC_ORIGIN || 'https://ship.flisk.si',
    read: (person) => read(env, person, opts),
    remove: (person) => remove(env, person, now, opts),
    firstUse: (used) => firstUse(env.DB, used, seconds),
    countDelete: (person) => countDelete(env.DB, person, seconds),
    recent: () => recent(env.DB, seconds),
  });
}
