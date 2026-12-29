import { publicRepo } from './github-fake.js';
import { describe, expect, test } from 'bun:test';
import { ASSETS } from './local-ship.js';
import { handle } from '../src/index.js';
import { ICON_SVG } from '../src/icon.js';
import { parseRepo } from '../src/validate.js';
import { deploy } from '../src/deploy.js';
import { readSession } from '../src/session.js';
import { sessionCookie } from './session.js';
import { fakeD1 } from './d1.js';
import { fakeFleet } from './fleet-fake.js';
import { keyEnv } from './fleet-key.js';

const SECRET = 'test-session-secret-0123456789abcdef';
const req = (path, body, opts = {}) => new Request(`https://ship.test${path}`, {
  method: opts.method || (body ? 'POST' : 'GET'),
  headers: { ...(opts.cookie ? { cookie: opts.cookie, 'x-flisk-account': '7' } : {}), 'content-type': 'application/json' },
  body: body ? JSON.stringify(body) : undefined,
});
const cookieFor = async (login, env = { SESSION_SECRET: SECRET }) => (await sessionCookie(env, { login, id: 7 })).split(';')[0];
const fast = { sleep: async () => {}, maxPolls: 2 };
// Fleet's answer for a person who connected one free provider.
const fetchImpl = async () => new Response(JSON.stringify({ connections: { upstash: { hint: '1234' } } }));
const env0 = () => ({ DB: fakeD1(), SESSION_SECRET: SECRET, LOGIN_PUBLIC_KEY: 'AAAA', ...keyEnv });

describe('parseRepo', () => {
  test.each(['octo/hello', 'a-b/c.d_e', 'A1/x'])('accepts %s', (v) => expect(parseRepo(v)).not.toBeNull());
  test.each(['', 'octo', '-a/b', 'a/b/c', 'a/.', 'a/..', "a/b'", 'a/b;ls', 'a/b$x', 'a/b c', 'a/b.git', 'a_b/c', null, 42])('refuses %j', (v) => expect(parseRepo(v)).toBeNull());
});

describe('sessions', () => {
  test('a session cookie reads back as its login', async () => {
    const env = { SESSION_SECRET: SECRET };
    const r = new Request('https://ship.test/', { headers: { cookie: await cookieFor('octo', env) } });
    expect(await readSession(env, r)).toBe('octo');
  });
  test('a changed login or an expired session is refused', async () => {
    const env = { SESSION_SECRET: SECRET };
    const good = await cookieFor('octo', env);
    const [head, , sig] = good.split('=')[1].split('.');
    const forged = `__Host-flisk_ship=${head}.${Buffer.from(JSON.stringify({ aud: 'https://ship.test', login: 'evil', id: 7, auth_time: 1, iat: 1, exp: 9999999999 })).toString('base64url')}.${sig}`;
    expect(await readSession(env, new Request('https://ship.test/', { headers: { cookie: forged } }))).toBeNull();
    const old = await sessionCookie(env, { login: 'octo', id: 7 }, Date.now() - 10 * 24 * 3600 * 1000);
    expect(await readSession(env, new Request('https://ship.test/', { headers: { cookie: old.split(';')[0] } }))).toBeNull();
  });
});

describe('sign-in', () => {
  test('sign-in refuses to start when it is not set up', async () => {
    expect((await handle(req('/auth/start'), { DB: fakeD1() })).status).toBe(503);
  });
  test('sign-in sends the browser to login.flisk.si with a state cookie', async () => {
    const res = await handle(req('/auth/start'), env0());
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toMatch(/^https:\/\/login\.flisk\.si\/start\?return=/);
    expect(res.headers.get('set-cookie')).toContain('__Host-flisk_ship_state=');
  });
  test('a sign-in return with the wrong state is refused', async () => {
    const res = await handle(req('/auth/done?s=abc&flisk_token=x', null, { cookie: '__Host-flisk_ship_state=other' }), env0());
    expect(res.status).toBe(400);
  });
  test('sign-in comes back to the page it started on, and only to a page of Ship', async () => {
    const env = { ...env0(), LOGIN_PUBLIC_KEY: 'AAAA' };
    const kept = async (next) => decodeURIComponent((await handle(req(`/auth/start?next=${encodeURIComponent(next)}`), env)).headers.get('set-cookie').split(';')[0].split('.').at(-1));
    expect(await kept('/new')).toBe('/new');
    for (const next of ['https://evil.example/', '//evil.example/', '/\\evil.example']) expect(await kept(next)).toBe('/');
  });
  test('the picture for shared links is a 1200 by 630 PNG', async () => {
    const res = await handle(req('/og.png'), env0());
    expect(res.headers.get('content-type')).toBe('image/png');
    const png = new DataView(await res.arrayBuffer());
    expect([png.getUint32(16), png.getUint32(20)]).toEqual([1200, 630]);
  });
  test('logout clears the session cookie', async () => {
    // /auth/logout is the old address: it goes on working (flisk-sh/.github docs/adr/0019).
    for (const path of ['/auth/signout', '/auth/logout']) {
      const res = await handle(req(path, {}), env0());
      expect(res.headers.get('set-cookie')).toContain('__Host-flisk_ship=;');
    }
  });
  test('who am I: 401 when signed out, the login when signed in', async () => {
    const env = env0();
    expect((await handle(req('/api/me'), env)).status).toBe(401);
    const me = await handle(req('/api/me', null, { cookie: await cookieFor('octo', env) }), env);
    expect(await me.json()).toEqual({ login: 'octo', id: 7 });
  });
});

