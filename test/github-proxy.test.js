import { describe, expect, test } from 'bun:test';
import { githubProxy, proxyBase, proxyKey } from '../src/github-proxy.js';
import { deploy, ENV_PATH, githubCheckCommand } from '../src/deploy.js';
import { envFile } from '../src/secrets.js';
import { fakeD1 } from './d1.js';
import { fakeFleet } from './fleet-fake.js';

const P = '0123456789abcdef';
const here = fakeD1();
for (const id of [P, '0c3d18285d726383']) here.raw.run("INSERT INTO projects (id, owner, repo, created_at) VALUES (?, 'o', ?, 'now')", [id, id]);
const env = { SECRETS_KEY: 'k'.repeat(40), GITHUB_TOKEN: 'ghp_real', DB: here };
function gh(status = 200, headers = {}) {
  const calls = [];
  const fetchImpl = async (u, init) => { calls.push([u, init]); return new Response('{"ok":true}', { status, headers: { 'content-type': 'application/json', ...headers } }); };
  return { calls, fetchImpl };
}
const req = async (path, init = {}, key) => {
  const headers = new Headers(init.headers || {});
  if (key !== undefined) headers.set('authorization', `Bearer ${key}`);
  const r = new Request(`https://ship.flisk.si${path}`, { ...init, headers });
  return [r, new URL(r.url)];
};

describe('github read proxy', () => {
  test('a project key reads GitHub with the Worker token, which the app never sees', async () => {
    const { calls, fetchImpl } = gh();
    const [r, u] = await req(`/gh/${P}/users/octo?x=1`, { headers: { cookie: 'a=b' } }, await proxyKey(env, P));
    const res = await githubProxy(env, r, u, fetchImpl);
    expect(res.status).toBe(200);
    expect(calls[0][0]).toBe('https://api.github.com/users/octo?x=1');
    expect(calls[0][1].headers.get('authorization')).toBe('Bearer ghp_real');
    expect(calls[0][1].headers.get('cookie')).toBeNull();
    expect(await res.text()).not.toContain('ghp_real');
  });

  test('a key for another project, a wrong key or no key is refused before GitHub is called', async () => {
    for (const key of [await proxyKey(env, 'fedcba9876543210'), 'ship_gh_nope', undefined]) {
      const { calls, fetchImpl } = gh();
      const [r, u] = await req(`/gh/${P}/users/octo`, {}, key);
      expect((await githubProxy(env, r, u, fetchImpl)).status).toBe(401);
      expect(calls).toEqual([]);
    }
  });

  test('graphql queries pass, mutations and other writes do not', async () => {
    const key = await proxyKey(env, P);
    const q = gh();
    let [r, u] = await req(`/gh/${P}/graphql`, { method: 'POST', body: JSON.stringify({ query: 'query { viewer { login } }' }) }, key);
    expect((await githubProxy(env, r, u, q.fetchImpl)).status).toBe(200);
    expect(q.calls[0][1].method).toBe('POST');
    const m = gh();
    [r, u] = await req(`/gh/${P}/graphql`, { method: 'POST', body: JSON.stringify({ query: '# hi\n mutation { addStar }' }) }, key);
    expect((await githubProxy(env, r, u, m.fetchImpl)).status).toBe(403);
    [r, u] = await req(`/gh/${P}/repos/o/r/issues`, { method: 'POST', body: '{}' }, key);
    expect((await githubProxy(env, r, u, m.fetchImpl)).status).toBe(405);
    expect(m.calls).toEqual([]);
  });

  test('next-page links point back at the proxy', async () => {
    const { fetchImpl } = gh(200, { link: '<https://api.github.com/user/1/repos?page=2>; rel="next"' });
    const [r, u] = await req(`/gh/${P}/users/octo/repos`, {}, await proxyKey(env, P));
    const res = await githubProxy(env, r, u, fetchImpl);
    expect(res.headers.get('link')).toBe(`<https://ship.flisk.si/gh/${P}/user/1/repos?page=2>; rel="next"`);
  });

  test("a deleted app's key opens nothing", async () => {
    const gone = 'fedcba9876543210';
    const [r, u] = await req(`/gh/${gone}/users/octo`, {}, await proxyKey(env, gone));
    expect((await githubProxy(env, r, u, gh(200).fetchImpl)).status).toBe(401);
  });

  test('an app whose key was seen has a new one, and the old one opens nothing', async () => {
    const seen = '0c3d18285d726383';
    const data = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', data.encode(env.SECRETS_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const old = `ship_gh_${Buffer.from(await crypto.subtle.sign('HMAC', key, data.encode(`github-proxy:${seen}`))).toString('base64url')}`;
    for (const [sent, status] of [[old, 401], [await proxyKey(env, seen), 200]]) {
      const [r, u] = await req(`/gh/${seen}/users/octo`, {}, sent);
      expect((await githubProxy(env, r, u, gh(200).fetchImpl)).status).toBe(status);
    }
  });

  test('other paths are not the proxy', async () => {
    const [r, u] = await req('/api/me');
    expect(await githubProxy(env, r, u)).toBeNull();
  });
});

describe('deploy gives an app the proxy', () => {
  const setup = (answer) => {
    const db = fakeD1();
    db.raw.run("INSERT INTO deployments (id, project_id, status, log, created_at) VALUES ('d1', 'p1', 'queued', '', 'now')");
    const fleet = fakeFleet({ run: (id, cmd) => ({ status: 200, data: { stdout: cmd === githubCheckCommand() ? answer : /curl/.test(cmd) ? '200' : '', exitCode: 0 }, error: null }) });
    return { db, fleet, row: () => db.raw.query("SELECT log FROM deployments WHERE id = 'd1'").get() };
  };
  const github = { key: 'ship_gh_k', base: proxyBase('https://ship.flisk.si', P) };

  test('an app that reads GITHUB_TOKEN and GITHUB_API_URL gets the key and base, the log shows no key', async () => {
    const { db, fleet, row } = setup('yes');
    await deploy({ owner: 'o', repo: 'r' }, { db, fleet, deploymentId: 'd1', sleep: async () => {}, maxPolls: 2, github });
    const cmds = fleet.calls.filter((c) => c[0] === 'run').map((c) => c[2]);
    expect(fleet.calls.filter((c) => c[0] === 'write').map((c) => c.slice(2))).toEqual([[ENV_PATH, envFile({ GITHUB_TOKEN: 'ship_gh_k', GITHUB_API_URL: github.base })]]);
    expect(cmds.join('\n')).not.toContain('ship_gh_k');
    expect(row().log).toContain(`GITHUB_API_URL=${github.base}`);
    expect(row().log).not.toContain('ship_gh_k');
  });

  test('an app that cannot move its API base, or has its own GITHUB_TOKEN, gets nothing from ship', async () => {
    const a = setup('no');
    await deploy({ owner: 'o', repo: 'r' }, { db: a.db, fleet: a.fleet, deploymentId: 'd1', sleep: async () => {}, maxPolls: 2, github });
    expect(a.row().log).not.toContain('github reads go through ship');
    const b = setup('yes');
    await deploy({ owner: 'o', repo: 'r' }, { db: b.db, fleet: b.fleet, deploymentId: 'd1', sleep: async () => {}, maxPolls: 2, github, secrets: { GITHUB_TOKEN: 'mine' } });
    expect(b.fleet.calls.some((c) => c[2] === githubCheckCommand())).toBe(false);
    expect(b.row().log).not.toContain('github reads go through ship');
  });
});
