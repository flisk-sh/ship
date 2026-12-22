// Whose a row is (docs/adr/0032). Rows are written under a GitHub login, and a login can pass to someone else, so they also keep
// the numeric GitHub id. A row with an id belongs only to that id; a row without one is still matched by its login.
import { LOGIN } from './session.js';

// The mark on a row that is older than the account that has its login now: it was someone else's, and nobody who signs in
// gets it. No GitHub account has id 0.
export const NOT_THEIRS = 0;

// Goes after a `user_login = ?` test. Bind the id twice. A null id is a caller that only knows the login (a service call).
export const owns = (alias = '') => `${alias}user_id IS NOT ${NOT_THEIRS} AND (? IS NULL OR ${alias}user_id IS NULL OR ${alias}user_id = ?)`;
export const OWNS = owns();

// The tables a person owns rows in, each with the column that says how old a row is.
const TABLES = [['projects', 'created_at'], ['short_names', 'asked_at'], ['user_keys', 'updated_at']];

// Gives the login's rows without an id to the account that has the login now. An older row gets the mark instead.
// Returns how many were marked.
async function settle(db, login, { id, created }) {
  const results = await db.batch(TABLES.flatMap(([table, at]) => [
    db.prepare(`UPDATE ${table} SET user_id = ${NOT_THEIRS} WHERE user_login = ? AND user_id IS NULL AND ${at} < ?`).bind(login, created),
    db.prepare(`UPDATE ${table} SET user_id = ? WHERE user_login = ? AND user_id IS NULL`).bind(id, login),
  ]));
  return results.reduce((n, r, i) => (i % 2 ? n : n + r.meta.changes), 0);
}

const PER_RUN = 5;
// Logins with a row without an id that no lookup has covered yet: a row newer than the last lookup is looked up again.
const PENDING = `SELECT login FROM (${TABLES.map(([table, at]) => `SELECT user_login AS login, ${at} AS at FROM ${table} WHERE user_id IS NULL AND user_login <> ''`).join(' UNION ALL ')}) r
  WHERE NOT EXISTS (SELECT 1 FROM id_lookups l WHERE l.login = r.login AND l.checked_at >= r.at) GROUP BY login LIMIT ?`;

// The account that has this login now: { id, created }, null when there is none, undefined when GitHub gave no answer.
async function lookUp(env, login, fetchImpl) {
  if (!LOGIN.test(login)) return null;
  const ask = (headers) => fetchImpl(`https://api.github.com/users/${login}`, {
    headers: { 'user-agent': 'flisk-ship', accept: 'application/vnd.github+json', ...headers },
    signal: AbortSignal.timeout(3000),
  });
  try {
    let res = await ask(env.GITHUB_TOKEN ? { authorization: `Bearer ${env.GITHUB_TOKEN}` } : {});
    if (res.status === 401 && env.GITHUB_TOKEN) res = await ask({});
    if (res.status === 404) return null;
    const body = res.ok ? await res.json() : null;
    const created = Date.parse(body?.created_at);
    return Number.isSafeInteger(body?.id) && Number.isFinite(created) ? { id: body.id, created: new Date(created).toISOString() } : undefined;
  } catch {
    return undefined;
  }
}

// At sign-in: the person's rows without an id become theirs, if they are no older than their account. GitHub is asked only when
// there is such a row. Without an answer nothing changes and the fill below tries later.
export async function claimRows(env, { login, id }, { fetchImpl = fetch } = {}) {
  const unfilled = TABLES.map(([table]) => `EXISTS (SELECT 1 FROM ${table} WHERE user_login = ?1 AND user_id IS NULL)`).join(' OR ');
  if (!(await env.DB.prepare(`SELECT 1 AS some WHERE ${unfilled}`).bind(login).first())) return;
  const account = await lookUp(env, login, fetchImpl);
  if (account?.id === id) await settle(env.DB, login, account);
}

// Fills ids for rows from before ids were stored, a few logins at a time. Returns whether any are left to look up.
// A row older than the GitHub account that has its login now was someone else's and gets the mark. A 404 stays empty.
// Nothing about a person is logged.
export async function fillIds(env, { fetchImpl = fetch, now = Date.now(), log = console.log } = {}) {
  const { results = [] } = await env.DB.prepare(PENDING).bind(PER_RUN + 1).all();
  for (const { login } of results.slice(0, PER_RUN)) {
    const account = await lookUp(env, login, fetchImpl);
    // Rate limit or GitHub trouble: nothing is recorded, so a later run asks again.
    if (account === undefined) return true;
    const reused = account ? await settle(env.DB, login, account) : 0;
    if (!account) log(JSON.stringify({ id_fill: 'no GitHub account' }));
    else if (reused) log(JSON.stringify({ id_fill: 'login reused, rows marked as not theirs', rows: reused }));
    await env.DB.prepare('INSERT INTO id_lookups (login, checked_at) VALUES (?, ?) ON CONFLICT(login) DO UPDATE SET checked_at = excluded.checked_at')
      .bind(login, new Date(now).toISOString()).run();
  }
  return results.length > PER_RUN;
}
