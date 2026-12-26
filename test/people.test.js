// Rows are matched by GitHub id as well as login, because a login can pass to someone else (docs/adr/0032).
import { publicRepo } from './github-fake.js';
import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { OWNS, fillIds } from '../src/people.js';
import { wakeOnVisit } from '../src/wake.js';
import { checkPushes } from '../src/watch.js';
import { hasUserKey, saveUserKey } from '../src/secrets.js';
import { sessionCookie } from './session.js';
import { fakeD1 } from './d1.js';

const ORIGIN = 'https://ship.test';
const ID = 'a'.repeat(16);
const newEnv = () => ({ DB: fakeD1(), SESSION_SECRET: 'test-session-secret-0123456789abcdef', SECRETS_KEY: 'test-secrets-key-0123456789abcdef', PUBLIC_ORIGIN: ORIGIN });
const addProject = (env, { id = ID, login = 'sample', userId = null, at = '2025-01-01T00:00:00.000Z' } = {}) =>
  env.DB.raw.query("INSERT INTO projects (id, owner, repo, user_login, user_id, slug, created_at) VALUES (?, 'o', ?, ?, ?, ?, ?)").run(id, id, login, userId, id, at);
const idOf = (env, id = ID) => env.DB.raw.query('SELECT user_id FROM projects WHERE id = ?').get(id).user_id;

