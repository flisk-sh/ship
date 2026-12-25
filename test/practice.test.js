import { afterEach, beforeAll, describe, expect, setSystemTime, spyOn, test } from 'bun:test';
import { handle } from '../src/index.js';
import { KEEP_MS, MAX_DEPLOYMENTS, MAX_PROJECTS, STEP_MS, practiceHost, stepsOf } from '../src/practice.js';
import { CALLERS } from '../src/service-callers.js';
import { signServiceJwt } from '../src/service-jwt.js';
import { TARGET_NAMES, TARGETS, targetOf } from '../src/targets.js';
import { fakeD1 } from './d1.js';
import { keyEnv } from './fleet-key.js';
import { sessionCookie } from './session.js';

const KID = '202612241300';
const AUD = 'https://ship.flisk.si';
const SESSION = 'practice-0123456789ab';
const OWNER = `practice:${SESSION}`;
const b64u = (buf) => Buffer.from(buf).toString('base64url');
let pair;
beforeAll(async () => {
  const p = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  pair = { priv: b64u(await crypto.subtle.exportKey('pkcs8', p.privateKey)), pub: b64u(await crypto.subtle.exportKey('raw', p.publicKey)) };
});
afterEach(() => setSystemTime());

// What counts as "started": any call out of this Worker. A practice call may not make one.
function outside() {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (...a) => { calls.push(String(a[0]?.url ?? a[0])); throw new Error('no network in practice'); };
  return { calls, restore: () => { globalThis.fetch = real; }, opts: { fetchImpl: async (...a) => { calls.push(String(a[0]?.url ?? a[0])); throw new Error('no network in practice'); }, platformFetch: async () => { calls.push('platform'); throw new Error('no'); }, stopPod: async () => { calls.push('stopPod'); throw new Error('no'); } } };
}
const env0 = () => ({ PUBLIC_ORIGIN: AUD, DB: fakeD1(), SESSION_SECRET: 'test-session-secret-0123456789abcdef', LOGIN_PUBLIC_KEY: 'AAAA', SECRETS_KEY: 'x'.repeat(32), ...keyEnv, [`FS1_PUB_PLATFORM_${KID}`]: pair.pub, [`FS1_PUB_ACCOUNT_${KID}`]: pair.pub });
const practiceToken = (action, over = {}) => signServiceJwt({ iss: 'platform', kid: KID, aud: AUD, login: SESSION, action, why: 'person', mode: 'practice', ...over }, pair.priv, Date.now() / 1000);
const plainToken = (action, over = {}) => signServiceJwt({ iss: 'platform', kid: KID, aud: AUD, login: 'octo', githubId: 7, action, why: 'person', ...over }, pair.priv, Date.now() / 1000);
const quiet = async (run) => { const spies = ['log', 'warn', 'error'].map((k) => spyOn(console, k).mockImplementation(() => {})); try { return await run(); } finally { for (const s of spies) s.mockRestore(); } };
const send = async (env, method, path, jwt, body, opts) => {
  const res = await quiet(() => handle(new Request(AUD + path, { method, headers: { authorization: `Bearer ${await_(jwt)}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }), env, opts ?? {}));
  return { status: res.status, body: await res.json().catch(() => null) };
};
const await_ = (t) => t;
const as = async (env, method, path, action, body, over, opts) => send(env, method, path, await practiceToken(action, over), body, opts);
const rows = (env, sql, ...a) => env.DB.raw.query(sql).all(...a);

describe('a practice project', () => {
  test('is created, listed, deployed step by step to an address that is not real, and stopped, with nothing started', async () => {
    const env = env0();
    const out = outside();
    try {
      const made = await as(env, 'POST', '/api/projects', 'project_create', { repo: 'octo/salon' }, {}, out.opts);
      expect(made.status).toBe(201);
      expect(made.body).toMatchObject({ owner: 'octo', repo: 'salon', target: 'practice' });
      const row = rows(env, 'SELECT * FROM projects')[0];
      expect(row).toMatchObject({ user_login: OWNER, user_id: 0, slug: null, target: 'practice', provider: null, sevalla_app_id: null });
      expect(row.practice_used).toBeGreaterThan(0);

      const listed = await as(env, 'GET', '/api/projects', 'project_list', undefined, {}, out.opts);
      expect(listed.body.projects).toEqual([expect.objectContaining({ id: made.body.id, repo: 'octo/salon', target: 'practice', deployId: null, status: null, domain: null, pod: null, runningPods: 0, maxCost: 0 })]);

      const deploy = await as(env, 'POST', `/api/projects/${made.body.id}/deploy`, 'project_deploy', undefined, {}, out.opts);
      expect(deploy.status).toBe(202);
      const start = Date.now(); // after the deploy row was made, so the first read is never before it
      const read = (at) => { setSystemTime(new Date(start + at)); return as(env, 'GET', `/api/deployments/${deploy.body.id}`, 'deployment_read', undefined, {}, out.opts); };
      const first = (await read(0)).body;
      expect(first).toMatchObject({ status: 'running', target: 'practice', url: null, domain: null, step: 0 });
      expect(first.log).toContain('practice: these are the steps of a deploy. Nothing is started');
      const mid = (await read(3 * STEP_MS)).body;
      expect(mid).toMatchObject({ status: 'running', step: 2 });
      expect(mid.log).toContain('clone octo/salon');
      const done = (await read(6 * STEP_MS)).body;
      expect(done).toMatchObject({ status: 'live', step: 3, domain: practiceHost(deploy.body.id), url: `https://${practiceHost(deploy.body.id)}/` });
      expect(done.url).toMatch(/\.practice\.invalid\/$/);
      expect(done.log).toContain('(not a real address)');
      const past = (login) => as(env, 'GET', `/api/projects/${made.body.id}/deployments`, 'deployment_list', undefined, login ? { login } : {}, out.opts);
      expect((await past()).body.deployments).toEqual([{ id: deploy.body.id, status: 'live', startedAt: expect.any(String), pushed: false, woken: false, commit: null, reason: null }]);
      expect((await past('practice-aaaaaaaaaaaa')).status).toBe(404);
      const after = (await as(env, 'GET', '/api/projects', 'project_list', undefined, {}, out.opts)).body.projects[0];
      expect(after).toMatchObject({ status: 'live', deployId: deploy.body.id, domain: practiceHost(deploy.body.id) });

      expect((await as(env, 'POST', `/api/projects/${made.body.id}/stop`, 'project_stop', undefined, {}, out.opts)).body).toEqual({ stopped: true });
      expect(rows(env, 'SELECT status FROM deployments')[0].status).toBe('stopped');
      // Not one call went out of this Worker: no Fleet, no Sevalla, no GitHub, no platform, no pod to stop.
      expect(out.calls).toEqual([]);
      expect(rows(env, 'SELECT * FROM site_files')).toEqual([]);
      expect(rows(env, 'SELECT * FROM short_names')).toEqual([]);
      expect(rows(env, 'SELECT * FROM project_secrets')).toEqual([]);
      expect(rows(env, 'SELECT pod_id FROM deployments')[0].pod_id).toBeNull();
    } finally { out.restore(); }
  });

  test('is not an ordinary target: nobody can ask for it, and it has the same five answers', () => {
    expect(TARGET_NAMES).toEqual(['fleet', 'sevalla']);
    expect(Object.keys(TARGETS)).toEqual(['fleet', 'sevalla']);
    const target = targetOf({ target: 'practice' });
    expect(target.name).toBe('practice');
    for (const name of ['canUse', 'ready', 'admit', 'run', 'remove', 'stop']) expect(typeof target[name]).toBe('function');
  });

  test('an ordinary person cannot make one, or deploy to it', async () => {
    const env = env0();
    const cookie = (await sessionCookie(env, { login: 'octo', id: 7 })).split(';')[0];
    const res = await handle(new Request(`${AUD}/api/projects`, { method: 'POST', headers: { cookie, 'x-flisk-account': '7', 'content-type': 'application/json' }, body: JSON.stringify({ repo: 'octo/hello', target: 'practice' }) }), env, {});
    expect(res.status).toBe(400);
    expect(rows(env, 'SELECT * FROM projects')).toEqual([]);
  });
});

describe('who sees what', () => {
  test('a practice session sees only its own rows, and a person only theirs', async () => {
    const env = env0();
    await as(env, 'POST', '/api/projects', 'project_create', { repo: 'octo/mine' });
    await as(env, 'POST', '/api/projects', 'project_create', { repo: 'octo/other' }, { login: 'practice-aaaaaaaaaaaa' });
    const ids = async (login) => (await as(env, 'GET', '/api/projects', 'project_list', undefined, { login })).body.projects.map((p) => p.repo);
    expect(await ids(SESSION)).toEqual(['octo/mine']);
    expect(await ids('practice-aaaaaaaaaaaa')).toEqual(['octo/other']);
    const person = await send(env, 'GET', '/api/projects', await plainToken('project_list'));
    expect(person.body.projects).toEqual([]);
    const { id } = (await as(env, 'GET', '/api/projects', 'project_list')).body.projects[0];
    // A person cannot deploy or stop a practice project, nor can another session.
    expect((await send(env, 'POST', `/api/projects/${id}/deploy`, await plainToken('project_deploy'))).status).toBe(404);
    expect((await as(env, 'POST', `/api/projects/${id}/deploy`, 'project_deploy', undefined, { login: 'practice-aaaaaaaaaaaa' })).status).toBe(404);
    expect((await as(env, 'GET', `/api/deployments/${id}`, 'deployment_read', undefined, { login: 'practice-aaaaaaaaaaaa' })).status).toBe(404);
  });

  test('a real project is never reached by a practice token', async () => {
    const env = env0();
    const made = await send(env, 'POST', '/api/projects', await plainToken('project_create'), { repo: 'octo/real' });
    expect(made.status).toBe(201);
    expect((await as(env, 'POST', `/api/projects/${made.body.id}/deploy`, 'project_deploy')).status).toBe(404);
    expect((await as(env, 'POST', `/api/projects/${made.body.id}/stop`, 'project_stop')).status).toBe(404);
    expect((await as(env, 'GET', '/api/projects', 'project_list')).body.projects).toEqual([]);
  });
});

describe('what a practice token may reach', () => {
  test('only the five routes: everything else is refused or not found', async () => {
    const env = env0();
    const made = await as(env, 'POST', '/api/projects', 'project_create', { repo: 'octo/salon' });
    for (const [method, path] of [
      ['GET', '/api/providers'], ['GET', '/api/keys'], ['GET', '/api/flisk-projects'], ['PUT', `/api/projects/${made.body.id}/provider`], ['PUT', `/api/projects/${made.body.id}/flisk-project`],
      ['GET', `/api/projects/${made.body.id}/secrets`], ['PUT', `/api/projects/${made.body.id}/short`], ['DELETE', `/api/projects/${made.body.id}`], ['PUT', '/api/keys/sevalla'], ['GET', '/person-data'], ['DELETE', '/person-data'],
    ]) {
      const res = await handle(new Request(AUD + path, { method, headers: { authorization: `Bearer ${await practiceToken('project_list')}`, 'content-type': 'application/json' }, body: ['GET', 'DELETE'].includes(method) ? undefined : '{}' }), env, {});
      expect([method, path, res.status >= 400]).toEqual([method, path, true]);
    }
    expect(rows(env, 'SELECT COUNT(*) AS n FROM projects')[0].n).toBe(1);
  });

  test('platform has a practice list for exactly the five actions; any other caller has none', () => {
    expect(CALLERS.platform.practice).toEqual(CALLERS.platform.actions);
    expect(Object.entries(CALLERS).filter(([, c]) => c.practice).map(([k]) => k)).toEqual(['platform']);
  });

  test('a token is used once for each change, and a practice token of another caller or an owner that is not a practice id is refused', async () => {
    const env = env0();
    const jwt = await practiceToken('project_create');
    expect((await send(env, 'POST', '/api/projects', jwt, { repo: 'octo/a' })).status).toBe(201);
    expect((await send(env, 'POST', '/api/projects', jwt, { repo: 'octo/b' })).status).toBe(401);
    await expect(practiceToken('project_create', { login: 'octo' })).rejects.toMatchObject({ reason: 'mode' });
  });

  test('a token with no practice list for the action is refused', async () => {
    const env = env0();
    const res = await send(env, 'GET', '/api/projects', await practiceToken('project_list', { iss: 'platform', kid: KID }), undefined);
    expect(res.status).toBe(200);
    const other = { ...env };
    // account has no practice entry: its practice token is not accepted by this route.
    const asAccount = await signServiceJwt({ iss: 'account', kid: KID, aud: AUD, login: SESSION, action: 'person_read', why: 'person', mode: 'practice' }, pair.priv, Date.now() / 1000);
    expect((await handle(new Request(`${AUD}/person-data`, { headers: { authorization: `Bearer ${asAccount}` } }), other, {})).status).toBeGreaterThanOrEqual(400);
  });
});

describe('caps and the sweep', () => {
  test('a session holds 10 projects and 30 deploys', async () => {
    const env = env0();
    for (let i = 0; i < MAX_PROJECTS; i++) expect((await as(env, 'POST', '/api/projects', 'project_create', { repo: `octo/p${i}` })).status).toBe(201);
    expect((await as(env, 'POST', '/api/projects', 'project_create', { repo: 'octo/more' })).status).toBe(409);
    // The same repository again is the same project.
    expect((await as(env, 'POST', '/api/projects', 'project_create', { repo: 'octo/p0' })).status).toBe(200);
    const [{ id }] = rows(env, 'SELECT id FROM projects LIMIT 1');
    const t0 = Date.now();
    for (let i = 0; i < MAX_DEPLOYMENTS; i++) {
      setSystemTime(new Date(t0 + i * 20_000));
      expect((await as(env, 'POST', `/api/projects/${id}/deploy`, 'project_deploy')).status).toBe(202);
      setSystemTime(new Date(t0 + i * 20_000 + 15_000));
      await as(env, 'GET', '/api/projects', 'project_list');
    }
    setSystemTime(new Date(t0 + 31 * 20_000));
    expect((await as(env, 'POST', `/api/projects/${id}/deploy`, 'project_deploy')).status).toBe(429);
  });

  test('one deploy at a time, and a stop waits for it', async () => {
    const env = env0();
    const { body } = await as(env, 'POST', '/api/projects', 'project_create', { repo: 'octo/salon' });
    expect((await as(env, 'POST', `/api/projects/${body.id}/deploy`, 'project_deploy')).status).toBe(202);
    expect((await as(env, 'POST', `/api/projects/${body.id}/deploy`, 'project_deploy')).status).toBe(409);
    expect((await as(env, 'POST', `/api/projects/${body.id}/stop`, 'project_stop')).status).toBe(409);
  });

  test('a practice call deletes practice rows nobody used for 7 days, and only those', async () => {
    const env = env0();
    const real = await send(env, 'POST', '/api/projects', await plainToken('project_create'), { repo: 'octo/real' });
    const t0 = Date.now();
    await as(env, 'POST', '/api/projects', 'project_create', { repo: 'octo/old' }, { login: 'practice-aaaaaaaaaaaa' });
    const { body } = await as(env, 'POST', '/api/projects', 'project_create', { repo: 'octo/salon' });
    await as(env, 'POST', `/api/projects/${body.id}/deploy`, 'project_deploy');
    setSystemTime(new Date(t0 + KEEP_MS - 1000));
    await as(env, 'GET', '/api/projects', 'project_list'); // keeps the session of SESSION alive
    setSystemTime(new Date(t0 + KEEP_MS + 5000));
    await as(env, 'GET', '/api/projects', 'project_list');
    expect(rows(env, 'SELECT user_login FROM projects ORDER BY user_login').map((r) => r.user_login)).toEqual(['octo', OWNER]);
    expect(rows(env, 'SELECT COUNT(*) AS n FROM deployments')[0].n).toBe(1);
    setSystemTime(new Date(t0 + 2 * KEEP_MS + 10_000));
    await as(env, 'GET', '/api/projects', 'project_list');
    expect(rows(env, 'SELECT user_login FROM projects').map((r) => r.user_login)).toEqual(['octo']);
    expect(rows(env, 'SELECT COUNT(*) AS n FROM deployments')[0].n).toBe(0);
    expect(real.status).toBe(201);
  });
});

describe('delete my data and download are unaffected', () => {
  const account = (action, over = {}) => signServiceJwt({ iss: 'account', kid: KID, aud: AUD, login: 'octo', githubId: 7, action, why: 'person', ...over }, pair.priv, Date.now() / 1000);
  test('a download has no practice row, and a deletion removes the person\'s own and leaves practice alone', async () => {
    const env = env0();
    await send(env, 'POST', '/api/projects', await plainToken('project_create'), { repo: 'octo/real' });
    await as(env, 'POST', '/api/projects', 'project_create', { repo: 'octo/practice' });
    const opts = { stopPod: async () => ({ status: 200 }), fetchImpl: async () => new Response('{}') };
    const read = await handle(new Request(`${AUD}/person-data`, { headers: { authorization: `Bearer ${await account('person_read')}` } }), env, opts);
    const text = await read.text();
    expect(read.status).toBe(200);
    expect(text).toContain('real');
    expect(text).not.toContain('practice');
    const del = await handle(new Request(`${AUD}/person-data`, { method: 'DELETE', headers: { authorization: `Bearer ${await account('person_delete')}` } }), env, opts);
    expect((await del.json()).status).toBe('completed');
    expect(rows(env, 'SELECT user_login FROM projects').map((r) => r.user_login)).toEqual([OWNER]);
  });

  test('the background fill that asks GitHub who owns a login never meets a practice row', async () => {
    const env = env0();
    await as(env, 'POST', '/api/projects', 'project_create', { repo: 'octo/practice' });
    expect(rows(env, "SELECT 1 FROM projects WHERE user_login <> '' AND user_id IS NULL")).toEqual([]);
  });
});

describe('the steps', () => {
  test('are seven lines two seconds apart, the first says what this is, the last is an address that cannot exist', () => {
    const steps = stepsOf('octo/salon', 'abcdef0123456789');
    expect(steps.map(([, at]) => at)).toEqual([0, 1, 2, 3, 4, 5, 6].map((i) => i * STEP_MS));
    expect(steps[0][0]).toMatch(/^practice: .*Nothing is started, nothing is public, nothing costs money\.$/);
    expect(steps.at(-1)[0]).toBe('live at https://abcdef01.practice.invalid/ (not a real address)');
  });
});
