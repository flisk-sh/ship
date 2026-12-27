// "Show in Flisk Search" (docs/adr/0057): what Ship tells Search, and when.
import { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';
import { DeployJob } from '../src/deploy-job.js';
import { handle } from '../src/index.js';
import { appGone, appLive, askAgain, beforeDelete, firstSetting, includedApps, PER_PAGE } from '../src/search.js';
import { callersWithKeys, signServiceJwt, verifyServiceJwt } from '../src/service-jwt.js';
import { fakeD1 } from './d1.js';
import { KID, keyEnv, privateKey, publicKey } from './fleet-key.js';
import { hiddenRepo, publicRepo, tarRepo } from './github-fake.js';
import { sessionCookie } from './session.js';

const SECRET = 'test-session-secret-0123456789abcdef';
const ID = (n) => String(n).padStart(16, '0');
const envWith = (more = {}) => ({ DB: fakeD1(), SESSION_SECRET: SECRET, LOGIN_PUBLIC_KEY: 'AAAA', FLISK_SEARCH: 'on', ...keyEnv, ...more });

// Search, which says yes or fails, and what it was told. Each token is checked as Search checks it.
function fakeSearch(status = 200) {
  const it = { status, told: [] };
  it.searchFetch = async (req) => {
    const action = req.method === 'PUT' ? 'app_live' : 'app_gone';
    const callers = callersWithKeys({ ship: { actions: ['app_live', 'app_gone'], why: ['person', 'cleanup'] } }, { [`FS1_PUB_SHIP_${KID}`]: publicKey });
    const { login, githubId, why } = await verifyServiceJwt(req.headers.get('authorization').slice(7), { callers, aud: 'https://search.flisk.si', action, now: Date.now() / 1000 });
    it.told.push({ action, id: new URL(req.url).pathname.split('/').pop(), login, githubId, why, body: req.method === 'PUT' ? await req.json() : null });
    if (it.status === 0) throw new Error('no answer');
    return Response.json({}, { status: it.status });
  };
  return it;
}
const add = (env, n, over = {}, deploy = {}) => {
  const p = { id: ID(n), owner: 'octo', repo: `app${n}`, user_login: 'octo', user_id: 7, slug: `app${n}-octo`, created_at: '2026-12-01', target: 'fleet', search: 'on', ...over };
  const put = (table, row) => env.DB.raw.run(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`, Object.values(row));
  put('projects', p);
  if (deploy) put('deployments', { id: `d${n}`, project_id: p.id, status: 'live', log: '', created_at: '2026-12-02', static: 1, slept: 0, ...deploy });
  return p.id;
};
const setting = (env, id) => env.DB.raw.query('SELECT search FROM projects WHERE id = ?').get(id)?.search;
const pending = (env) => env.DB.raw.query('SELECT project_id, tries FROM search_gone').all();
const run = async (env, method, path, body, opts = {}, who = { login: 'octo', id: 7 }) => handle(new Request(`https://ship.test${path}`, {
  method, headers: { cookie: (await sessionCookie({ SESSION_SECRET: SECRET }, who)).split(';')[0], 'x-flisk-account': String(who.id), 'content-type': 'application/json' }, body: body && JSON.stringify(body),
}), env, { fetchImpl: async () => Response.json({ pods: [], connections: {} }), githubFetch: publicRepo, ...opts });

describe('an app that is up', () => {
  test('its address, its id and if it sleeps are sent for its owner, and nothing else', async () => {
    const env = envWith();
    const search = fakeSearch();
    await appLive(env, add(env, 1), search);
    await appLive(env, add(env, 2, {}, { static: 0 }), search);
    await appLive(env, add(env, 3, { target: 'sevalla' }, { static: 0 }), search);
    expect(search.told[0]).toEqual({ action: 'app_live', id: ID(1), login: 'octo', githubId: 7, why: 'person', body: { url: 'https://app1-octo.app.flisk.si', sleeps: false } });
    expect(search.told.map((t) => t.body.sleeps)).toEqual([false, true, false]);
  });
  test('the short name is the address when there is one', async () => {
    const env = envWith();
    const search = fakeSearch();
    const id = add(env, 1);
    env.DB.raw.run("INSERT INTO short_names (id, name, project_id, user_login, state, asked_at) VALUES ('n', 'shop', ?, 'octo', 'approved', '2026-12-01')", [id]);
    await appLive(env, id, search);
    expect(search.told[0].body.url).toBe('https://shop.flisk.sh');
  });
  test('an app that is off, old, a practice, not live or without an owner is not told', async () => {
    const env = envWith();
    const search = fakeSearch();
    const ids = [add(env, 1, { search: 'off' }), add(env, 2, { search: null }), add(env, 3, { search: 'new' }), add(env, 4, { target: 'practice' }), add(env, 5, {}, { status: 'failed' }), add(env, 6, { user_id: 0 }), add(env, 7, { user_id: null })];
    for (const id of ids) await appLive(env, id, search);
    expect(search.told).toEqual([]);
  });
  test('without a key, a binding or the switch in wrangler.toml nothing is sent', async () => {
    const search = fakeSearch();
    const env = envWith({ [`FS1_KEY_${KID}`]: undefined });
    const id = add(env, 1);
    await appLive(env, id, search);
    await appGone(env, id, search);
    const other = envWith();
    await appLive(other, add(other, 1));
    const off = envWith({ FLISK_SEARCH: 'off' });
    await appLive(off, add(off, 1), search);
    expect(search.told).toEqual([]);
    expect(pending(env)).toEqual([]);
  });
});

