// Rows are matched by GitHub id as well as login, because a login can pass to someone else (docs/adr/0032).
import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { fillIds } from '../src/people.js';
import { hasUserKey, saveUserKey } from '../src/secrets.js';
import { sessionCookie } from '../src/session.js';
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

async function signIn(env, userId) {
  const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const b64u = (buf) => Buffer.from(buf).toString('base64url');
  env.LOGIN_PUBLIC_KEY = b64u(await crypto.subtle.exportKey('raw', pair.publicKey));
  const payload = b64u(new TextEncoder().encode(JSON.stringify({ aud: ORIGIN, exp: Date.now() / 1000 + 60, login: 'sample', id: userId })));
  const token = `${payload}.${b64u(await crypto.subtle.sign('Ed25519', pair.privateKey, new TextEncoder().encode(payload)))}`;
  return handle(new Request(`${ORIGIN}/auth/done?s=x&flisk_token=${token}`, { headers: { cookie: '__Host-ship_state=x' } }), env);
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
    addProject(env);
    addProject(env, { id: 'b'.repeat(16), userId: 3 });
    env.DB.raw.run(`INSERT INTO short_names (id, name, project_id, user_login, state, asked_at) VALUES ('1', 'n', '${ID}', 'sample', 'waiting', '1')`);
    env.DB.raw.run("INSERT INTO user_keys (user_login, provider, key_enc, updated_at) VALUES ('sample', 'sevalla', 'x', '1')");
    expect((await signIn(env, 7)).status).toBe(303);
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
      ['PUT', `/api/projects/${ID}/provider`, { provider: null }],
    ]) expect([path, (await call(env, 7, method, path, body)).status]).toEqual([path, 404]);
    expect((await call(env, 7, 'GET', '/api/keys')).body.sevalla).toBe(false);
    await call(env, 7, 'DELETE', '/api/keys/sevalla');
    expect(await hasUserKey(env.DB, 'sample', 'sevalla', 3)).toBe(true);
    // Adding the same repository makes their own project, not the other one's.
    const made = await call(env, 7, 'POST', '/api/projects', { repo: `o/${ID}` });
    expect(made.status).toBe(201);
    // The key's place is per login, so their own key takes it over.
    expect(await saveUserKey(env, 'sample', 'sevalla', 'test-key-other', { id: 7 })).toBe(true);
    expect(await hasUserKey(env.DB, 'sample', 'sevalla', 3)).toBe(false);
  });

  test('a row without an id still belongs to the login', async () => {
    const env = newEnv();
    addProject(env);
    expect((await call(env, 7, 'GET', '/api/projects')).body.projects.map((p) => p.id)).toEqual([ID]);
    expect((await call(env, 7, 'GET', `/api/projects/${ID}/secrets`)).status).toBe(200);
  });
});

describe('the one-time fill', () => {
  const github = (answer, asked = []) => async (url) => { asked.push(url); return answer(); };
  const account = () => Response.json({ id: 9, created_at: '2025-06-01T00:00:00Z' });

  test('fills rows newer than the account and leaves a reused name empty, without naming anyone', async () => {
    const env = newEnv();
    addProject(env, { at: '2025-01-01T00:00:00.000Z' });
    addProject(env, { id: 'b'.repeat(16), at: '2025-07-01T00:00:00.000Z' });
    const asked = [], lines = [];
    const opts = { fetchImpl: github(account, asked), log: (l) => lines.push(l), now: Date.parse('2026-01-01') };
    expect(await fillIds(env, opts)).toBe(false);
    expect([idOf(env), idOf(env, 'b'.repeat(16))]).toEqual([null, 9]);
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
    await fillIds(env, { fetchImpl: github(account) });
    expect(idOf(env)).toBeNull();
    addProject(env, { id: 'b'.repeat(16), at: new Date(Date.now() + 1000).toISOString() });
    await fillIds(env, { fetchImpl: github(account) });
    expect(idOf(env, 'b'.repeat(16))).toBe(9);
  });

  test('a few logins at a time', async () => {
    const env = newEnv();
    for (let i = 0; i < 7; i++) addProject(env, { id: String(i).repeat(16), login: `sample-${i}`, at: '2025-07-01T00:00:00.000Z' });
    const asked = [];
    expect(await fillIds(env, { fetchImpl: github(account, asked) })).toBe(true);
    expect(asked.length).toBe(5);
    expect(await fillIds(env, { fetchImpl: github(account, asked) })).toBe(false);
    expect(asked.length).toBe(7);
  });
});
