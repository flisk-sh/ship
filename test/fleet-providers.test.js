import { hiddenRepo, publicRepo } from './github-fake.js';
import { describe, expect, test } from 'bun:test';
import { freeOrder, providerList, whyNot } from '../src/fleet-providers.js';
import { TARGETS } from '../src/targets.js';
import { handle } from '../src/index.js';
import { sessionCookie } from './session.js';
import { fakeD1 } from './d1.js';
import { keyEnv } from './fleet-key.js';

// A Fleet that records calls and answers the connections given.
function fakeFleet(connections = {}, { putStatus = 200 } = {}) {
  const calls = [];
  const fetchImpl = async (url, { method, body }) => {
    const path = new URL(url).pathname;
    calls.push([method, path, body ? JSON.parse(body) : undefined]);
    if (method === 'GET' && path === '/v1/connections') return new Response(JSON.stringify({ connections }));
    if (method === 'PUT') return new Response(JSON.stringify(putStatus === 200 ? { ok: true } : { error: 'That does not look like an API key.' }), { status: putStatus });
    return new Response(JSON.stringify({ ok: true }));
  };
  return { calls, fetchImpl };
}
const env = () => ({ DB: fakeD1(), SESSION_SECRET: 'x'.repeat(40), LOGIN_PUBLIC_KEY: 'AAAA', ...keyEnv });
const call = async (e, fleet, method, path, body, login = 'octo') => {
  const cookie = (await sessionCookie(e, { login, id: 7 })).split(';')[0];
  const res = await handle(new Request(`https://ship.test${path}`, { method, headers: { cookie, 'x-flisk-account': '7', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), e, { fetchImpl: fleet.fetchImpl });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

describe('free providers only', () => {
  test('only free providers that can give a link are used; renewing plans go first', () => {
    expect(freeOrder(['e2b', 'upstash', 'freestyle', 'morph', 'fleetpod', 'anona', 'nope'])).toEqual(['freestyle', 'upstash', 'e2b']);
    expect(whyNot('fleetpod')).toBe('cannot give an app a public link yet');
    expect(whyNot('digitalocean')).not.toBeNull();
  });

  test('a chosen provider is used alone, and nothing when it is not connected', () => {
    expect(freeOrder(['upstash', 'e2b'], 'e2b')).toEqual(['e2b']);
    expect(freeOrder(['upstash'], 'e2b')).toEqual([]);
  });

  test('a deploy with no free provider starts no pod and says why', async () => {
    const e = env();
    e.DB.raw.run("INSERT INTO projects (id, owner, repo, user_login, slug, created_at) VALUES ('p1', 'o', 'r', 'octo', 'r-o', 'now')");
    e.DB.raw.run("INSERT INTO deployments (id, project_id, status, log, created_at) VALUES ('d1', 'p1', 'queued', '', 'now')");
    const fleet = fakeFleet({ morph: { hint: '1234' } });
    const real = globalThis.fetch;
    globalThis.fetch = fleet.fetchImpl;
    try { await TARGETS.fleet.run(e, { project: { id: 'p1', owner: 'o', repo: 'r' }, deploymentId: 'd1', login: 'octo', secrets: {} }, { githubFetch: hiddenRepo }).catch(() => {}); } finally { globalThis.fetch = real; }
    expect(fleet.calls.map((c) => `${c[0]} ${c[1]}`)).toEqual(['GET /v1/connections']);
    expect(e.DB.raw.query("SELECT log FROM deployments WHERE id = 'd1'").get().log).toContain('no free provider');
  });
});

describe('a deploy asked for by the person', () => {
  const ask = async (fetchImpl, provider = null) => {
    const e = env();
    e.DB.raw.run("INSERT INTO projects (id, owner, repo, user_login, slug, created_at, provider) VALUES ('00000000000000a1', 'o', 'r', 'octo', 'r-o', 'now', ?)", [provider]);
    let started = 0;
    const cookie = (await sessionCookie(e, { login: 'octo', id: 7 })).split(';')[0];
    const res = await handle(new Request('https://ship.test/api/projects/00000000000000a1/deploy', { method: 'POST', headers: { cookie, 'x-flisk-account': '7' } }), e, { fetchImpl, githubFetch: publicRepo, startJob: async () => { started++; } });
    return { status: res.status, body: await res.json(), started, rows: e.DB.raw.query('SELECT count(*) AS n FROM deployments').get().n };
  };

  test('with no usable provider nothing is queued, and the answer says what is needed', async () => {
    const r = await ask(fakeFleet({ morph: { hint: '1234' } }).fetchImpl);
    expect(r).toMatchObject({ status: 409, body: { needs: 'provider' }, started: 0, rows: 0 });
    expect(r.body.error).toContain('connect a free provider');
  });

  test('a project set to a provider that is gone says so', async () => {
    const r = await ask(fakeFleet({ upstash: { hint: '1234' } }).fetchImpl, 'e2b');
    expect(r).toMatchObject({ status: 409, body: { needs: 'provider' }, started: 0, rows: 0 });
    expect(r.body.error).toContain('chosen for this project');
  });

  test('when Fleet does not answer it is not blamed on the person', async () => {
    const r = await ask(async () => new Response('{}', { status: 500 }));
    expect(r).toMatchObject({ status: 502, started: 0, rows: 0 });
    expect(r.body.needs).toBeUndefined();
  });

  test('with a free provider it starts', async () => {
    expect(await ask(fakeFleet({ upstash: { hint: '1234' } }).fetchImpl)).toMatchObject({ status: 202, started: 1, rows: 1 });
  });
});

describe('the providers screen', () => {
  test('lists connected first, never a key', async () => {
    const r = await providerList({ ...keyEnv }, 'octo', fakeFleet({ e2b: { hint: 'abcd' } }).fetchImpl);
    expect(r.providers[0]).toMatchObject({ id: 'e2b', connected: true, hint: 'abcd', whyNot: null });
    expect(r.order).toEqual(['e2b']);
  });

  test('connect passes only the provider\'s own fields to Fleet; disconnect removes', async () => {
    const e = env();
    const fleet = fakeFleet();
    expect((await call(e, fleet, 'PUT', '/api/providers/upstash', { key: 'box_123456789', extra: 'x' })).status).toBe(200);
    expect(fleet.calls.at(-1)).toEqual(['PUT', '/v1/connections/upstash', { key: 'box_123456789' }]);
    expect((await call(e, fleet, 'DELETE', '/api/providers/upstash')).status).toBe(200);
    expect((await call(e, fleet, 'PUT', '/api/providers/constructor', { key: 'box_123456789' })).status).toBe(404);
    expect((await call(e, fakeFleet({}, { putStatus: 400 }), 'PUT', '/api/providers/upstash', { key: 'x' })).status).toBe(400);
  });

  test('a project takes a usable provider, only by its owner', async () => {
    const e = env();
    e.DB.raw.run("INSERT INTO projects (id, owner, repo, user_login, slug, created_at) VALUES ('0123456789abcdef', 'o', 'r', 'octo', 'r-o', 'now')");
    const fleet = fakeFleet();
    expect((await call(e, fleet, 'PUT', '/api/projects/0123456789abcdef/provider', { provider: 'e2b' })).status).toBe(200);
    expect(e.DB.raw.query('SELECT provider FROM projects').get().provider).toBe('e2b');
    expect((await call(e, fleet, 'PUT', '/api/projects/0123456789abcdef/provider', { provider: 'morph' })).status).toBe(400);
    expect((await call(e, fleet, 'PUT', '/api/projects/0123456789abcdef/provider', { provider: null }, 'eve')).status).toBe(404);
  });
});