describe('routes', () => {
  test('signed in: create a project, deploy it, read the deployment', async () => {
    const env = env0();
    const cookie = await cookieFor('octo', env);
    const fleet = fakeFleet();
    const p = await handle(req('/api/projects', { repo: 'octo/hello' }, { cookie }), env, {});
    expect(p.status).toBe(201);
    const { id } = await p.json();
    // Run the job inline here; in production it runs in the DeployJob Durable Object.
    const startJob = ({ project, deploymentId }) => deploy(project, { db: env.DB, fleet, deploymentId, ...fast });
    const d = await handle(req(`/api/projects/${id}/deploy`, {}, { cookie }), env, { startJob, fetchImpl, githubFetch: publicRepo });
    expect(d.status).toBe(202);
    const dep = await (await handle(req(`/api/deployments/${(await d.json()).id}`, null, { cookie }), env, {})).json();
    expect(dep).toMatchObject({ status: 'live', url: 'https://app-3000.example.test' });
    expect(dep.log).toContain('live at');
    expect(dep).toMatchObject({ step: 3, reason: null, static: false });
    expect(Date.parse(dep.startedAt)).toBeGreaterThan(0);
  });

  test('a failed deploy says why in its own field; error means the request itself failed', async () => {
    const env = env0();
    const cookie = await cookieFor('octo', env);
    const { id } = await (await handle(req('/api/projects', { repo: 'octo/hello' }, { cookie }), env, {})).json();
    const dep = (await (await handle(req(`/api/projects/${id}/deploy`, {}, { cookie }), env, { startJob: async () => {}, fetchImpl, githubFetch: publicRepo })).json()).id;
    env.DB.raw.run("UPDATE deployments SET status = 'failed', log = 'clone octo/hello\nerror: no start script\n' WHERE id = ?", [dep]);
    const got = await (await handle(req(`/api/deployments/${dep}`, null, { cookie }), env, {})).json();
    expect(got).toMatchObject({ status: 'failed', step: 2, reason: 'no start script' });
    expect(got.error).toBeUndefined();
  });

  test('another signed-in person cannot deploy or read the project', async () => {
    const env = env0();
    const owner = await cookieFor('octo', env);
    const other = await cookieFor('mallory', env);
    const { id } = await (await handle(req('/api/projects', { repo: 'octo/hello' }, { cookie: owner }), env, {})).json();
    expect((await handle(req(`/api/projects/${id}/deploy`, {}, { cookie: other }), env, {})).status).toBe(404);
    const d = await handle(req(`/api/projects/${id}/deploy`, {}, { cookie: owner }), env, { startJob: async () => {}, fetchImpl, githubFetch: publicRepo });
    expect(d.status).toBe(202);
    const depId = (await d.json()).id;
    expect((await handle(req(`/api/deployments/${depId}`, null, { cookie: other }), env, {})).status).toBe(404);
  });

  test('signed out: no project, no deploy, no deployment', async () => {
    const env = env0();
    expect((await handle(req('/api/projects', { repo: 'octo/hello' }), env, {})).status).toBe(401);
    expect((await handle(req('/api/projects/0000000000000000/deploy', {}), env, {})).status).toBe(401);
    expect((await handle(req('/api/deployments/0000000000000000'), env, {})).status).toBe(401);
  });

  test('refuses a bad repo and unknown ids', async () => {
    const env = env0();
    const cookie = await cookieFor('octo', env);
    expect((await handle(req('/api/projects', { repo: 'a/b;ls' }, { cookie }), env, {})).status).toBe(400);
    expect((await handle(req('/api/deployments/x', null, { cookie }), env, {})).status).toBe(404);
    expect(parseRepo('https://github.com/octo/hello')).toEqual({ owner: 'octo', repo: 'hello' });
    expect(parseRepo('https://github.com/octo/hello/')).toEqual({ owner: 'octo', repo: 'hello' });
    expect((await handle(req('/api/projects', { repo: 'not-a-repo' }), env, {})).status).toBe(400);
    const empty = await handle(req('/api/projects', { repo: '' }), env, {});
    expect(empty.status).toBe(400);
    expect((await empty.json()).error).toBe('Enter a GitHub repository, like owner/repo.');
    const unauth = await handle(req('/api/projects', { repo: 'octo/hello' }), env, {});
    expect(unauth.status).toBe(401);
    expect((await unauth.json()).error).toBe('Sign in first.');
  });

  test.each(['/nope', '/projects'])('serves an HTML 404 for %s', async (path) => {
    const res = await handle(req(path), env0());
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toContain('<a href="/">');
  });

  test('serves a JSON 404 for an unknown API path', async () => {
    const res = await handle(req('/api/nope'), env0());
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toBe('application/json');
    expect(await res.json()).toEqual({ error: 'not found' });
  });

  test('serves an SVG favicon', async () => {
    const res = await handle(req('/favicon.ico'), env0());
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/svg+xml');
    expect(await res.text()).toBe(ICON_SVG);
  });

  // The script lives inside a template string, which eats backslashes: parse what the browser actually gets.
  test('every page of Ship is the built one, and any other address says not found with it', async () => {
    const env = { ...env0(), ASSETS };
    for (const [path, status] of [['/', 200], ['/new', 200], ['/p/00000000000000a1/secrets', 200], ['/nope', 404]]) {
      const res = await handle(req(path), env, {});
      expect([path, res.status, res.headers.get('content-type')]).toEqual([path, status, 'text/html; charset=utf-8']);
      expect(await res.text()).toContain('src="/_ship/');
    }
  });
  test('the page may run no script of its own in the HTML, only files', async () => {
    const csp = (await handle(req('/'), { ...env0(), ASSETS }, {})).headers.get('content-security-policy');
    expect(csp).toContain("script-src 'self'");
    expect(/script-src [^;]*unsafe/.test(csp)).toBe(false);
  });
  test("the files of Ship's pages never take the place of a deployed app's own", async () => {
    // Cloudflare would answer them by their path on every host, so the Worker goes first for all but /_ship/ (ADR 0046).
    const conf = Bun.TOML.parse(await Bun.file(new URL('../wrangler.toml', import.meta.url)).text());
    expect(conf.assets.run_worker_first).toEqual(['/*', '!/_ship/*']);
    expect(conf.assets.not_found_handling).toBeUndefined();
    let asked = 0;
    const env = { ...env0(), ASSETS: { fetch: async () => { asked++; return new Response('ship'); } } };
    for (const path of ['/', '/new', '/about', '/assets/index.js']) await handle(new Request(`https://hello-octo.app.flisk.si${path}`), env, { fetchImpl: async () => new Response('app') });
    expect(asked).toBe(0);
  });
});

describe('public names', () => {
  test('two people who add the same repo do not share a public name', async () => {
    const env = env0();
    const alice = await cookieFor('alice', env);
    const bob = await cookieFor('bob', env);
    const a = await (await handle(req('/api/projects', { repo: 'octo/hello' }, { cookie: alice }), env, {})).json();
    const b = await (await handle(req('/api/projects', { repo: 'octo/hello' }, { cookie: bob }), env, {})).json();
    const slugs = await env.DB.prepare('SELECT id, slug FROM projects').all();
    const byId = Object.fromEntries(slugs.results.map((r) => [r.id, r.slug]));
    expect(byId[a.id]).toBeDefined();
    expect(byId[b.id]).not.toBe(byId[a.id]);
    expect(byId[b.id]).toMatch(/^[a-z0-9-]{3,40}$/);
  });
});

describe('security headers (#21)', () => {
  test('sends baseline security headers on / and /api/*', async () => {
    const env = env0();
    for (const path of ['/', '/api/me']) {
      const res = await handle(req(path), env, {});
      expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
      expect(res.headers.get('strict-transport-security')).toContain('max-age=');
      expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('permissions-policy')).toBeTruthy();
    }
  });
});
