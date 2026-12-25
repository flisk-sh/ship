// A practice deploy: the routes a practice token of the platform may use (flisk-sh/connectors ADR 0151, lane B3).
// It shows the steps of a deploy and starts nothing: no Fleet call, no Sevalla, no GitHub write, no public route, no cost.
//
//   rows     in projects and deployments, under the owner practice:<practice id> (user_login), with user_id 0 (nobody's), target
//            'practice', no slug (so no host name reaches them) and practice_used. Nothing ordinary reads them: every ordinary
//            query asks for a person's user_id or login.
//   steps    the log fills in as time goes by, when the deploy is read, and it ends "live" at an address that cannot exist
//            (.invalid, RFC 2606). There is no job and no alarm.
//   sweep    each practice call first deletes the practice rows nobody used for 7 days, so they cannot pile up.
//   routes   the six of the caller list. Any other path answers 404, and an ordinary token never gets here.
import { deployError, deployStep } from './deploy-steps.js';
import { lastDeployments } from './overview.js';
import { targetOf } from './targets.js';
import { parseRepo } from './validate.js';

export const KEEP_MS = 7 * 24 * 3600_000;
export const STEP_MS = 2000;
// What a practice session may hold, so a loop cannot fill the database.
export const MAX_PROJECTS = 10;
export const MAX_DEPLOYMENTS = 30;

const OWNER = /^practice:practice-[0-9a-f]{12}$/;
const ID = /^[0-9a-f]{16}$/;
const NOT_THEIRS = 0;
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');

// The address of a practice deploy. `.invalid` never resolves, whatever anybody does.
export const practiceHost = (deploymentId) => `${deploymentId.slice(0, 8)}.practice.invalid`;

// The lines of a deploy, each with the time after the start when it appears. The first says what this is.
export const stepsOf = (repo, deploymentId) => [
  'practice: these are the steps of a deploy. Nothing is started, nothing is public, nothing costs money.',
  'start pod',
  `clone ${repo}`,
  'node app: build (practice, nothing runs)',
  'wait for port 3000',
  'share port',
  `live at https://${practiceHost(deploymentId)}/ (not a real address)`,
].map((line, i) => [line, i * STEP_MS]);

/** Deletes the practice rows not used for 7 days. */
export async function sweep(db, now) {
  const old = 'SELECT id FROM projects WHERE practice_used IS NOT NULL AND practice_used < ?';
  await db.prepare(`DELETE FROM deployments WHERE project_id IN (${old})`).bind(now - KEEP_MS).run();
  await db.prepare('DELETE FROM projects WHERE practice_used IS NOT NULL AND practice_used < ?').bind(now - KEEP_MS).run();
}

// Writes the lines that are due and, at the last one, the end of the deploy. Reading is how time passes here.
async function advance(db, row, repo, now) {
  if (row.status !== 'queued' && row.status !== 'running') return row;
  const age = now - Date.parse(row.created_at);
  const steps = stepsOf(repo, row.id);
  const due = steps.filter(([, at]) => age >= at);
  const done = due.length === steps.length;
  const log = `${due.map(([line]) => line).join('\n')}\n`;
  const status = done ? 'live' : 'running';
  const url = done ? `https://${practiceHost(row.id)}/` : null;
  if (log !== row.log || status !== row.status) await db.prepare('UPDATE deployments SET status = ?, log = ?, url = ? WHERE id = ?').bind(status, log, url, row.id).run();
  return { ...row, status, log, url };
}

const tail = (log) => String(log || '').split('\n').slice(-30).join('\n');