async function call(env, userId, method, path, body) {
  const cookie = (await sessionCookie(env, { login: 'sample', id: userId })).split(';')[0];
  const res = await handle(new Request(`${ORIGIN}${path}`, { method, headers: { cookie, 'x-flisk-account': String(userId) }, body: body && JSON.stringify(body) }), env, {
    fetchImpl: async () => new Response('{}', { status: 502 }),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const github = (answer, asked = []) => async (url) => { asked.push(url); return answer(); };
const account = (id = 9, created = '2025-06-01T00:00:00Z') => () => Response.json({ id, created_at: created });
const OLD = '2025-01-01T00:00:00.000Z', NEW = '2025-07-01T00:00:00.000Z';

async function signIn(env, userId, fetchImpl = github(account(userId))) {
  const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const b64u = (buf) => Buffer.from(buf).toString('base64url');
  env.LOGIN_PUBLIC_KEY = b64u(await crypto.subtle.exportKey('raw', pair.publicKey));
  const payload = b64u(new TextEncoder().encode(JSON.stringify({ aud: ORIGIN, exp: Date.now() / 1000 + 60, login: 'sample', id: userId })));
  const token = `${payload}.${b64u(await crypto.subtle.sign('Ed25519', pair.privateKey, new TextEncoder().encode(payload)))}`;
  // The whole way: /auth/start, then back from login.flisk.si with its token.
  const start = await handle(new Request(`${ORIGIN}/auth/start`), env);
  const back = new URL(new URL(start.headers.get('location')).searchParams.get('return'));
  back.searchParams.set('flisk_token', token);
  return handle(new Request(back, { headers: { cookie: start.headers.get('set-cookie').split(';')[0] } }), env, { fetchImpl });
}

describe('who owns a row', () => {
  test('a new project and a new key keep the GitHub id', async () => {
    const env = newEnv();
    const made = await call(env, 7, 'POST', '/api/projects', { repo: 'o/r' });
    expect(made.status).toBe(201);
    expect(idOf(env, made.body.id)).toBe(7);
    await saveUserKey(env, 'sample', 'sevalla', 'test-key-value', { id: 7 });
    expect(env.DB.raw.query('SELECT user_id FROM user_keys').get().user_id).toBe(7);
  });

  test('sign-in fills empty ids and leaves stored ones', async () => {
    const env = newEnv();
    addProject(env, { at: NEW });
    addProject(env, { id: 'b'.repeat(16), userId: 3 });
    env.DB.raw.run(`INSERT INTO short_names (id, name, project_id, user_login, state, asked_at) VALUES ('1', 'n', '${ID}', 'sample', 'waiting', '${NEW}')`);
    env.DB.raw.run("INSERT INTO user_keys (user_login, provider, key_enc, updated_at) VALUES ('sample', 'sevalla', 'x', '2025-07-01T00:00:00.000Z')");
    expect((await signIn(env, 7)).status).toBe(302);
    expect([idOf(env), idOf(env, 'b'.repeat(16))]).toEqual([7, 3]);
    expect(env.DB.raw.query('SELECT user_id FROM short_names').get().user_id).toBe(7);
    expect(env.DB.raw.query('SELECT user_id FROM user_keys').get().user_id).toBe(7);
  });

  test("another id's rows are not found", async () => {
    const env = newEnv();
    addProject(env, { userId: 3 });
    await saveUserKey(env, 'sample', 'sevalla', 'test-key-value', { id: 3 });
    env.DB.raw.run(`INSERT INTO deployments (id, project_id, status, log, created_at) VALUES ('${ID}', '${ID}', 'live', '', '1')`);
    expect((await call(env, 7, 'GET', '/api/projects')).body.projects).toEqual([]);
    for (const [method, path, body] of [
      ['POST', `/api/projects/${ID}/deploy`], ['POST', `/api/projects/${ID}/stop`], ['DELETE', `/api/projects/${ID}`],
      ['GET', `/api/projects/${ID}/secrets`], ['GET', `/api/projects/${ID}/short`], ['GET', `/api/deployments/${ID}`],
      ['PUT', `/api/projects/${ID}/provider`, { provider: null }], ['PUT', `/api/projects/${ID}/folder`, { folder: 'web' }],
    ]) expect([path, (await call(env, 7, method, path, body)).status]).toEqual([path, 404]);
    expect((await call(env, 7, 'GET', '/api/keys')).body.sevalla).toBe(false);
    await call(env, 7, 'DELETE', '/api/keys/sevalla');
    expect(await hasUserKey(env.DB, 'sample', 'sevalla', 3)).toBe(true);
    // Adding the same repository makes their own project, not the other one's.
    const made = await call(env, 7, 'POST', '/api/projects', { repo: `o/${ID}` });
    expect(made.status).toBe(201);
  });

  test('a row without an id still belongs to the login', async () => {
    const env = newEnv();
    addProject(env);
    expect((await call(env, 7, 'GET', '/api/projects')).body.projects.map((p) => p.id)).toEqual([ID]);
    expect((await call(env, 7, 'GET', `/api/projects/${ID}/secrets`)).status).toBe(200);
  });
});

describe('a login that passed to someone else', () => {
  const keyRow = (env) => env.DB.raw.query('SELECT user_id, key_enc FROM user_keys').get();
  const addKey = (env, userId, at = OLD) => env.DB.raw.query("INSERT INTO user_keys (user_login, user_id, provider, key_enc, updated_at) VALUES ('sample', ?, 'sevalla', 'sealed', ?)").run(userId, at);

  test('sign-in claims only rows as new as the account and marks older ones', async () => {
    const env = newEnv();
    addProject(env, { at: OLD });
    addProject(env, { id: 'b'.repeat(16), at: NEW });
    addKey(env, null);
    env.DB.raw.run(`INSERT INTO short_names (id, name, project_id, user_login, state, asked_at, until, redirect) VALUES ('1', 'n', '${ID}', 'sample', 'old', '${OLD}', '9999', 1)`);
    await signIn(env, 9);
    expect([idOf(env), idOf(env, 'b'.repeat(16))]).toEqual([0, 9]);
    expect(env.DB.raw.query('SELECT user_id FROM short_names').get().user_id).toBe(0);
    expect(keyRow(env).user_id).toBe(0);
    expect((await call(env, 9, 'GET', '/api/projects')).body.projects.map((p) => p.id)).toEqual(['b'.repeat(16)]);
    expect((await call(env, 9, 'GET', `/api/projects/${ID}/secrets`)).status).toBe(404);
    expect((await call(env, 9, 'GET', '/api/keys')).body.sevalla).toBe(false);
    // Their old name is not the new holder's to take back.
    const short = await call(env, 9, 'PUT', `/api/projects/${'b'.repeat(16)}/short`, { name: 'n' });
    expect(short.status).toBeGreaterThanOrEqual(400);
    // A service call knows only the login and must not reach a marked row either.
    expect(env.DB.raw.query(`SELECT 1 AS seen FROM projects WHERE id = ? AND ${OWNS}`).get(ID, null, null)).toBeNull();
  });

  for (const [name, answer] of [
    ['GitHub is down', () => { throw new Error('down'); }],
    ['GitHub refuses', () => new Response('{}', { status: 403 })],
    ['GitHub has another id for the login', account(8)],
  ]) {
    test(`sign-in claims nothing and goes on when ${name}`, async () => {
      const env = newEnv();
      addProject(env, { at: NEW });
      expect((await signIn(env, 9, github(answer))).status).toBe(302);
      expect(idOf(env)).toBeNull();
    });
  }

  test('sign-in asks GitHub only when a row has no id', async () => {
    const env = newEnv();
    addProject(env, { userId: 9 });
    const asked = [];
    await signIn(env, 9, github(account(), asked));
    expect(asked).toEqual([]);
  });

  test('a key saved under another id, or marked, is never replaced', async () => {
    for (const holder of [3, 0]) {
      const env = newEnv();
      addKey(env, holder);
      addProject(env, { userId: holder });
      env.DB.raw.run("UPDATE projects SET target = 'sevalla', sevalla_app_id = 'app-1'");
      const res = await call(env, 9, 'PUT', '/api/keys/sevalla', { key: 'test-key-other' });
      expect([res.status, res.body.error]).toEqual([409, expect.stringContaining('earlier holder')]);
      expect(await saveUserKey(env, 'sample', 'sevalla', 'test-key-other', { id: 9 })).toBe(false);
      await call(env, 9, 'DELETE', '/api/keys/sevalla');
      expect(keyRow(env)).toEqual({ user_id: holder, key_enc: 'sealed' });
    }
  });

  test('nothing is woken or redeployed for a marked project', async () => {
    const env = newEnv();
    addProject(env, { userId: 0 });
    env.DB.raw.run(`INSERT INTO deployments (id, project_id, status, log, created_at, slept) VALUES ('1', '${ID}', 'stopped', '', '1', 1)`);
    const started = [];
    const opts = { startJob: (p) => started.push(p), fetchImpl: github(account()), githubFetch: publicRepo };
    const visit = new Request('https://x.test/', { headers: { 'sec-fetch-mode': 'navigate' } });
    expect(await wakeOnVisit(env, visit, ID, opts)).toBeNull();
    env.DB.raw.run("UPDATE deployments SET status = 'live'");
    expect(await checkPushes(env, opts)).toBe(false);
    expect(started).toEqual([]);
  });
});

describe('the one-time fill', () => {

  test('fills rows newer than the account and marks a reused name, without naming anyone', async () => {
    const env = newEnv();
    addProject(env, { at: '2025-01-01T00:00:00.000Z' });
    addProject(env, { id: 'b'.repeat(16), at: '2025-07-01T00:00:00.000Z' });
    const asked = [], lines = [];
    const opts = { fetchImpl: github(account(), asked), log: (l) => lines.push(l), now: Date.parse('2026-01-01') };
    expect(await fillIds(env, opts)).toBe(false);
    expect([idOf(env), idOf(env, 'b'.repeat(16))]).toEqual([0, 9]);
    expect(asked).toEqual(['https://api.github.com/users/sample']);
    expect(lines.join()).toContain('login reused');
    expect(lines.join()).not.toContain('sample');
    await fillIds(env, opts);
    expect(asked.length).toBe(1);
  });

  test('a 404 stays empty and is not asked again', async () => {
    const env = newEnv();
    addProject(env);
    const asked = [];
    const opts = { fetchImpl: github(() => new Response('{}', { status: 404 }), asked), log: () => {} };
    await fillIds(env, opts);
    await fillIds(env, opts);
    expect([idOf(env), asked.length]).toEqual([null, 1]);
  });

  test('a rate limit records nothing, so a later run asks again', async () => {
    const env = newEnv();
    addProject(env);
    expect(await fillIds(env, { fetchImpl: github(() => new Response('{}', { status: 403 })) })).toBe(true);
    await fillIds(env, { fetchImpl: github(account()), githubFetch: publicRepo });
    expect(idOf(env)).toBe(0);
    addProject(env, { id: 'b'.repeat(16), at: new Date(Date.now() + 1000).toISOString() });
    await fillIds(env, { fetchImpl: github(account()), githubFetch: publicRepo });
    expect(idOf(env, 'b'.repeat(16))).toBe(9);
  });

  test('a few logins at a time', async () => {
    const env = newEnv();
    for (let i = 0; i < 7; i++) addProject(env, { id: String(i).repeat(16), login: `sample-${i}`, at: '2025-07-01T00:00:00.000Z' });
    const asked = [];
    expect(await fillIds(env, { fetchImpl: github(account(), asked) })).toBe(true);
    expect(asked.length).toBe(5);
    expect(await fillIds(env, { fetchImpl: github(account(), asked) })).toBe(false);
    expect(asked.length).toBe(7);
  });
});