test('a deploy tells Search when it is live, and stays live when Search is down', async () => {
  for (const status of [200, 500, 0]) {
    const env = envWith();
    const search = fakeSearch(status);
    const id = add(env, 1, {}, null);
    env.DB.raw.run("INSERT INTO deployments (id, project_id, status, log, created_at) VALUES ('d', ?, 'queued', '', '2026-12-02')", [id]);
    const githubFetch = (url) => (url.startsWith('https://codeload.github.com/') ? tarRepo({ 'index.html': '<h1>Hi</h1>' }) : publicRepo());
    await new DeployJob({}, env).run({ id, owner: 'octo', repo: 'app1', slug: 'app1-octo', target: 'fleet', user_id: 7 }, 'd', 'octo', { githubFetch, ...search });
    expect(env.DB.raw.query('SELECT status FROM deployments').get().status).toBe('live');
    expect(search.told.map((t) => t.action)).toEqual(['app_live']);
  }
});

describe('an app that is gone', () => {
  test('Ship says it as itself, and asks again, later and later, until Search says yes', async () => {
    const env = envWith();
    const search = fakeSearch(500);
    await appGone(env, ID(1), search, 0);
    expect(search.told).toEqual([{ action: 'app_gone', id: ID(1), login: 'flisk-ship', githubId: undefined, why: 'cleanup', body: null }]);
    expect(await askAgain(env, search, 60_000)).toBe(true);
    expect(search.told).toHaveLength(1);
    expect(await askAgain(env, search, 121_000)).toBe(true);
    expect(pending(env)).toEqual([{ project_id: ID(1), tries: 2 }]);
    search.status = 200;
    expect(await askAgain(env, search, 121_000 + 4 * 60_000)).toBe(false);
    expect(search.told).toHaveLength(3);
    expect(pending(env)).toEqual([]);
  });
  test('an app that comes back is not removed by an old call', async () => {
    const env = envWith();
    const search = fakeSearch(500);
    const id = add(env, 1);
    await appGone(env, id, search);
    expect(await askAgain(env, search, Date.now() + 1e9)).toBe(false);
    expect(search.told).toHaveLength(1);
    // The same while it sleeps, when nothing is live.
    const asleep = add(env, 2, {}, { static: 0, status: 'stopped', slept: 1 });
    await appGone(env, asleep, search);
    expect(await askAgain(env, search, Date.now() + 1e9)).toBe(false);
    expect(search.told).toHaveLength(2);
  });
  test('an app that is turned off while Search hears that it is up is removed again', async () => {
    const env = envWith();
    const search = fakeSearch();
    const id = add(env, 1);
    const slow = { searchFetch: async (req) => { env.DB.raw.run("UPDATE projects SET search = 'off'"); return search.searchFetch(req); } };
    await appLive(env, id, slow);
    expect(search.told.map((x) => x.action)).toEqual(['app_live', 'app_gone']);
  });
  test('a delete that breaks off half way still removes the app from Search', async () => {
    const env = envWith();
    const search = fakeSearch();
    const id = add(env, 1);
    await beforeDelete(env, { id, search: 'on' }, search);
    expect(await askAgain(env, search)).toBe(false);
    expect(search.told.map((x) => x.action)).toEqual(['app_gone']);
  });
  test('stopping, turning off and deleting say it; a stored site that stays online after a stop does not', async () => {
    const env = envWith();
    const search = fakeSearch();
    const [stopped, stays, off, gone, never] = [add(env, 1, {}, { static: 0 }), add(env, 2), add(env, 3), add(env, 4), add(env, 5, { search: 'off' })];
    expect((await run(env, 'POST', `/api/projects/${stopped}/stop`, {}, search)).status).toBe(200);
    expect((await run(env, 'POST', `/api/projects/${stays}/stop`, {}, search)).status).toBe(200);
    expect((await run(env, 'PUT', `/api/projects/${off}/search`, { on: false }, search)).status).toBe(200);
    expect((await run(env, 'DELETE', `/api/projects/${gone}`, undefined, search)).status).toBe(204);
    expect((await run(env, 'DELETE', `/api/projects/${never}`, undefined, search)).status).toBe(204);
    expect(search.told.map((t) => [t.action, t.id])).toEqual([['app_gone', stopped], ['app_gone', off], ['app_gone', gone]]);
  });
});

