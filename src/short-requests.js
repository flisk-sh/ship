// Who holds which short name (table short_names). A person asks, an approver decides (ADR 0022). A name that was in use is
// held for its person for 30 days, and after a change it sends visitors to the new one (ADR 0026).
import { OWNS } from './people.js';
import { HELD, checkName, isFliskSite, nameWithLogin, plainName, shortDomainOf, suggestNames } from './short-name.js';
import { fliskRepos, fliskUses } from './flisk-names.js';
import { domainOf } from './domain.js';

export const NAMES_PER_PERSON = 5;
export const WAITING_PER_PERSON = 3;
const HOLD_DAYS = 30;
const DAY = 24 * 3600 * 1000;
const iso = (ms) => new Date(ms).toISOString();
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
const TRY_AGAIN = 'Ship could not check this name right now. Try again in a minute.';

// The GitHub logins that may approve, from SHIP_APPROVERS in wrangler.toml. Checked on the server for every request.
export const isApprover = (env, login) => !!login && String(env.SHIP_APPROVERS || '').toLowerCase().split(/[\s,]+/).filter(Boolean).includes(login.toLowerCase());

// The working short name of project p, for use inside a query that has a projects row called p.
export const SHORT_OF_P = `(SELECT s.name FROM short_names s WHERE s.project_id = p.id AND s.state = 'approved'
  AND (s.until IS NULL OR s.until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))`;

// Moves on what time has ended: old requests, names Flisk takes back, and names held long enough.
export async function expire(db, now = Date.now()) {
  await db.batch([
    db.prepare("UPDATE short_names SET state = 'ended' WHERE state = 'waiting' AND asked_at <= ?").bind(iso(now - HOLD_DAYS * DAY)),
    db.prepare("UPDATE short_names SET state = 'old', redirect = 1, reclaim = 0, until = ? WHERE state = 'approved' AND until <= ?").bind(iso(now + HOLD_DAYS * DAY), iso(now)),
    db.prepare("UPDATE short_names SET state = 'ended' WHERE state = 'old' AND until <= ?").bind(iso(now)),
  ]);
}

// What a visit to <name>.flisk.sh gets: { slug }, { redirect: address } or null.
export async function resolveShort(db, name, now = Date.now()) {
  const row = await db.prepare(`SELECT s.state, s.redirect, s.project_id, p.slug FROM short_names s JOIN projects p ON p.id = s.project_id
    WHERE s.name = ? AND s.state IN ('approved', 'old') AND (s.until IS NULL OR s.until > ?) LIMIT 1`).bind(name, iso(now)).first();
  if (!row) return null;
  if (row.state === 'approved') return row.slug ? { slug: row.slug } : null;
  if (!row.redirect) return null;
  const next = await db.prepare("SELECT name FROM short_names WHERE project_id = ? AND state = 'approved' AND (until IS NULL OR until > ?)").bind(row.project_id, iso(now)).first();
  return next ? { redirect: shortDomainOf(next.name) } : null;
}

const current = (db, projectId) => db.prepare("SELECT id, name, until, reason FROM short_names WHERE project_id = ? AND state = 'approved'").bind(projectId).first();
const holder = (db, name) => db.prepare(`SELECT id, name, project_id, user_login, user_id, state, reclaim FROM short_names WHERE name = ? AND state IN ${HELD}`).bind(name).first();

// What the Share tab shows for one project.
export async function shortInfo(db, project, login, now = Date.now()) {
  await expire(db, now);
  const have = await current(db, project.id);
  const last = await db.prepare("SELECT name, state, reason FROM short_names WHERE project_id = ? ORDER BY state = 'waiting' DESC, COALESCE(decided_at, asked_at) DESC, rowid DESC LIMIT 1").bind(project.id).first();
  const plain = plainName(project.repo);
  const held = plain && await holder(db, plain);
  return {
    short: have?.name || null,
    shortDomain: shortDomainOf(have?.name),
    leaving: have?.until ? { until: have.until, reason: have.reason, offer: nameWithLogin(have.name, login) } : null,
    // Only news: what waits, or the last answer when nothing happened after it.
    request: last && ['waiting', 'refused', 'blocked'].includes(last.state) ? last : null,
    taken: held && held.project_id !== project.id ? plain : null,
    suggestions: await suggestNames(db, project.repo, { owner: project.owner, login }),
  };
}

