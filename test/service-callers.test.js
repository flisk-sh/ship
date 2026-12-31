import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { handle } from '../src/index.js';
import { actionOf, CALLERS } from '../src/service-callers.js';
import { signServiceJwt } from '../src/service-jwt.js';
import { sessionCookie } from './session.js';
import { fakeD1 } from './d1.js';
import { hiddenRepo, publicRepo } from './github-fake.js';
import { keyEnv } from './fleet-key.js';
import { appEnv, folders, privateGithub } from './private-github.js';

const KID = '202612220900';
const AUD = 'https://ship.flisk.si';
const b64u = (buf) => Buffer.from(buf).toString('base64url');
let pair;
let other;
let gateway;
const makePair = async () => {
  const p = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  return { priv: b64u(await crypto.subtle.exportKey('pkcs8', p.privateKey)), pub: b64u(await crypto.subtle.exportKey('raw', p.publicKey)) };
};
beforeAll(async () => { [pair, other, gateway] = [await makePair(), await makePair(), await makePair()]; });
afterAll(() => folders.forEach((f) => rmSync(f, { recursive: true, force: true })));

const env0 = () => ({ DB: fakeD1(), SESSION_SECRET: 'test-session-secret-0123456789abcdef', LOGIN_PUBLIC_KEY: 'AAAA', ...keyEnv, [`FS1_PUB_PLATFORM_${KID}`]: pair.pub, [`FS1_PUB_CONNECTORS_${KID}`]: gateway.pub });
const token = (action, over = {}, key = pair.priv, now = Date.now() / 1000) => signServiceJwt({ iss: 'platform', kid: KID, aud: AUD, login: 'octo', action, why: 'person', ...over }, key, now);
const call = (env, method, path, jwt, { body, headers = {} } = {}) => handle(new Request(`${AUD}${path}`, { method, headers: { authorization: `Bearer ${jwt}`, 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) }), env, { fetchImpl: async () => Response.json({ pods: [], connections: {} }) });
const add = async (env, login = 'octo') => (await call(env, 'POST', '/api/projects', await token('project_create', { login }), { body: { repo: 'octo/hello' } })).json();

