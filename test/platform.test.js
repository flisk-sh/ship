// "Pick one of your Flisk projects" (flisk-sh/connectors ADR 0151, docs/adr/0034): ship asks the platform with a signed call, and works the same without it.
import { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { PAGE } from '../src/page.js';
import { forgetPlatform, platformClient } from '../src/platform.js';
import { callersWithKeys, verifyServiceJwt } from '../src/service-jwt.js';
import { sessionCookie } from './session.js';
import { fakeD1 } from './d1.js';
import { KID, keyEnv, publicKey } from './fleet-key.js';

const SECRET = 'test-session-secret-0123456789abcdef';
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const shop = { id: A, name: 'Salon Lena', site: 'lena.example', repo: 'octo/Shop', links: [] };
const siteOnly = { id: B, name: 'Only a site', site: 'b.example', repo: '', links: [] };

// A platform that answers for one person and records what it was asked.
function fakePlatform({ projects = [shop, siteOnly], status = 200, add } = {}) {
  const calls = [];
  const fetchImpl = async (req) => {
    const claims = JSON.parse(Buffer.from(req.headers.get('authorization').slice(7).split('.')[1], 'base64url'));
    calls.push({ token: req.headers.get('authorization').slice(7), method: req.method, url: req.url, claims, body: req.method === 'POST' ? await req.json() : null, signal: req.signal });
    if (status !== 200) return new Response(JSON.stringify({ error: 'no' }), { status });
    if (req.method === 'POST') return add ? add(calls.at(-1)) : Response.json({ project: { id: B, name: 'new', site: '', repo: calls.at(-1).body.repo, links: [] }, added: true }, { status: 201 });
    return Response.json({ projects });
  };
  return { calls, fetchImpl };
}
const envWith = (extra = {}) => ({ DB: fakeD1(), SESSION_SECRET: SECRET, LOGIN_PUBLIC_KEY: 'AAAA', ...keyEnv, ...extra });
const cookie = async (id = 7, login = 'octo') => (await sessionCookie({ SESSION_SECRET: SECRET }, { login, id })).split(';')[0];
const request = async (path, { body, method, who } = {}) => new Request(`https://ship.test${path}`, {
  method: method || (body ? 'POST' : 'GET'),
  headers: { cookie: await cookie(...(who ?? [])), 'x-flisk-account': String(who?.[0] ?? 7), 'content-type': 'application/json' },
  body: body ? JSON.stringify(body) : undefined,
});
const run = (env, req, opts = {}) => handle(req, env, { fetchImpl: async () => Response.json({ pods: [], connections: {} }), ...opts });
const mine = async (env) => (await env.DB.prepare('SELECT id, repo, project_id FROM projects').all()).results;

beforeEach(() => forgetPlatform());

describe('what ship sends, and when it sends nothing', () => {
  test('a call names one person and one action, 60 seconds, and the GitHub id', async () => {
    const platform = fakePlatform();
    const list = await platformClient(envWith(), { login: 'octo', id: 7 }, { fetchImpl: platform.fetchImpl, now: () => 1_800_000_000_000 }).list();
    expect(list).toEqual([{ id: A, name: 'Salon Lena', repo: 'octo/Shop' }, { id: B, name: 'Only a site', repo: '' }]);
    const [call] = platform.calls;
    expect(call).toMatchObject({ method: 'GET', url: 'https://platform.flisk.si/service/projects' });
    expect(call.claims).toMatchObject({ iss: 'ship', aud: 'https://platform.flisk.si', sub: 'octo', scope: 'project_list', why: 'person', sub_id: { format: 'iss_sub', iss: 'https://github.com', sub: '7' } });
    expect(call.claims.exp - call.claims.iat).toBe(60);
    // The platform checks it with ship's public key, as it would.
    const { token } = call;
    const callers = callersWithKeys({ ship: { actions: ['project_list', 'project_add'], why: ['person'] } }, { [`FS1_PUB_SHIP_${KID}`]: publicKey });
    expect(await verifyServiceJwt(token, { callers, aud: 'https://platform.flisk.si', action: 'project_list', now: 1_800_000_000 })).toMatchObject({ iss: 'ship', login: 'octo', githubId: 7 });
  });
  test.each([
    ['no key', () => ({ env: { ...envWith(), [`FS1_KEY_${KID}`]: undefined }, who: { login: 'octo', id: 7 } })],
    ['no GitHub id', () => ({ env: envWith(), who: { login: 'octo', id: null } })],
  ])('sends nothing with %s', async (_, make) => {
    const platform = fakePlatform();
    const { env, who } = make();
    const client = platformClient(env, who, { fetchImpl: platform.fetchImpl });
    expect(await client.list()).toBeNull();
    expect((await client.add('octo/x')).error).toContain('did not answer');
    expect(platform.calls).toEqual([]);
  });
  test('sends nothing without the binding either', async () => {
    expect(await platformClient(envWith(), { login: 'octo', id: 7 }).list()).toBeNull();
  });
  test('keeps an answer for 60 seconds, a failure too', async () => {
    const platform = fakePlatform();
    let t = 1_000_000;
    const client = () => platformClient(envWith(), { login: 'octo', id: 7 }, { fetchImpl: platform.fetchImpl, now: () => t });
    await client().list(); t += 59_000; await client().list();
    expect(platform.calls).toHaveLength(1);
    t += 2_000; await client().list();
    expect(platform.calls).toHaveLength(2);
    const down = fakePlatform({ status: 503 });
    forgetPlatform();
    expect(await platformClient(envWith(), { login: 'octo', id: 7 }, { fetchImpl: down.fetchImpl, now: () => t }).list()).toBeNull();
    await platformClient(envWith(), { login: 'octo', id: 7 }, { fetchImpl: down.fetchImpl, now: () => t + 30_000 }).list();
    expect(down.calls).toHaveLength(1);
  });
  test.each([
    ['an error', async () => { throw new Error('boom'); }],
    ['a page that is not JSON', async () => new Response('<html>', { status: 200 })],
    ['a wrong shape', async () => Response.json({ projects: 'x' })],
    ['a 401', async () => Response.json({ error: 'no' }, { status: 401 })],
  ])('%s means "not available"', async (_, fetchImpl) => {
    expect(await platformClient(envWith(), { login: 'octo', id: 7 }, { fetchImpl }).list()).toBeNull();
  });
  test('gives up after the wait, also when the other side never answers', async () => {
    const started = Date.now();
    const list = await platformClient(envWith(), { login: 'octo', id: 7 }, { fetchImpl: () => new Promise(() => {}), waitMs: 40 }).list();
    expect(list).toBeNull();
    expect(Date.now() - started).toBeLessThan(1000);
    forgetPlatform();
    const platform = fakePlatform();
    await platformClient(envWith(), { login: 'octo', id: 7 }, { fetchImpl: platform.fetchImpl }).list();
    expect(platform.calls[0].signal).toBeInstanceOf(AbortSignal);
  });
  test('ignores what it does not use, and a project without a valid id', async () => {
    const list = await platformClient(envWith(), { login: 'octo', id: 7 }, { fetchImpl: async () => Response.json({ projects: [{ ...shop, secret: 'x' }, { ...shop, id: 'nope' }, { id: A }] }) }).list();
    expect(list).toEqual([{ id: A, name: 'Salon Lena', repo: 'octo/Shop' }]);
  });
});

describe('GET /api/flisk-projects', () => {
  test('is for a signed-in person, and lists only projects with a repository', async () => {
    const platform = fakePlatform();
    const env = envWith();
    expect((await run(env, new Request('https://ship.test/api/flisk-projects'), { platformFetch: platform.fetchImpl })).status).toBe(401);
    const res = await run(env, await request('/api/flisk-projects'), { platformFetch: platform.fetchImpl });
    expect(await res.json()).toEqual({ available: true, projects: [{ id: A, name: 'Salon Lena', repo: 'octo/Shop' }] });
    expect(platform.calls).toHaveLength(1);
  });
  test('says not available when the platform does not answer, and is the same without a binding', async () => {
    const down = fakePlatform({ status: 500 });
    expect(await (await run(envWith(), await request('/api/flisk-projects'), { platformFetch: down.fetchImpl })).json()).toEqual({ available: false, projects: [] });
    forgetPlatform();
    expect(await (await run(envWith(), await request('/api/flisk-projects'))).json()).toEqual({ available: false, projects: [] });
  });
  test('a call with a service token cannot use it', async () => {
    const res = await run(envWith(), new Request('https://ship.test/api/flisk-projects', { headers: { authorization: 'Bearer x.y.z' } }));
    expect(res.status).toBe(401);
  });
});

describe('Save to my projects', () => {
  test('asks the platform to add the repository, and says whether it was new', async () => {
    const platform = fakePlatform();
    const res = await run(envWith(), await request('/api/flisk-projects', { body: { repo: 'https://github.com/octo/hello' } }), { platformFetch: platform.fetchImpl });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ added: true, project: { repo: 'octo/hello' } });
    expect(platform.calls[0]).toMatchObject({ method: 'POST', body: { repo: 'octo/hello' } });
    expect(platform.calls[0].claims.scope).toBe('project_add');
    const had = fakePlatform({ add: () => Response.json({ project: { id: A, name: 'Salon Lena', site: '', repo: 'octo/Shop', links: [] }, added: false }) });
    const again = await run(envWith(), await request('/api/flisk-projects', { body: { repo: 'octo/shop' } }), { platformFetch: had.fetchImpl });
    expect([again.status, (await again.json()).added]).toEqual([200, false]);
  });
  test('refuses a bad repository and says so in plain words when the platform is away', async () => {
    const platform = fakePlatform();
    expect((await run(envWith(), await request('/api/flisk-projects', { body: { repo: 'nope' } }), { platformFetch: platform.fetchImpl })).status).toBe(400);
    expect(platform.calls).toEqual([]);
    const down = await run(envWith(), await request('/api/flisk-projects', { body: { repo: 'octo/x' } }), { platformFetch: fakePlatform({ status: 503 }).fetchImpl });
    expect([down.status, (await down.json()).error]).toEqual([502, 'Flisk Platform did not answer. Your project is not saved there. Try again later.']);
  });
  test('is a press: a list or a deploy never adds anything', async () => {
    const platform = fakePlatform();
    const env = envWith();
    await run(env, await request('/api/flisk-projects'), { platformFetch: platform.fetchImpl });
    await run(env, await request('/api/projects', { body: { repo: 'octo/new' } }), { platformFetch: platform.fetchImpl });
    expect(platform.calls.map((c) => c.method)).toEqual(['GET']);
  });
});