// Makes request `id` the project's working name. The name it had before goes on to the new one for 30 days.
// Nothing changes unless the request is still in one of `from`.
async function grant(db, id, projectId, from, by, now) {
  const ready = `EXISTS (SELECT 1 FROM short_names n WHERE n.id = ? AND n.state = '${from}')`;
  const res = await db.batch([
    db.prepare(`UPDATE short_names SET state = 'old', redirect = 1, reclaim = CASE WHEN until IS NULL THEN 1 ELSE 0 END, until = ?
      WHERE project_id = ? AND state = 'approved' AND ${ready}`).bind(iso(now + HOLD_DAYS * DAY), projectId, id),
    db.prepare(`UPDATE short_names SET state = 'approved', project_id = ?, decided_at = ?, decided_by = ?, reason = NULL, until = NULL, redirect = 0, reclaim = 1
      WHERE id = ? AND state = '${from}'`).bind(projectId, iso(now), by, id),
  ]);
  return res[1].meta.changes === 1;
}

// A person asks for a name. Answers { state: 'waiting' | 'approved' } or { status, error, suggestions }.
export async function askName(env, project, login, name, opts = {}, now = Date.now()) {
  const db = env.DB, who = { owner: project.owner, login };
  await expire(db, now);
  const no = async (status, error, wanted = name) => {
    const free = await suggestNames(db, String(wanted).slice(0, 100), who);
    return { status, error, suggestions: free.length ? free : await suggestNames(db, project.repo, who) };
  };
  const bad = checkName(name);
  if (bad) return typeof name === 'string' ? no(400, bad) : { status: 400, error: bad, suggestions: [] };

  const has = await holder(db, name), have = await current(db, project.id);
  if (has?.project_id === project.id && has.state === 'approved') return { state: 'approved' };
  if (has?.project_id === project.id && has.state === 'waiting') return { state: 'waiting' };
  // The same login under another GitHub id is another person.
  const id = opts.id ?? null;
  const theirs = !!has && has.user_login === login && (id === null || has.user_id === null || has.user_id === id);
  const mine = theirs && has.state === 'old' && has.reclaim === 1;
  if (has && !mine) {
    const other = theirs && has.state !== 'blocked' && has.project_id !== project.id
      && await db.prepare('SELECT owner, repo FROM projects WHERE id = ?').bind(has.project_id).first();
    return no(409, other ? `Your project ${other.owner}/${other.repo} already uses or asked for ${name}.` : `${name} is taken.`);
  }

  const counts = await db.prepare(`SELECT COUNT(DISTINCT project_id) AS names, COALESCE(SUM(state = 'waiting'), 0) AS waiting FROM short_names
    WHERE user_login = ? AND ${OWNS} AND project_id <> ? AND state IN ('waiting', 'approved')`).bind(login, id, id, project.id).first();
  if (counts.names >= NAMES_PER_PERSON) return { status: 409, error: `You already have ${NAMES_PER_PERSON} short names. Remove one first.`, suggestions: [] };

  const uses = await fliskUses(env, name, opts.fetchImpl);
  if (uses === null) return { status: 503, error: TRY_AGAIN, suggestions: [] };
  if (uses !== 'free') return no(409, uses);

  // Their own name from the last 30 days comes back at once.
  if (mine) return (await grant(db, has.id, project.id, 'old', login, now)) ? { state: 'approved' } : no(409, `${name} is taken.`);

  // Flisk is taking this project's name back: the offered replacement needs no new approval (ADR 0025).
  const offered = !!have?.until && name === nameWithLogin(have.name, login);
  if (!offered && counts.waiting >= WAITING_PER_PERSON) return { status: 409, error: `You already have ${WAITING_PER_PERSON} requests waiting.`, suggestions: [] };
  const requestId = newId();
  try {
    await db.batch([
      db.prepare("UPDATE short_names SET state = 'ended' WHERE project_id = ? AND state = 'waiting'").bind(project.id),
      db.prepare("INSERT INTO short_names (id, name, project_id, user_login, user_id, state, asked_at) VALUES (?, ?, ?, ?, ?, 'waiting', ?)").bind(requestId, name, project.id, login, id, iso(now)),
    ]);
  } catch (e) {
    // The unique index decides between two people asking at the same moment.
    if (/unique/i.test(String(e?.message))) return no(409, `${name} is taken.`);
    throw e;
  }
  if (offered && await grant(db, requestId, project.id, 'waiting', 'ship', now)) return { state: 'approved' };
  return { state: 'waiting' };
}