describe('the setting', () => {
  test('its owner changes it, and nobody else', async () => {
    const env = envWith();
    const search = fakeSearch();
    const id = add(env, 1, { search: 'off' });
    expect((await run(env, 'PUT', `/api/projects/${id}/search`, { on: true }, search, { login: 'eve', id: 8 })).status).toBe(404);
    expect((await run(env, 'PUT', `/api/projects/${id}/search`, { on: 'yes' }, search)).status).toBe(400);
    expect(setting(env, id)).toBe('off');
    expect((await run(env, 'PUT', `/api/projects/${id}/search`, { on: true }, search)).status).toBe(200);
    expect(setting(env, id)).toBe('on');
    expect(search.told.map((t) => t.action)).toEqual(['app_live']);
  });
  test('the first deploy turns it on for a public repository and off for any other', async () => {
    for (const [fetchImpl, is] of [[publicRepo, 'on'], [hiddenRepo, 'off'], [async () => { throw new Error('down'); }, 'off']]) {
      const env = envWith();
      const id = add(env, 1, { search: 'new' }, null);
      await firstSetting(env, { id, owner: 'octo', repo: 'app1' }, 'octo', fetchImpl);
      expect(setting(env, id)).toBe(is);
    }
  });
  test('a new project waits for its first deploy, and the switch in the form keeps it out', async () => {
    const env = envWith();
    const search = fakeSearch();
    const started = { startJob: async () => ({ ok: true }), githubFetch: (url) => (url.startsWith('https://codeload.github.com/') ? tarRepo({ 'index.html': 'x' }) : publicRepo()), ...search };
    const one = (await (await run(env, 'POST', '/api/projects', { repo: 'octo/one', search: 'auto' }, started)).json()).id;
    const two = (await (await run(env, 'POST', '/api/projects', { repo: 'octo/two', search: false }, started)).json()).id;
    expect([setting(env, one), setting(env, two)]).toEqual(['new', 'off']);
    expect((await run(env, 'POST', `/api/projects/${one}/deploy`, {}, started)).status).toBe(202);
    expect((await run(env, 'POST', `/api/projects/${two}/deploy`, {}, started)).status).toBe(202);
    expect([setting(env, one), setting(env, two)]).toEqual(['on', 'off']);
    // The same repository once more, with the switch off.
    await run(env, 'POST', '/api/projects', { repo: 'octo/one' }, started);
    expect(setting(env, one)).toBe('on');
    await run(env, 'POST', '/api/projects', { repo: 'octo/one', search: false }, started);
    expect(setting(env, one)).toBe('off');
    expect(search.told.map((t) => t.action)).toEqual(['app_gone']);
    await run(env, 'POST', '/api/projects', { repo: 'octo/one', search: true }, started);
    expect(setting(env, one)).toBe('on');
  });
  test('who deploys without having seen the question, as through an agent, is asked later', async () => {
    const env = envWith();
    const { id } = await (await run(env, 'POST', '/api/projects', { repo: 'octo/one' })).json();
    expect(setting(env, id)).toBeNull();
  });
  test('a new address is told at once', async () => {
    const env = envWith();
    const search = fakeSearch();
    const id = add(env, 1);
    env.DB.raw.run("INSERT INTO short_names (id, name, project_id, user_login, state, asked_at) VALUES ('n', 'shop', ?, 'octo', 'approved', '2026-12-01')", [id]);
    expect((await run(env, 'PUT', `/api/projects/${id}/short`, { name: null }, search)).status).toBe(200);
    expect(search.told.map((t) => t.body.url)).toEqual(['https://app1-octo.app.flisk.si']);
  });
  test('one press answers for all apps from before it, of this person only', async () => {
    const env = envWith();
    const search = fakeSearch();
    const [old, asleep, off, theirs] = [add(env, 1, { search: null }), add(env, 2, { search: null }, { static: 0, status: 'stopped', slept: 1 }), add(env, 3, { search: 'off' }), add(env, 4, { search: null, user_login: 'eve', user_id: 8 })];
    expect(await (await run(env, 'PUT', '/api/search', { on: true }, search)).json()).toEqual({ changed: 2 });
    expect([old, asleep, off, theirs].map((id) => setting(env, id))).toEqual(['on', 'on', 'off', null]);
    expect(search.told.map((t) => t.id)).toEqual([old]);
    expect(await (await run(env, 'PUT', '/api/search', { on: false }, search, { login: 'eve', id: 8 })).json()).toEqual({ changed: 1 });
    expect(setting(env, theirs)).toBe('off');
  });
  test('the migration leaves the projects of before out, with the same columns as schema.sql', () => {
    const db = new Database(':memory:');
    db.exec("CREATE TABLE projects (id TEXT PRIMARY KEY); INSERT INTO projects VALUES ('a')");
    db.exec(readFileSync(new URL('../migrations/0016_flisk_search.sql', import.meta.url), 'utf8'));
    expect(db.query('SELECT * FROM projects').get()).toEqual({ id: 'a', search: null });
    const columns = (d) => d.query('PRAGMA table_info(search_gone)').all();
    expect(columns(db)).toEqual(columns(fakeD1().raw));
  });
});

