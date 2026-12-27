// What Ship tells Flisk Search (docs/adr/0057): this app is up at this address, or this app is gone. Search reads the pages by itself.
// The person decides with "Show in Flisk Search" (`projects.search`). Search gets an address, the project's id and if the app sleeps:
// no repository, no log, no name of a person.
// Without FLISK_SEARCH = "on" (wrangler.toml), the SEARCH binding and a key from flisk-sh/secrets nothing is sent. Nothing here throws at a deploy or makes it fail.
import { domainOf } from './domain.js';
import { isSearchOn, stopAfterMinutes } from './overview.js';
import { NOT_THEIRS, OWNS } from './people.js';
import { readRepoFor } from './private-repo.js';
import { newestKey, signServiceJwt } from './service-jwt.js';
import { shortDomainOf } from './short-name.js';
import { SHORT_OF_P } from './short-requests.js';
import { startWatch } from './watch.js';

export const ORIGIN = 'https://search.flisk.si';
const WAIT_MS = 2000;
// That an app is gone is about nobody, so Ship says it as itself.
const SHIP = 'flisk-ship';
const MINUTE = 60_000;
const LONGEST_MS = 6 * 60 * MINUTE;
// Each is a request, and one run of the watcher may make only so many (src/watch.js).
const AGAIN_PER_RUN = 5;
const TOLD_AT_ONCE = 10;
export const PER_PAGE = 500;

const isReady = (env, opts) => Boolean(isSearchOn(env) && (opts.searchFetch || env.SEARCH) && newestKey(env));