export const cancelRequest = (db, projectId) => db.prepare("UPDATE short_names SET state = 'ended' WHERE project_id = ? AND state = 'waiting'").bind(projectId).run();

// The person removes the working name: it stops at once and is held for them.
export const removeName = (db, projectId, now = Date.now()) => db.prepare(`UPDATE short_names SET state = 'old', redirect = 0,
  reclaim = CASE WHEN until IS NULL THEN 1 ELSE 0 END, until = ? WHERE project_id = ? AND state = 'approved'`).bind(iso(now + HOLD_DAYS * DAY), projectId).run();

// The project is deleted: no address works any more and nothing waits.
export async function releaseProject(db, projectId, now = Date.now()) {
  await removeName(db, projectId, now);
  await cancelRequest(db, projectId);
  await db.prepare("UPDATE short_names SET redirect = 0 WHERE project_id = ? AND state = 'old'").bind(projectId).run();
}

export const waitingCount = async (db) => (await db.prepare("SELECT COUNT(*) AS n FROM short_names WHERE state = 'waiting'").first()).n;

// The approver's page: what waits, and every name in use, marked when Flisk has since taken the same name.
export async function approverList(env, opts = {}, now = Date.now()) {
  await expire(env.DB, now);
  const { results = [] } = await env.DB.prepare(`SELECT s.id, s.name, s.state, s.user_login AS login, s.asked_at AS askedAt, s.until, s.reason, p.owner, p.repo, p.slug,
      (SELECT c.name FROM short_names c WHERE c.project_id = s.project_id AND c.state = 'approved' AND c.id <> s.id) AS replaces
    FROM short_names s JOIN projects p ON p.id = s.project_id WHERE s.state IN ('waiting', 'approved') ORDER BY s.asked_at`).all();
  const repos = await fliskRepos(env, opts.fetchImpl);
  const rows = results.map(({ owner, repo, slug, ...r }) => ({
    ...r,
    repo: `${owner}/${repo}`,
    ownRepo: owner.toLowerCase() === r.login.toLowerCase(),
    long: domainOf(slug),
    clash: isFliskSite(r.name) || !!repos?.has(r.name),
    others: results.filter((o) => o.login === r.login && o.id !== r.id && o.state === 'approved').map((o) => o.name),
  }));
  return { fliskKnown: !!repos, waiting: rows.filter((r) => r.state === 'waiting'), names: rows.filter((r) => r.state === 'approved') };
}

// approve and refuse a request; takeback (30 days' notice) and block (at once, for abuse) a name in use.
export async function decide(env, id, { action, reason }, by, opts = {}, now = Date.now()) {
  const db = env.DB;
  await expire(db, now);
  const why = typeof reason === 'string' ? reason.trim().slice(0, 300) : '';
  const row = await db.prepare('SELECT id, name, project_id, state FROM short_names WHERE id = ?').bind(id).first();
  if (!row) return { status: 404, error: 'not found' };
  const gone = { status: 409, error: 'This changed meanwhile. Reload the page.' };
  if (action === 'approve') {
    if (row.state !== 'waiting') return gone;
    const uses = checkName(row.name) || await fliskUses(env, row.name, opts.fetchImpl);
    if (uses === null) return { status: 503, error: TRY_AGAIN };
    if (uses !== 'free') return { status: 409, error: `${uses} Refuse this request.` };
    return (await grant(db, id, row.project_id, 'waiting', by, now)) ? { state: 'approved' } : gone;
  }
  const how = {
    refuse: ['waiting', "state = 'refused'", []],
    takeback: ['approved', 'until = ?', [iso(now + HOLD_DAYS * DAY)]],
    block: ['approved', "state = 'blocked', until = NULL", []],
  }[action];
  if (!how) return { status: 400, error: 'action must be approve, refuse, takeback or block' };
  if (!why) return { status: 400, error: 'Write a short reason. The person sees it.' };
  const [from, set, args] = how;
  const res = await db.prepare(`UPDATE short_names SET ${set}, reason = ?, decided_at = ?, decided_by = ? WHERE id = ? AND state = '${from}'${action === 'takeback' ? ' AND until IS NULL' : ''}`)
    .bind(...args, why, iso(now), by, id).run();
  return res.meta.changes ? { state: { refuse: 'refused', takeback: 'approved', block: 'blocked' }[action] } : gone;
}