describe('calls from the platform', () => {
  test('a person adds a project and finds it in the list', async () => {
    const env = env0();
    const made = await add(env);
    expect(made.owner).toBe('octo');
    const list = await (await call(env, 'GET', '/api/projects', await token('project_list'))).json();
    expect(list.projects.map((p) => p.id)).toEqual([made.id]);
  });
  test('another person sees nothing of it and cannot deploy or stop it', async () => {
    const env = env0();
    const { id } = await add(env);
    const list = await (await call(env, 'GET', '/api/projects', await token('project_list', { login: 'eve' }))).json();
    expect(list.projects).toEqual([]);
    expect((await call(env, 'POST', `/api/projects/${id}/deploy`, await token('project_deploy', { login: 'eve' }))).status).toBe(404);
    expect((await call(env, 'POST', `/api/projects/${id}/stop`, await token('project_stop', { login: 'eve' }))).status).toBe(404);
  });
  test('a deploy reaches the same checks as on the page', async () => {
    const env = env0();
    const { id } = await add(env);
    const res = await call(env, 'POST', `/api/projects/${id}/deploy`, await token('project_deploy'));
    expect(res.status).toBe(409);
    expect((await res.json()).needs).toBe('provider');
  });
  test('a token with a GitHub id opens only the rows of that id, also under the same name', async () => {
    const env = env0();
    const made = await call(env, 'POST', '/api/projects', await token('project_create', { githubId: 7 }), { body: { repo: 'octo/hello' } });
    const { id } = await made.json();
    const ids = async (githubId) => (await (await call(env, 'GET', '/api/projects', await token('project_list', { githubId }))).json()).projects.map((p) => p.id);
    expect(await ids(7)).toEqual([id]);
    expect(await ids(8)).toEqual([]);
    expect((await call(env, 'POST', `/api/projects/${id}/stop`, await token('project_stop', { githubId: 8 }))).status).toBe(404);
    // A caller that does not say the id yet is matched by name.
    expect(await ids(undefined)).toEqual([id]);
  });
  test('the last deploys of a project come newest first, without a log, and only to its person', async () => {
    const env = env0();
    const { id } = await add(env);
    const put = (n, status, over = {}) => env.DB.prepare('INSERT INTO deployments (id, project_id, status, log, created_at, pushed, sha) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(String(n).padStart(16, '0'), id, status, over.log ?? 'a line with a secret', `2026-12-${10 + n}T00:00:00Z`, over.pushed ?? 0, over.sha ?? null).run();
    for (let n = 1; n <= 10; n++) await put(n, n === 10 ? 'live' : 'replaced');
    await env.DB.prepare("UPDATE deployments SET woken = 1 WHERE id = '0000000000000009'").run();
    await put(11, 'failed', { log: 'start pod\nerror: no package.json\n' });
    await put(12, 'live', { pushed: 1, sha: 'a1b2c3d' });
    const read = async (over, action = 'deployment_list') => call(env, 'GET', `/api/projects/${id}/deployments`, await token(action, over));
    const text = await (await read()).text();
    const { deployments } = JSON.parse(text);
    expect(text).not.toContain('secret');
    expect(deployments).toHaveLength(10);
    expect(deployments[0]).toEqual({ id: '0000000000000012', status: 'live', startedAt: '2026-12-22T00:00:00Z', pushed: true, woken: false, commit: 'a1b2c3d', reason: null });
    expect(deployments[1]).toMatchObject({ status: 'failed', pushed: false, commit: null, reason: 'no package.json' });
    // Only one of them can be what runs now.
    expect(deployments[2]).toMatchObject({ status: 'replaced', woken: false });
    expect(deployments[3].woken).toBe(true);
    expect((await read({ login: 'eve' })).status).toBe(404);
    expect((await read({}, 'deployment_read')).status).toBe(401);
    expect((await call(env, 'GET', '/api/projects/x/deployments', await token('deployment_list'))).status).toBe(404);
  });
  test('only the gateway may look at an app, and only at the person\'s own (ADR 0052)', async () => {
    const env = env0();
    const { id } = await add(env);
    const look = async (over, key = gateway.priv, path = `/api/projects/${id}/look`) => call(env, 'GET', path, await token('project_look', { iss: 'connectors', why: 'approved', ...over }, key));
    expect(await (await look()).json()).toEqual({ state: 'none' });
    expect((await look({ login: 'eve' })).status).toBe(404);
    expect((await look({ action: 'deployment_read' })).status).toBe(401);
    expect((await look({ iss: 'platform', why: 'person' }, pair.priv)).status).toBe(401);
    expect((await look({}, gateway.priv, `/api/projects/${id}/look?path=//x?y`)).status).toBe(400);
  });
  test('a token for a change works once', async () => {
    const env = env0();
    const jwt = await token('project_create');
    expect((await call(env, 'POST', '/api/projects', jwt, { body: { repo: 'octo/hello' } })).status).toBe(201);
    expect((await call(env, 'POST', '/api/projects', jwt, { body: { repo: 'octo/other' } })).status).toBe(401);
  });
});

describe('calls from the connectors gateway (ADR 0028)', () => {
  const approved = (action, over = {}, key = gateway.priv) => token(action, { iss: 'connectors', why: 'approved', githubId: 7, ...over }, key);
  const addRepo = async (env, over) => call(env, 'POST', '/api/projects', await approved('project_create', over), { body: { repo: 'octo/hello' } });

  test('finds or creates the project, then a deploy meets the same checks as on the page', async () => {
    const env = env0();
    const first = await addRepo(env);
    expect(first.status).toBe(201);
    const { id } = await first.json();
    const again = await addRepo(env);
    expect([again.status, (await again.json()).id]).toEqual([200, id]);
    const list = await (await call(env, 'GET', '/api/projects', await approved('project_list'))).json();
    expect(list.projects.map((p) => p.id)).toEqual([id]);
    const res = await call(env, 'POST', `/api/projects/${id}/deploy`, await approved('project_deploy'));
    expect([res.status, (await res.json()).needs]).toEqual([409, 'provider']);
  });
  test('asks before the person is asked: is there a provider, and can Ship read the repository (ADR 0041)', async () => {
    const env = env0();
    const ask = async (repo, connections, githubFetch) => {
      const request = new Request(`${AUD}/api/projects?deploy=${encodeURIComponent(repo)}`, { headers: { authorization: `Bearer ${await approved('project_list')}` } });
      const fetchImpl = async () => (connections ? Response.json({ pods: [], connections }) : Response.json({}, { status: 500 }));
      return (await (await handle(request, env, { fetchImpl, githubFetch })).json()).deploy;
    };
    const upstash = { upstash: { hint: 'x' } };
    expect(await ask('octo/hello', {}, publicRepo)).toMatchObject({ needs: 'provider' });
    expect(await ask('octo/hello', upstash, hiddenRepo)).toMatchObject({ needs: 'repo', error: expect.stringContaining('to the public') });
    expect(await ask('octo/hello', upstash, publicRepo)).toBeNull();
    // Fleet is away: that is no reason to refuse, the deploy itself asks again.
    expect(await ask('octo/hello', null, publicRepo)).toBeNull();
    // The provider chosen for this project is not connected.
    const { id } = await (await addRepo(env)).json();
    await env.DB.prepare("UPDATE projects SET provider = 'e2b' WHERE id = ?").bind(id).run();
    expect(await ask('Octo/Hello', upstash, publicRepo)).toMatchObject({ needs: 'provider', error: expect.stringContaining('chosen for this project') });
    // Asking changes nothing, and nothing else answers it.
    expect(await ask('not a repo', upstash, publicRepo)).toBeUndefined();
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM deployments').first()).n).toBe(0);
  });
  test('a private repository is read for the id stored with the project when the call does not say one (ADR 0045)', async () => {
    const env = { ...env0(), ...appEnv }, gh = privateGithub();
    folders.push(gh.root);
    const ask = async () => {
      const request = new Request(`${AUD}/api/projects?deploy=octo/secret`, { headers: { authorization: `Bearer ${await approved('project_list', { githubId: undefined })}` } });
      return (await (await handle(request, env, { fetchImpl: async () => Response.json({ pods: [], connections: { upstash: { hint: 'x' } } }), githubFetch: gh.fetchImpl })).json()).deploy;
    };
    expect(await ask()).toMatchObject({ needs: 'repo', error: expect.stringContaining('https://github.com/apps/flisk-ship/installations/new') });
    await call(env, 'POST', '/api/projects', await approved('project_create'), { body: { repo: 'octo/secret' } });
    expect(await ask()).toBeNull();
  });
  test('stops an approved app of its person, and nobody else\'s (ADR 0060)', async () => {
    const env = env0();
    const { id } = await (await addRepo(env)).json();
    const stop = async (over) => (await call(env, 'POST', `/api/projects/${id}/stop`, await approved('project_stop', over))).status;
    expect(await stop({ login: 'mallory', githubId: 8 })).toBe(404);
    expect(await stop()).toBe(200);
    expect(await stop({ why: 'person' })).toBe(401);
  });
  test('reads a deployment of its person only', async () => {
    const env = env0();
    const { id } = await (await addRepo(env)).json();
    const dep = '0123456789abcdef';
    await env.DB.prepare("INSERT INTO deployments (id, project_id, status, log, created_at) VALUES (?, ?, 'failed', 'x', '2026-12-24T00:00:00Z')").bind(dep, id).run();
    const read = async (over) => (await call(env, 'GET', `/api/deployments/${dep}`, await approved('deployment_read', over))).status;
    expect(await read()).toBe(200);
    expect(await read({ login: 'eve', githubId: 8 })).toBe(404);
    expect(await read({ githubId: 8 })).toBe(404);
  });
  test('a deploy token works once', async () => {
    const env = env0();
    const { id } = await (await addRepo(env)).json();
    const jwt = await approved('project_deploy');
    expect((await call(env, 'POST', `/api/projects/${id}/deploy`, jwt)).status).toBe(409);
    expect((await call(env, 'POST', `/api/projects/${id}/deploy`, jwt)).status).toBe(401);
  });
  test('it cannot delete, say a person pressed, practise, or use the key of the platform', async () => {
    const env = env0();
    const { id } = await (await addRepo(env)).json();
    for (const action of CALLERS.connectors.actions) expect((await call(env, 'DELETE', `/api/projects/${id}`, await approved(action))).status).toBe(401);
    const list = async (over, key) => (await call(env, 'GET', '/api/projects', await approved('project_list', over, key))).status;
    expect(await list()).toBe(200);
    expect(await list({ why: 'person' })).toBe(401);
    expect(await list({ why: 'cleanup' })).toBe(401);
    expect(await list({ mode: 'practice', login: 'practice-0123456789ab', githubId: undefined })).toBe(401);
    expect(await list({}, pair.priv)).toBe(401);
    expect((await call(env, 'GET', '/api/projects', await token('project_list', { why: 'approved' }))).status).toBe(401);
  });
  test('without its public key it gets nothing', async () => {
    const env = { ...env0(), [`FS1_PUB_CONNECTORS_${KID}`]: undefined };
    expect((await call(env, 'GET', '/api/projects', await approved('project_list'))).status).toBe(401);
  });
});

describe('what is refused', () => {
  test('a token for another action, service, caller or key, an old one, and one from a browser page', async () => {
    const env = env0();
    const status = async (jwt, opts) => (await call(env, 'GET', '/api/projects', await jwt, opts)).status;
    expect(await status(token('project_list'))).toBe(200);
    expect(await status(token('deployment_read'))).toBe(401);
    expect(await status(token('project_list', { aud: 'https://fleet.flisk.si' }))).toBe(401);
    expect(await status(token('project_list', { iss: 'chat' }))).toBe(401);
    expect(await status(token('project_list', { why: 'cleanup' }))).toBe(401);
    expect(await status(token('project_list', {}, other.priv))).toBe(401);
    expect(await status(token('project_list', {}, pair.priv, Date.now() / 1000 - 61))).toBe(401);
    expect(await status(token('project_list'), { headers: { origin: 'https://evil.example' } })).toBe(401);
  });
  test('every route outside the list, even with a good cookie next to the token', async () => {
    const env = env0();
    const { id } = await add(env);
    const cookie = (await sessionCookie(env, { login: 'octo', id: 7 })).split(';')[0];
    for (const [method, path] of [['DELETE', `/api/projects/${id}`], ['GET', `/api/projects/${id}/secrets`], ['PUT', `/api/projects/${id}/secrets`], ['GET', '/api/keys'], ['PUT', '/api/keys/sevalla'], ['GET', '/api/providers'], ['PUT', '/api/providers/upstash'], ['PUT', `/api/projects/${id}/short`], ['GET', '/api/requests'], ['GET', '/api/me']]) {
      expect(actionOf(method, path)).toBeNull();
      for (const action of CALLERS.platform.actions) {
        const res = await call(env, method, path, await token(action), { headers: { cookie, 'x-flisk-account': '7' }, body: method === 'PUT' ? {} : undefined });
        expect([method, path, res.status]).toEqual([method, path, 401]);
      }
    }
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM projects').first()).toEqual({ n: 1 });
  });
  test('without the public key nobody gets in', async () => {
    const env = { ...env0(), [`FS1_PUB_PLATFORM_${KID}`]: undefined };
    expect((await call(env, 'GET', '/api/projects', await token('project_list'))).status).toBe(401);
  });
});

test('the key check answers 204 for a good key only, and its token opens nothing else', async () => {
  const env = env0();
  const check = (over, key) => token('check', { why: 'cleanup', login: 'flisk-rotator', ...over }, key);
  expect((await call(env, 'GET', '/fs1/check', await check())).status).toBe(204);
  expect((await call(env, 'GET', '/fs1/check', await check({}, other.priv))).status).toBe(401);
  expect((await call(env, 'GET', '/fs1/check', await token('project_list'))).status).toBe(401);
  expect((await handle(new Request(`${AUD}/fs1/check`), env)).status).toBe(401);
  expect((await call(env, 'GET', '/api/projects', await check())).status).toBe(401);
});