describe('the pointer in the project row', () => {
  const create = async (env, body, platform) => run(env, await request('/api/projects', { body }), { platformFetch: platform.fetchImpl });
  test('is empty unless the person picked or pressed Link', async () => {
    const env = envWith();
    expect((await create(env, { repo: 'octo/Shop' }, fakePlatform())).status).toBe(201);
    expect(await mine(env)).toEqual([{ id: expect.any(String), repo: 'Shop', project_id: null }]);
    const list = await (await run(env, await request('/api/projects'))).json();
    expect(list.projects[0].fliskProjectId).toBeNull();
  });
  test('a picked project is saved with the new one, if the list the page asked for has it', async () => {
    const env = envWith();
    const platform = fakePlatform();
    await run(env, await request('/api/flisk-projects'), { platformFetch: platform.fetchImpl });
    await create(env, { repo: 'octo/Shop', flisk_project_id: A }, platform);
    expect((await mine(env))[0].project_id).toBe(A);
    await create(env, { repo: 'octo/Other', flisk_project_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' }, platform);
    expect((await mine(env)).find((p) => p.repo === 'Other').project_id).toBeNull();
    expect(platform.calls).toHaveLength(1); // only the list, asked when the page opened
  });
  test('a save never asks the platform or waits for it, and works when it is down', async () => {
    const env = envWith();
    const down = fakePlatform({ status: 503 });
    const res = await create(env, { repo: 'octo/Shop', flisk_project_id: A }, down);
    expect(res.status).toBe(201);
    expect((await mine(env))[0].project_id).toBeNull();
    expect(down.calls).toEqual([]);
  });
  test('Link writes it for the owner only, and only to a project the platform shows', async () => {
    const env = envWith();
    const { id } = await (await create(env, { repo: 'octo/Shop' }, fakePlatform())).json();
    const link = async (body, who, platform = fakePlatform()) => run(env, await request(`/api/projects/${id}/flisk-project`, { method: 'PUT', body, who }), { platformFetch: platform.fetchImpl });
    expect((await link({ id: A }, [8, 'eve'])).status).toBe(404);
    expect((await mine(env))[0].project_id).toBeNull();
    expect((await link({ id: 'nope' })).status).toBe(400);
    expect((await link({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' })).status).toBe(409);
    forgetPlatform();
    expect((await link({ id: A }, undefined, fakePlatform({ status: 500 }))).status).toBe(409);
    expect((await mine(env))[0].project_id).toBeNull();
    forgetPlatform();
    expect(await (await link({ id: A })).json()).toEqual({ id: A });
    expect((await mine(env))[0].project_id).toBe(A);
    expect((await link({ id: null })).status).toBe(200);
    expect((await mine(env))[0].project_id).toBeNull();
  });
  test('shows in the list of projects', async () => {
    const env = envWith();
    const platform = fakePlatform();
    await run(env, await request('/api/flisk-projects'), { platformFetch: platform.fetchImpl });
    const { id } = await (await create(env, { repo: 'octo/Shop', flisk_project_id: A }, platform)).json();
    await env.DB.prepare("INSERT INTO deployments (id, project_id, status, created_at) VALUES ('d1', ?, 'failed', '2026-12-24T10:00:00Z')").bind(id).run();
    const list = await (await run(env, await request('/api/projects'))).json();
    expect(list.projects[0]).toMatchObject({ repo: 'octo/Shop', fliskProjectId: A });
  });
});

describe('the table and the page', () => {
  test('migration 0012 only adds an empty column to a table from before', () => {
    const sql = readFileSync(new URL('../migrations/0012_flisk_project.sql', import.meta.url), 'utf8');
    expect(sql.replace(/--.*$/gm, '').trim()).toBe('ALTER TABLE projects ADD COLUMN project_id TEXT;');
    const db = new Database(':memory:');
    db.exec("CREATE TABLE projects (id TEXT PRIMARY KEY, owner TEXT NOT NULL, repo TEXT NOT NULL); INSERT INTO projects VALUES ('1', 'o', 'r')");
    db.exec(sql);
    expect(db.query('SELECT id, project_id FROM projects').all()).toEqual([{ id: '1', project_id: null }]);
  });
  test('the page offers the pick next to the field, asks once after sign-in, and writes nothing by itself', () => {
    for (const s of ['Pick one of your Flisk projects', 'Save to my projects', "api('/api/flisk-projects')", 'This is your Flisk project', 'data-act="flisk-link"']) expect(PAGE).toContain(s);
    expect(PAGE.match(/loadFlisk\(\);/g)).toHaveLength(1);
    // The soft match is the repository, equal ignoring case; a link is written only in linkFlisk, from a press.
    expect(PAGE).toContain('String(a).toLowerCase() === String(b).toLowerCase()');
    expect(PAGE.match(/flisk-project'/g)).toHaveLength(1);
  });
  test('the soft match is exact: one project with an equal repository, else nothing', () => {
    const src = PAGE.match(/const sameRepo[^]*?\n}\n/)[0] + PAGE.match(/function fliskMatch[^]*?\n}\n/)[0];
    const match = new Function('flisk', `${src}; return fliskMatch;`)({ projects: [{ id: A, name: 'a', repo: 'octo/Shop' }, { id: B, name: 'b', repo: 'octo/shop-2' }] });
    expect(match({ repo: 'OCTO/shop' })?.id).toBe(A);
    expect(match({ repo: 'octo/shop-' })).toBeNull();
    expect(match({ repo: 'octo/other' })).toBeNull();
    const two = new Function('flisk', `${src}; return fliskMatch;`)({ projects: [{ id: A, repo: 'octo/shop' }, { id: B, repo: 'OCTO/SHOP' }] });
    expect(two({ repo: 'octo/shop' })).toBeNull();
  });
});