export async function practiceRoute(env, path, method, request, { owner, action }) {
  // The token's owner is made from a practice id in service-jwt.js. This is the second look, because it is the only key to the rows.
  if (!OWNER.test(owner)) return json({ error: 'not found' }, 404);
  const db = env.DB;
  const now = Date.now();
  await sweep(db, now);
  await db.prepare('UPDATE projects SET practice_used = ? WHERE user_login = ? AND practice_used IS NOT NULL').bind(now, owner).run();
  const mine = (id) => db.prepare('SELECT id, owner, repo, target FROM projects WHERE id = ? AND user_login = ? AND practice_used IS NOT NULL').bind(id, owner).first();

  if (method === 'GET' && path === '/api/projects' && action === 'project_list') {
    const { results: projects = [] } = await db.prepare('SELECT id, owner, repo FROM projects WHERE user_login = ? AND practice_used IS NOT NULL ORDER BY created_at DESC, rowid DESC').bind(owner).all();
    const { results: deploys = [] } = await db.prepare(`SELECT d.id, d.project_id, d.status, d.created_at, d.log FROM deployments d JOIN projects p ON p.id = d.project_id
      WHERE p.user_login = ? AND p.practice_used IS NOT NULL ORDER BY d.created_at DESC, d.rowid DESC`).bind(owner).all();
    const list = [];
    for (const p of projects) {
      const last = deploys.find((d) => d.project_id === p.id);
      const seen = last ? await advance(db, { ...last }, `${p.owner}/${p.repo}`, now) : null;
      list.push({
        id: p.id, sleeping: false, repo: `${p.owner}/${p.repo}`, target: 'practice', provider: null, fliskProjectId: null,
        deployId: last?.id || null, status: seen?.status || null, static: false, url: seen?.status === 'live' ? seen.url : null,
        domain: seen?.status === 'live' ? practiceHost(last.id) : null, shortDomain: null, runningPods: 0, maxCost: 0, pod: null,
      });
    }
    return json({ stopAfterMinutes: 0, podsKnown: true, practice: true, projects: list });
  }

  if (method === 'POST' && path === '/api/projects' && action === 'project_create') {
    const body = await request.json().catch(() => ({}));
    const parsed = parseRepo(typeof body?.repo === 'string' ? body.repo : '');
    if (!parsed) return json({ error: 'Repository must look like owner/repo or https://github.com/owner/repo.' }, 400);
    const had = await db.prepare('SELECT id, owner, repo, target FROM projects WHERE user_login = ? AND practice_used IS NOT NULL AND lower(owner) = lower(?) AND lower(repo) = lower(?)').bind(owner, parsed.owner, parsed.repo).first();
    if (had) return json({ id: had.id, owner: had.owner, repo: had.repo, target: 'practice' }, 200);
    const { n } = await db.prepare('SELECT COUNT(*) AS n FROM projects WHERE user_login = ? AND practice_used IS NOT NULL').bind(owner).first();
    if (n >= MAX_PROJECTS) return json({ error: `A practice session holds ${MAX_PROJECTS} projects. Reset practice to start again.` }, 409);
    const id = newId();
    await db.prepare('INSERT INTO projects (id, owner, repo, user_login, user_id, slug, created_at, target, practice_used) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)')
      .bind(id, parsed.owner, parsed.repo, owner, NOT_THEIRS, new Date(now).toISOString(), 'practice', now).run();
    return json({ id, ...parsed, target: 'practice' }, 201);
  }

  let m = /^\/api\/projects\/([^/]+)\/(deploy|stop)$/.exec(path);
  if (method === 'POST' && m && action === (m[2] === 'deploy' ? 'project_deploy' : 'project_stop')) {
    const project = ID.test(m[1]) ? await mine(m[1]) : null;
    if (!project) return json({ error: 'not found' }, 404);
    const target = targetOf(project);
    if (m[2] === 'stop') {
      const busy = await db.prepare("SELECT 1 AS busy FROM deployments WHERE project_id = ? AND status IN ('queued', 'running') LIMIT 1").bind(project.id).first();
      if (busy) return json({ error: 'a deploy is still running; stop it after it finishes' }, 409);
      await target.stop(env, project);
      return json({ stopped: true });
    }
    const { n } = await db.prepare('SELECT COUNT(*) AS n FROM deployments d JOIN projects p ON p.id = d.project_id WHERE p.user_login = ? AND p.practice_used IS NOT NULL').bind(owner).first();
    if (n >= MAX_DEPLOYMENTS) return json({ error: `A practice session holds ${MAX_DEPLOYMENTS} deploys. Reset practice to start again.` }, 429);
    const id = newId();
    if (!(await target.admit(db, project, id, new Date(now).toISOString()))) return json({ error: 'a deploy is still running' }, 409);
    await target.run(env, { project, deploymentId: id });
    return json({ id }, 202);
  }

  m = /^\/api\/projects\/([^/]+)\/deployments$/.exec(path);
  if (method === 'GET' && m && action === 'deployment_list') {
    const project = ID.test(m[1]) ? await mine(m[1]) : null;
    return project ? json({ deployments: await lastDeployments(db, project.id) }) : json({ error: 'not found' }, 404);
  }

  m = /^\/api\/deployments\/([^/]+)$/.exec(path);
  if (method === 'GET' && m && action === 'deployment_read') {
    if (!ID.test(m[1])) return json({ error: 'not found' }, 404);
    const row = await db.prepare(`SELECT d.id, d.project_id, d.status, d.url, d.log, d.created_at, p.owner, p.repo FROM deployments d JOIN projects p ON p.id = d.project_id
      WHERE d.id = ? AND p.user_login = ? AND p.practice_used IS NOT NULL`).bind(m[1], owner).first();
    if (!row) return json({ error: 'not found' }, 404);
    const d = await advance(db, row, `${row.owner}/${row.repo}`, now);
    return json({
      id: d.id, projectId: d.project_id, target: 'practice', status: d.status, url: d.status === 'live' ? d.url : null,
      domain: d.status === 'live' ? practiceHost(d.id) : null, shortDomain: null, log: tail(d.log), step: deployStep(d.log), reason: d.status === 'failed' ? deployError(d.log) : null,
      static: false, startedAt: d.created_at,
    });
  }
  return json({ error: 'not found' }, 404);
}