// True when Search said yes.
async function tell(env, opts, method, id, { login, githubId, action, why }, body) {
  try {
    const key = newestKey(env);
    const jwt = await signServiceJwt({ iss: 'ship', kid: key.kid, aud: ORIGIN, login, githubId, action, why }, key.privateKey, Date.now() / 1000);
    const req = new Request(`${ORIGIN}/service/apps/${id}`, {
      method,
      headers: { authorization: `Bearer ${jwt}`, 'content-type': 'application/json', 'user-agent': 'flisk-ship' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(WAIT_MS),
    });
    const res = await (opts.searchFetch ? opts.searchFetch(req) : env.SEARCH.fetch(req));
    await res.body?.cancel();
    if (!res.ok) console.error(JSON.stringify({ search: action, status: res.status }));
    return res.ok;
  } catch (e) {
    console.error(JSON.stringify({ search: action, error: e?.message }));
    return false;
  }
}

const addressOf = (p) => shortDomainOf(p.short) || domainOf(p.slug);
// A machine is stopped a while after its deploy; stored pages and an app on Sevalla are not.
const sleeps = (env, p) => !p.static && p.target !== 'sevalla' && stopAfterMinutes(env) > 0;

// Up, or asleep and woken by the next visit, as src/wake.js decides it. `p` is a row of projects.
const LAST = "(SELECT d.id FROM deployments d WHERE d.project_id = p.id AND NOT (d.pushed = 1 AND d.status = 'failed') ORDER BY d.created_at DESC, d.rowid DESC LIMIT 1)";
const INCLUDED = `p.search = 'on' AND p.slug IS NOT NULL AND p.target <> 'practice' AND p.user_id IS NOT ${NOT_THEIRS}
  AND (EXISTS (SELECT 1 FROM deployments d WHERE d.project_id = p.id AND d.status = 'live')
    OR EXISTS (SELECT 1 FROM deployments d WHERE d.id = ${LAST} AND (d.status IN ('queued', 'running') OR (d.status = 'stopped' AND d.slept = 1) OR (d.status = 'failed' AND d.woken = 1))))`;

/** The app is up. Says nothing when its person keeps it out of Search or when nothing is live. A lost call is found by `includedApps`. */
export async function appLive(env, projectId, opts = {}) {
  if (!isReady(env, opts)) return;
  const p = await env.DB.prepare(`SELECT p.id, p.slug, p.target, p.user_login, p.user_id, ${SHORT_OF_P} AS short, d.static FROM projects p JOIN deployments d ON d.project_id = p.id AND d.status = 'live'
    WHERE p.id = ? AND p.search = 'on' AND p.slug IS NOT NULL AND p.target <> 'practice' ORDER BY d.created_at DESC, d.rowid DESC LIMIT 1`).bind(projectId).first();
  // Old rows without the person's GitHub id (0) or without any: Search could not say whose the app is.
  if (!p?.user_id) return;
  await tell(env, opts, 'PUT', p.id, { login: p.user_login, githubId: p.user_id, action: 'app_live', why: 'person' }, { url: addressOf(p), sleeps: sleeps(env, p) });
  // Turned off or deleted while this call was on its way: it may have arrived after the one that removes the app.
  const now = await env.DB.prepare('SELECT search FROM projects WHERE id = ?').bind(p.id).first();
  if (now?.search !== 'on') await appGone(env, p.id, opts);
}

const forget = async (env, opts, { project_id: id, tries }, now) => {
  if (await tell(env, opts, 'DELETE', id, { login: SHIP, action: 'app_gone', why: 'cleanup' })) {
    await env.DB.prepare('DELETE FROM search_gone WHERE project_id = ?').bind(id).run();
    return true;
  }
  await env.DB.prepare('UPDATE search_gone SET tries = tries + 1, next_at = ? WHERE project_id = ?').bind(now + Math.min(2 ** (tries + 1) * MINUTE, LONGEST_MS), id).run();
  return false;
};

/** The app must leave Search: stopped by its person, deleted, or turned off. Written down first, so it is asked again until Search says yes. */
export async function appGone(env, projectId, opts = {}, now = Date.now()) {
  if (!isReady(env, opts)) return;
  await env.DB.prepare('INSERT INTO search_gone (project_id) VALUES (?) ON CONFLICT(project_id) DO UPDATE SET tries = 0, next_at = 0').bind(projectId).run();
  if (!(await forget(env, opts, { project_id: projectId, tries: 0 }, now))) await startWatch(env);
}

/** Before a project's rows go: what has to be told is written down while the project is still there. Then delete, then `appGone`. */
export async function beforeDelete(env, project, opts = {}) {
  if (project.search !== 'on' || !isReady(env, opts)) return;
  await env.DB.batch([
    env.DB.prepare("UPDATE projects SET search = 'off' WHERE id = ?").bind(project.id),
    env.DB.prepare('INSERT OR IGNORE INTO search_gone (project_id) VALUES (?)').bind(project.id),
  ]);
}

/** What Search has not confirmed, from the watcher's alarm. Returns whether something is still left. */
export async function askAgain(env, opts = {}, now = Date.now()) {
  if (!isReady(env, opts)) return false;
  const { results = [] } = await env.DB.prepare(`SELECT project_id, tries FROM search_gone WHERE next_at <= ? ORDER BY next_at LIMIT ${AGAIN_PER_RUN}`).bind(now).all();
  for (const row of results) {
    // Turned on again meanwhile: it is not gone any more.
    const isBack = await env.DB.prepare(`SELECT 1 AS back FROM projects p WHERE p.id = ? AND ${INCLUDED}`).bind(row.project_id).first();
    if (isBack) await env.DB.prepare('DELETE FROM search_gone WHERE project_id = ?').bind(row.project_id).run();
    else await forget(env, opts, row, now);
  }
  return Boolean(await env.DB.prepare('SELECT 1 AS some FROM search_gone LIMIT 1').first());
}

/** What `search` starts as, from what the caller of POST /api/projects said. Said nothing: the person has not seen the question, so Ship asks later. */
export const startSetting = (said) => ({ auto: 'new', true: 'on', false: 'off' })[String(said)] ?? null;

/** The first deploy decides: in for a public repository, out for a private one or when GitHub did not say. */
export async function firstSetting(env, project, login, fetchImpl) {
  const { state } = await readRepoFor(env, project, login, fetchImpl);
  await env.DB.prepare("UPDATE projects SET search = ? WHERE id = ? AND search = 'new'").bind(state === 'public' ? 'on' : 'off', project.id).run();
}

/** Every project of this person from before the setting. Returns how many. */
export async function putAll(env, { login, id }, on, opts = {}) {
  const { results = [] } = await env.DB.prepare(`UPDATE projects SET search = ? WHERE user_login = ? AND ${OWNS} AND search IS NULL AND target <> 'practice' RETURNING id`).bind(on ? 'on' : 'off', login, id, id).all();
  // The rest is found by Search in the list.
  if (on) await Promise.all(results.slice(0, TOLD_AT_ONCE).map((p) => appLive(env, p.id, opts)));
  return results.length;
}

/** For Search, once a day: the apps whose person included them, also the sleeping ones. `since` is the start of the last deploy that worked.
 *  { apps: [{ id, url, sleeps, state, since }], next } */
export async function includedApps(env, after) {
  const { results = [] } = await env.DB.prepare(`SELECT p.id, p.slug, p.target, ${SHORT_OF_P} AS short, d.static, d.status, d.created_at FROM projects p
    LEFT JOIN deployments d ON d.id = (SELECT l.id FROM deployments l WHERE l.project_id = p.id AND (l.status = 'live' OR l.slept = 1) ORDER BY l.status = 'live' DESC, l.created_at DESC, l.rowid DESC LIMIT 1)
    WHERE p.id > ? AND ${INCLUDED} ORDER BY p.id LIMIT ${PER_PAGE}`).bind(after || '').all();
  return {
    apps: results.map((p) => ({ id: p.id, url: addressOf(p), sleeps: sleeps(env, p), state: p.status === 'live' ? 'live' : 'asleep', since: p.created_at })),
    next: results.length === PER_PAGE ? results.at(-1).id : null,
  };
}
