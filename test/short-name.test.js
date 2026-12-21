import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { sessionCookie } from '../src/session.js';
import { checkName, shortNameOfHost, suggestNames } from '../src/short-name.js';
import { keepHosts, reservedFile } from '../scripts/keep-hosts.mjs';
import { fakeD1 } from './d1.js';

const SECRET = 'test-session-secret-0123456789abcdef';
const A = 'a'.repeat(16), B = 'b'.repeat(16);
// odykyi deployed ak-lmn/githolo first; then ak-lmn did.
function setup() {
  const db = fakeD1();
  db.raw.run(`INSERT INTO projects (id, owner, repo, user_login, slug, created_at) VALUES ('${A}', 'ak-lmn', 'githolo', 'odykyi', 'githolo-ak-lmn', '1')`);
  db.raw.run(`INSERT INTO projects (id, owner, repo, user_login, slug, created_at) VALUES ('${B}', 'ak-lmn', 'githolo', 'ak-lmn', 'githolo-ak-lmn-e480eb', '2')`);
  for (const [d, p] of [['d1', A], ['d2', B]]) db.raw.run(`INSERT INTO deployments (id, project_id, status, url, log, created_at) VALUES ('${d}', '${p}', 'live', 'https://${d}.example.test', '', '3')`);
  const env = { DB: db, SESSION_SECRET: SECRET };
  const call = async (login, id, name) => {
    const cookie = login ? (await sessionCookie(env, login)).split(';')[0] : '';
    const res = await handle(new Request(`https://ship.test/api/projects/${id}/short`, name === undefined ? { headers: { cookie } } : { method: 'PUT', headers: { cookie }, body: JSON.stringify({ name }) }), env);
    return { status: res.status, ...(await res.json()) };
  };
  return { db, env, call };
}

