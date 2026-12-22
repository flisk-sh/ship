// Whose a row is (docs/adr/0032). Rows are written under a GitHub login, and a login can pass to someone else, so they also keep
// the numeric GitHub id. A row with an id belongs only to that id; a row without one is still matched by its login.
import { LOGIN } from './session.js';

// Goes after a `user_login = ?` test. Bind the id twice. A null id is a caller that only knows the login (a service call).
export const owns = (alias = '') => `(? IS NULL OR ${alias}user_id IS NULL OR ${alias}user_id = ?)`;
export const OWNS = owns();

// The tables a person owns rows in, each with the column that says how old a row is.
const TABLES = [['projects', 'created_at'], ['short_names', 'asked_at'], ['user_keys', 'updated_at']];

// At sign-in: give the person's rows their id, only where none is stored.
export async function claimRows(db, { login, id }) {
  await db.batch(TABLES.map(([table]) => db.prepare(`UPDATE ${table} SET user_id = ? WHERE user_login = ? AND user_id IS NULL`).bind(id, login)));
}

const PER_RUN = 5;
// Logins with a row without an id that no lookup has covered yet: a row newer than the last lookup is looked up again.
const PENDING = `SELECT login FROM (${TABLES.map(([table, at]) => `SELECT user_login AS login, ${at} AS at FROM ${table} WHERE user_id IS NULL AND user_login <> ''`).join(' UNION ALL ')}) r
  WHERE NOT EXISTS (SELECT 1 FROM id_lookups l WHERE l.login = r.login AND l.checked_at >= r.at) GROUP BY login LIMIT ?`;

async function askGitHub(env, login, fetchImpl) {
  if (!LOGIN.test(login)) return { status: 404 };
  const ask = (headers) => fetchImpl(`https://api.github.com/users/${login}`, {
    headers: { 'user-agent': 'flisk-ship', accept: 'application/vnd.github+json', ...headers },
  });
  const res = await ask(env.GITHUB_TOKEN ? { authorization: `Bearer ${env.GITHUB_TOKEN}` } : {});
  return res.status === 401 && env.GITHUB_TOKEN ? ask({}) : res;
}

// Fills ids for rows from before ids were stored, a few logins at a time. Returns whether any are left to look up.
// A row older than the GitHub account that has its login now was someone else's: it stays without an id. So does a 404.
// Nothing about a person is logged.
export async function fillIds(env, { fetchImpl = fetch, now = Date.now(), log = console.log } = {}) {
  const { results = [] } = await env.DB.prepare(PENDING).bind(PER_RUN + 1).all();
  for (const { login } of results.slice(0, PER_RUN)) {
    let account = null;
    try {
      const res = await askGitHub(env, login, fetchImpl);
      if (res.status !== 404) {
        const body = res.ok ? await res.json() : null;
        const created = Date.parse(body?.created_at);
        // Rate limit or GitHub trouble: nothing is recorded, so a later run asks again.
        if (!Number.isSafeInteger(body?.id) || !Number.isFinite(created)) return true;
        account = { id: body.id, created: new Date(created).toISOString() };
      }
    } catch {
      return true;
    }
    let reused = 0;
    for (const [table, at] of TABLES) {
      if (account) await env.DB.prepare(`UPDATE ${table} SET user_id = ? WHERE user_login = ? AND user_id IS NULL AND ${at} >= ?`).bind(account.id, login, account.created).run();
      const left = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_login = ? AND user_id IS NULL`).bind(login).first();
      reused += account ? left.n : 0;
    }
    if (!account) log(JSON.stringify({ id_fill: 'no GitHub account' }));
    else if (reused) log(JSON.stringify({ id_fill: 'login reused, rows left without an id', rows: reused }));
    await env.DB.prepare('INSERT INTO id_lookups (login, checked_at) VALUES (?, ?) ON CONFLICT(login) DO UPDATE SET checked_at = excluded.checked_at')
      .bind(login, new Date(now).toISOString()).run();
  }
  return results.length > PER_RUN;
}