describe('the list for Search', () => {
  const ask = async (env, over = {}, path = '/service/apps') => {
    const jwt = await signServiceJwt({ iss: 'search', kid: KID, aud: 'https://ship.flisk.si', login: 'flisk-search', action: 'app_list', why: 'cleanup', ...over }, privateKey, Date.now() / 1000);
    return handle(new Request(`https://ship.flisk.si${path}`, { headers: { authorization: `Bearer ${jwt}` } }), env);
  };
  const env0 = () => envWith({ [`FS1_PUB_SEARCH_${KID}`]: publicKey, [`FS1_PUB_CONNECTORS_${KID}`]: publicKey });
  test('the included apps that are up or asleep, without whose they are', async () => {
    const env = env0();
    add(env, 1);
    add(env, 2, {}, { static: 0, status: 'stopped', slept: 1 });
    add(env, 3, {}, { static: 0, status: 'stopped' });
    add(env, 4, { search: 'off' });
    add(env, 5, { search: null });
    add(env, 6, { target: 'practice' });
    // It slept once, and the deploy after that failed: no visit brings it back.
    const broken = add(env, 7, {}, { static: 0, status: 'stopped', slept: 1 });
    env.DB.raw.run("INSERT INTO deployments (id, project_id, status, log, created_at) VALUES ('later', ?, 'failed', '', '2026-12-03')", [broken]);
    expect(await (await ask(env)).json()).toEqual({ next: null, apps: [
      { id: ID(1), url: 'https://app1-octo.app.flisk.si', sleeps: false, state: 'live', since: '2026-12-02' },
      { id: ID(2), url: 'https://app2-octo.app.flisk.si', sleeps: true, state: 'asleep', since: '2026-12-02' },
    ] });
  });
  test('a long list comes in parts', async () => {
    const env = env0();
    env.DB.raw.transaction(() => { for (let n = 1; n <= PER_PAGE + 1; n++) add(env, n); })();
    const first = await includedApps(env);
    expect([first.apps.length, first.next]).toEqual([PER_PAGE, ID(PER_PAGE)]);
    expect(await (await ask(env, {}, `/service/apps?after=${first.next}`)).json()).toMatchObject({ apps: [{ id: ID(PER_PAGE + 1) }], next: null });
  });
  test('only Search gets it, and Search gets nothing else', async () => {
    const env = env0();
    expect((await ask(env, { login: 'octo' })).status).toBe(401);
    expect((await ask(env, { iss: 'connectors', login: 'octo', why: 'approved' })).status).toBe(401);
    expect((await ask(env, {}, '/api/projects')).status).toBe(401);
    expect((await run(env, 'GET', '/service/apps', undefined, {}, { login: 'flisk-search', id: 9 })).status).toBe(401);
  });
});