describe('short names', () => {
  test('a free name is set and both addresses serve the app', async () => {
    const { env, call } = setup();
    expect(await call('ak-lmn', B, 'GitHolo')).toEqual({ status: 200, short: 'githolo', shortDomain: 'https://githolo.flisk.sh' });
    for (const host of ['githolo.flisk.sh', 'githolo-ak-lmn-e480eb.app.flisk.si']) {
      let seen;
      await handle(new Request(`https://${host}/x?y=1`), env, { fetchImpl: async (u) => { seen = u; return new Response('hi'); } });
      expect(seen).toBe('https://d2.example.test/x?y=1');
    }
  });

  test('a taken name answers 409 with free names, and one of those can be used', async () => {
    const { call } = setup();
    await call('odykyi', A, 'githolo');
    const r = await call('ak-lmn', B, 'githolo');
    expect(r).toEqual({ status: 409, error: 'githolo is taken.', suggestions: ['githolo-ak-lmn', 'githolo-app', 'githolo-site'] });
    expect((await call('ak-lmn', B, r.suggestions[0])).status).toBe(200);
  });

  test('the unique index holds when two people ask at the same moment', () => {
    const { db } = setup();
    db.raw.run(`UPDATE projects SET short = 'githolo' WHERE id = '${A}'`);
    expect(() => db.raw.run(`UPDATE projects SET short = 'githolo' WHERE id = '${B}'`)).toThrow(/unique/i);
  });

  test('changing, removing or deleting frees the name', async () => {
    const { call, db } = setup();
    await call('odykyi', A, 'githolo');
    await call('odykyi', A, 'githolo-old');
    expect((await call('ak-lmn', B, 'githolo')).status).toBe(200);
    expect(await call('ak-lmn', B, null)).toEqual({ status: 200, short: null, shortDomain: null });
    db.raw.run(`DELETE FROM projects WHERE id = '${A}'`);
    expect((await call('ak-lmn', B, 'githolo-old')).status).toBe(200);
  });

  test('saving the name a project already has is fine', async () => {
    const { call } = setup();
    await call('ak-lmn', B, 'githolo');
    expect((await call('ak-lmn', B, 'githolo')).status).toBe(200);
  });

  test('a name held by another project of the same person names that project', async () => {
    const { call, db } = setup();
    db.raw.run(`INSERT INTO projects (id, owner, repo, user_login, slug, created_at, short) VALUES ('${'c'.repeat(16)}', 'x', 'y', 'ak-lmn', 'y-x', '4', 'mine')`);
    expect((await call('ak-lmn', B, 'mine')).error).toBe('Your project x/y already uses mine.');
  });

  test('a person holds at most 5', async () => {
    const { call, db } = setup();
    for (let i = 0; i < 5; i++) db.raw.run(`INSERT INTO projects (id, owner, repo, user_login, slug, created_at, short) VALUES ('p${i}', 'x', 'y${i}', 'ak-lmn', 'y${i}-x', '4', 'name-${i}')`);
    expect((await call('ak-lmn', B, 'githolo')).status).toBe(409);
    expect(db.raw.query(`SELECT short FROM projects WHERE id = '${B}'`).get().short).toBeNull();
  });

  test('only the owner may read or set it', async () => {
    const { call } = setup();
    expect((await call(null, B, 'githolo')).status).toBe(401);
    expect((await call('odykyi', B, 'githolo')).status).toBe(404);
    expect((await call('odykyi', B)).status).toBe(404);
  });

  test('bad and reserved names are refused', async () => {
    for (const n of ['ab', '-abc', 'abc-', 'a.b', 'xn--abc', 'x'.repeat(41), 'mcp', 'login', 'my-flisk', 7, {}]) expect(checkName(n)).not.toBeNull();
    const { call } = setup();
    expect(await call('ak-lmn', B, 'login')).toMatchObject({ status: 400, error: 'login is reserved, or looks too much like a Flisk address.', suggestions: ['githolo', 'githolo-ak-lmn', 'githolo-app'] });
    expect((await call('ak-lmn', B, { a: 1 })).status).toBe(400);
  });

  test('before anything is typed, the repository name comes first if it is free', async () => {
    const { call, db } = setup();
    expect((await call('ak-lmn', B)).suggestions[0]).toBe('githolo');
    expect((await call('ak-lmn', B)).taken).toBeNull();
    await call('odykyi', A, 'githolo');
    expect(await call('ak-lmn', B)).toMatchObject({ taken: 'githolo', suggestions: ['githolo-ak-lmn', 'githolo-app', 'githolo-site'] });
    const long = await suggestNames(db, 'R'.repeat(99), { owner: 'o', login: 'l' });
    expect(long.length).toBe(3);
    for (const n of long) expect(checkName(n)).toBeNull();
  });

  test('an unknown name is a 404; a reserved one is passed on to the site that has it', async () => {
    const { env } = setup();
    const none = { fetchImpl: async () => { throw new Error('should not be called'); } };
    for (const h of ['nobody.flisk.sh', 'a.b.flisk.sh']) expect((await handle(new Request(`https://${h}/`), env, none)).status).toBe(404);
    const res = await handle(new Request('https://mcp.flisk.sh/mcp'), env, { fetchImpl: async (r) => new Response(r.url) });
    expect(await res.text()).toBe('https://mcp.flisk.sh/mcp');
    for (const h of ['flisk.sh', 'ship.flisk.si', 'githolo.flisk.sh.evil.com']) expect(shortNameOfHost(h)).toBeNull();
  });
});

describe('reserved names and keep-hosts', () => {
  const Z = 'a'.repeat(32), S = 'b'.repeat(32), ACC = 'c'.repeat(32);
  const api = (over, posts = []) => async (url, init) => {
    if (init.method === 'POST') { posts.push([url.split('/v4')[1], JSON.parse(init.body)]); return Response.json({ success: true, result: {} }); }
    const answers = {
      '/zones?name=flisk.sh': [{ id: Z, account: { id: ACC } }], '/zones?name=flisk.si': [{ id: S, account: { id: ACC } }],
      [`/zones/${Z}/workers/routes`]: [{ pattern: 'demo.flisk.sh/*' }, { pattern: '*.flisk.sh/*' }], [`/zones/${S}/workers/routes`]: [{ pattern: 'newcode.flisk.si/signin' }],
      [`/zones/${Z}/dns_records?per_page=5000`]: [{ name: 'flisk.sh', type: 'A' }, { name: '*.flisk.sh', type: 'A' }, { name: 'cmd.flisk.sh', type: 'CNAME' }, { name: 'mcp.flisk.sh', type: 'AAAA' }, { name: '_atproto.flisk.sh', type: 'TXT' }],
      [`/zones/${S}/dns_records?per_page=5000`]: [{ name: 'render.flisk.si', type: 'CNAME' }, { name: 'customer.flisk.si', type: 'AAAA' }],
      [`/accounts/${ACC}/workers/domains`]: [{ hostname: 'mcp.flisk.sh', service: 'x' }, { hostname: 'demo.flisk.sh', service: 'x' },
        { hostname: 'brandnew.flisk.si', service: 'x' }, { hostname: 'customer.flisk.si', service: 'flisk-founder-short' }], ...over };
    const result = answers[url.split('/v4')[1]];
    return Response.json(result ? { success: true, result } : { success: false, errors: [{ message: 'no' }] });
  };
  const run = (over, posts) => keepHosts({ token: 't', known: ['ship'], log() {}, fetchImpl: api(over, posts) });

  test('every other site on flisk.sh, on a Worker or not, gets a route with no Worker unless it has a route', async () => {
    const posts = [];
    await run({}, posts);
    expect(posts).toEqual([[`/zones/${Z}/workers/routes`, { pattern: 'mcp.flisk.sh/*' }], [`/zones/${Z}/workers/routes`, { pattern: 'cmd.flisk.sh/*' }]]);
  });
  test('the names of all live Flisk sites are reserved, not those of Founder customers', async () => {
    const names = await run({});
    expect(names).toEqual(['brandnew', 'cmd', 'demo', 'mcp', 'newcode', 'render', 'ship']);
    expect(reservedFile(names)).toContain("export const RESERVED_HOSTS = [\n  'brandnew',");
  });
  test('it fails, which stops the deploy, when Cloudflare refuses or hides a zone', async () => {
    await expect(run({ '/zones?name=flisk.sh': [] })).rejects.toThrow('cannot see the zone flisk.sh');
    await expect(run({ [`/accounts/${ACC}/workers/domains`]: null })).rejects.toThrow('no');
    await expect(run({ '/zones?name=flisk.sh': [{ id: '../x', account: { id: ACC } }] })).rejects.toThrow('cannot see the zone');
  });
  test('Flisk names cannot be taken or suggested', async () => {
    const { call, db } = setup();
    for (const n of ['ship', 'chat', 'fleet', 'login', 'founder', 'host', 'code', 'pages', 'www', 'mcp', 'flisk', 'flisk-login']) {
      expect((await call('ak-lmn', B, n)).status).toBe(400);
      expect(await suggestNames(db, n, { owner: 'o', login: 'l' })).not.toContain(n);
    }
  });
  test('names that imitate Flisk are refused', () => {
    for (const n of ['ship-login', 'login-ship', 'githolo-login', 'my-l0gin', 'sh1p', 'shlp', 's-h-i-p', 'log-in', 'f1isk', 'fl-isk-app', 'ship-app', 'chat-official', 'secure-ship', 'ship-support', 'founder-pay', 'adrnin'])
      expect([n, checkName(n)]).toEqual([n, expect.stringContaining('looks too much like')]);
  });
  test('ordinary names that only share a word with Flisk stay free', () => {
    for (const n of ['githolo', 'githolo-app', 'githolo-ak-lmn', 'my-chat', 'maps-ak-lmn', 'space-ship', 'shipping', 'shop', 'chip', 'author', 'payload', 'code-golf'])
      expect([n, checkName(n)]).toEqual([n, null]);
  });
  test('a lookalike nobody holds is a 404, not passed on', async () => {
    const { env } = setup();
    const none = { fetchImpl: async () => { throw new Error('should not be called'); } };
    expect((await handle(new Request('https://ship-login.flisk.sh/'), env, none)).status).toBe(404);
  });
  test('a name somebody already holds keeps working when it becomes reserved later', async () => {
    const { env, db } = setup();
    db.raw.run(`UPDATE projects SET short = 'ship' WHERE id = '${B}'`);
    let seen;
    await handle(new Request('https://ship.flisk.sh/'), env, { fetchImpl: async (u) => { seen = u; return new Response('hi'); } });
    expect(seen).toBe('https://d2.example.test/');
  });
});
