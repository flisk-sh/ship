import { Database } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { sessionCookie } from './session.js';
import { checkName, shortNameOfHost, suggestNames } from '../src/short-name.js';
import { askName, expire, isApprover, resolveShort } from '../src/short-requests.js';
import { fliskUses } from '../src/flisk-names.js';
import { keepHosts, reservedFile } from '../scripts/keep-hosts.mjs';
import { fakeD1 } from './d1.js';

const SECRET = 'test-session-secret-0123456789abcdef';
const A = 'a'.repeat(16), B = 'b'.repeat(16);
const DAY = 24 * 3600 * 1000;

// GitHub and DNS as Ship sees them: only the names given here are Flisk's.
const world = ({ repos = [], hosts = [], down = false } = {}) => async (u) => {
  const url = String(u?.url || u);
  if (down) throw new Error('down');
  if (url.includes('/orgs/flisk-sh/repos')) return Response.json(repos.map((name) => ({ name })));
  const repo = /repos\/flisk-sh\/(.+)$/.exec(url)?.[1];
  if (repo) return new Response('{}', { status: repos.includes(repo) ? 200 : 404 });
  const host = /dns-query\?name=(.+)\.flisk\.si/.exec(url)?.[1];
  if (host) return Response.json(hosts.includes(host) ? { Status: 0, Answer: [{ data: '1.1.1.1' }] } : { Status: 3 });
  return new Response(`pod ${url}`);
};

// odykyi (the approver) deployed ak-lmn/githolo first; then ak-lmn did.
function setup(fetchImpl = world()) {
  const db = fakeD1();
  const add = (id, login, slug, repo = 'githolo') => {
    db.raw.run(`INSERT INTO projects (id, owner, repo, user_login, slug, created_at) VALUES ('${id}', 'ak-lmn', '${repo}', '${login}', '${slug}', '1')`);
    db.raw.run(`INSERT INTO deployments (id, project_id, status, url, log, created_at) VALUES ('${id}', '${id}', 'live', 'https://${login}.example.test', '', '3')`);
  };
  add(A, 'odykyi', 'githolo-ak-lmn'); add(B, 'ak-lmn', 'githolo-ak-lmn-e480eb');
  const env = { DB: db, SESSION_SECRET: SECRET, SHIP_APPROVERS: 'odykyi' };
  const api = async (login, method, path, body) => {
    const cookie = login ? (await sessionCookie(env, { login, id: 7 })).split(';')[0] : '';
    const res = await handle(new Request(`https://ship.test${path}`, { method, headers: { cookie, 'x-flisk-account': '7' }, body: body && JSON.stringify(body) }), env, { fetchImpl });
    return { status: res.status, ...(await res.json().catch(() => ({}))) };
  };
  const call = (login, id, name) => api(login, name === undefined ? 'GET' : 'PUT', `/api/projects/${id}/short`, name === undefined ? undefined : { name });
  const row = (name) => db.raw.query(`SELECT * FROM short_names WHERE name = '${name}' AND state IN ('waiting', 'approved', 'old', 'blocked')`).get();
  const decide = (name, action, reason, login = 'odykyi') => api(login, 'POST', `/api/requests/${row(name).id}`, { action, reason });
  const give = async (login, id, name) => { await call(login, id, name); return decide(name, 'approve'); };
  const visit = async (host, path = '/') => { const r = await handle(new Request(`https://${host}${path}`), env, { fetchImpl }); return { status: r.status, to: r.headers.get('location'), text: await r.text() }; };
  const project = (id) => ({ id, owner: 'ak-lmn', repo: 'githolo' });
  return { db, env, add, api, call, row, decide, give, visit, project, fetchImpl };
}

describe('asking and approving', () => {
  test('a name does not work until the approver says yes; then both addresses do', async () => {
    const { call, decide, visit } = setup();
    expect(await call('ak-lmn', B, 'GitHolo')).toMatchObject({ status: 200, short: null, request: { name: 'githolo', state: 'waiting' } });
    expect((await visit('githolo.flisk.sh')).status).toBe(404);
    expect(await decide('githolo', 'approve')).toEqual({ status: 200, state: 'approved' });
    expect(await call('ak-lmn', B)).toMatchObject({ short: 'githolo', shortDomain: 'https://githolo.flisk.sh', request: null });
    for (const host of ['githolo.flisk.sh', 'githolo-ak-lmn-e480eb.app.flisk.si']) expect((await visit(host, '/x?y=1')).text).toBe('pod https://ak-lmn.example.test/x?y=1');
  });

  test("the approver's own request waits like any other, and they may approve it", async () => {
    const { call, decide } = setup();
    expect((await call('odykyi', A, 'githolo')).request.state).toBe('waiting');
    expect((await decide('githolo', 'approve')).state).toBe('approved');
  });

  test('nobody else can see or decide requests, also when signed in', async () => {
    const { api, call, decide, row } = setup();
    await call('ak-lmn', B, 'githolo');
    for (const login of [null, 'ak-lmn', 'odykyi2']) {
      expect((await api(login, 'GET', '/api/requests')).status).toBe(404);
      expect((await decide('githolo', 'approve', '', login)).status).toBe(404);
    }
    expect(row('githolo').state).toBe('waiting');
    expect(await api('ak-lmn', 'GET', '/api/me')).toMatchObject({ status: 200, login: 'ak-lmn' });
    expect(await api('odykyi', 'GET', '/api/me')).toMatchObject({ status: 200, login: 'odykyi', approver: true, waiting: 1 });
    expect(isApprover({}, 'odykyi')).toBe(false);
  });

  test('a refusal needs a reason, the person reads it, and the name is free again', async () => {
    const { call, decide } = setup();
    await call('ak-lmn', B, 'githolo');
    expect((await decide('githolo', 'refuse', ' ')).status).toBe(400);
    await decide('githolo', 'refuse', 'Not your repository');
    expect(await call('ak-lmn', B)).toMatchObject({ short: null, request: { state: 'refused', reason: 'Not your repository' } });
    expect((await call('odykyi', A, 'githolo')).status).toBe(200);
  });

  test('one request is decided once', async () => {
    const { api, call, row } = setup();
    await call('ak-lmn', B, 'githolo');
    const { id } = row('githolo');
    await api('odykyi', 'POST', `/api/requests/${id}`, { action: 'approve' });
    for (const action of ['approve', 'refuse']) expect((await api('odykyi', 'POST', `/api/requests/${id}`, { action, reason: 'x' })).status).toBe(409);
    expect(row('githolo').state).toBe('approved');
  });

  test('the approver sees who asks, for what, and what they have', async () => {
    const { add, api, call, give } = setup();
    add('c'.repeat(16), 'odykyi', 'other-ak-lmn', 'other');
    await give('odykyi', A, 'githolo');
    await call('odykyi', 'c'.repeat(16), 'other');
    expect((await api('odykyi', 'GET', '/api/requests')).waiting).toMatchObject([{ name: 'other', login: 'odykyi', repo: 'ak-lmn/other', ownRepo: false, long: 'https://other-ak-lmn.app.flisk.si', others: ['githolo'], clash: false, replaces: null }]);
  });

  test('a cancelled request, and one nobody decided in 30 days, free the name', async () => {
    const { api, call, env, project, fetchImpl, row } = setup();
    await call('ak-lmn', B, 'githolo');
    expect((await api('ak-lmn', 'DELETE', `/api/projects/${B}/short`)).request).toBeNull();
    expect((await call('odykyi', A, 'githolo')).status).toBe(200);
    await expire(env.DB, Date.now() + 29 * DAY);
    expect(row('githolo').user_login).toBe('odykyi');
    expect(await askName(env, project(B), 'ak-lmn', 'githolo', { fetchImpl }, Date.now() + 31 * DAY)).toEqual({ state: 'waiting' });
  });
});

describe('taken names and limits', () => {
  test('a name somebody asked for or has is taken, with free names suggested', async () => {
    const { call, decide } = setup();
    await call('odykyi', A, 'githolo');
    const taken = { status: 409, error: 'githolo is taken.', suggestions: ['githolo-ak-lmn', 'githolo-app', 'githolo-site'] };
    expect(await call('ak-lmn', B, 'githolo')).toEqual(taken);
    await decide('githolo', 'approve');
    expect(await call('ak-lmn', B, 'githolo')).toEqual(taken);
    expect(await call('ak-lmn', B)).toMatchObject({ taken: 'githolo', suggestions: taken.suggestions });
  });
  test('the unique index holds when two people ask at the same moment', () => {
    const { db } = setup();
    const add = (id, project) => db.raw.run(`INSERT INTO short_names (id, name, project_id, user_login, state, asked_at) VALUES ('${id}', 'githolo', '${project}', 'x', 'waiting', '1')`);
    add('1', A);
    expect(() => add('2', B)).toThrow(/unique/i);
  });
  test('at most 3 requests wait and 5 names per person', async () => {
    const { add, call, decide } = setup();
    const ids = [...'cdef01'].map((c) => c.repeat(16));
    ids.forEach((id, i) => add(id, 'ak-lmn', `r${i}`, `r${i}`));
    for (const i of [0, 1, 2]) expect((await call('ak-lmn', ids[i], `name-${i}`)).status).toBe(200);
    expect((await call('ak-lmn', ids[3], 'name-3')).error).toBe('You already have 3 requests waiting.');
    for (const i of [0, 1, 2]) await decide(`name-${i}`, 'approve');
    for (const i of [3, 4]) { await call('ak-lmn', ids[i], `name-${i}`); await decide(`name-${i}`, 'approve'); }
    expect((await call('ak-lmn', ids[5], 'name-5')).error).toBe('You already have 5 short names. Remove one first.');
    expect((await call('ak-lmn', ids[0], 'name-6')).status).toBe(200);
  });
  test('only the owner of the project may read or ask', async () => {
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
  test('suggestions are possible names, also for a very long one', async () => {
    const { db } = setup();
    const long = await suggestNames(db, 'R'.repeat(99), { owner: 'o', login: 'l' });
    expect(long.length).toBe(3);
    for (const n of long) expect(checkName(n)).toBeNull();
  });
  test('an unknown name is a 404; a reserved one is passed on to the site that has it', async () => {
    const { visit } = setup();
    for (const h of ['nobody.flisk.sh', 'a.b.flisk.sh']) expect(await visit(h)).toMatchObject({ status: 404, text: 'No site has this name.' });
    expect((await visit('mcp.flisk.sh', '/mcp')).text).toBe('pod https://mcp.flisk.sh/mcp');
    for (const h of ['flisk.sh', 'ship.flisk.si', 'githolo.flisk.sh.evil.com']) expect(shortNameOfHost(h)).toBeNull();
  });
});

describe('names Flisk makes later (chips)', () => {
  test('Flisk made the repository or site first: refused at once, no deploy needed', async () => {
    expect(await setup(world({ repos: ['chips'] })).call('ak-lmn', B, 'chips')).toMatchObject({ status: 409, error: 'Flisk has a project called chips.' });
    expect(await setup(world({ hosts: ['chips'] })).call('ak-lmn', B, 'chips')).toMatchObject({ status: 409, error: 'chips.flisk.si exists already.' });
  });
  test('Flisk made it between the request and the approval: it cannot be approved', async () => {
    const repos = [];
    const { call, decide, row } = setup(world({ repos }));
    await call('ak-lmn', B, 'chips');
    repos.push('chips');
    expect(await decide('chips', 'approve')).toMatchObject({ status: 409 });
    expect(row('chips').state).toBe('waiting');
  });
  test('no answer from GitHub or DNS never counts as free', async () => {
    const { call, row } = setup(world({ down: true }));
    expect((await call('ak-lmn', B, 'chips')).status).toBe(503);
    expect(row('chips')).toBeNull();
  });
  test('an expired GitHub token does not stop the check', async () => {
    const plain = world({ repos: ['chips'] });
    const f = async (u, init) => (init?.headers?.authorization ? new Response('', { status: 401 }) : plain(u));
    expect(await fliskUses({ GITHUB_TOKEN: 'old' }, 'chips', f)).toBe('Flisk has a project called chips.');
    expect(await fliskUses({ GITHUB_TOKEN: 'old' }, 'other', f)).toBe('free');
  });
  test('the person had it first: the approver sees the clash and can take it back with 30 days notice', async () => {
    const repos = [];
    const { api, call, decide, env, give, project, visit } = setup(world({ repos }));
    await give('ak-lmn', B, 'chips');
    repos.push('chips');
    expect((await api('odykyi', 'GET', '/api/requests')).names).toMatchObject([{ name: 'chips', clash: true }]);
    expect((await decide('chips', 'takeback', 'Flisk has a project called chips')).status).toBe(200);
    expect(await call('ak-lmn', B)).toMatchObject({ short: 'chips', leaving: { reason: 'Flisk has a project called chips', offer: 'chips-ak-lmn' } });
    expect((await visit('chips.flisk.sh')).status).toBe(200);
    // The offered name works at once, and the old address leads there.
    expect(await call('ak-lmn', B, 'chips-ak-lmn')).toMatchObject({ short: 'chips-ak-lmn', leaving: null, request: null });
    expect(await visit('chips.flisk.sh', '/a?b=1')).toMatchObject({ status: 307, to: 'https://chips-ak-lmn.flisk.sh/a?b=1' });
    repos.length = 0;
    expect((await call('ak-lmn', B, 'chips')).error).toBe('chips is taken.');
    expect(await resolveShort(env.DB, 'chips', Date.now() + 31 * DAY)).toBeNull();
    expect(project(B).id).toBe(B);
  });
  test('without an answer from the person, the name stops after 30 days', async () => {
    const { decide, env, give } = setup();
    await give('ak-lmn', B, 'chips');
    await decide('chips', 'takeback', 'needed');
    expect(await resolveShort(env.DB, 'chips', Date.now() + 29 * DAY)).toEqual({ slug: 'githolo-ak-lmn-e480eb' });
    await expire(env.DB, Date.now() + 31 * DAY);
    expect(await resolveShort(env.DB, 'chips', Date.now() + 31 * DAY)).toBeNull();
  });
});

describe('changing, removing, deleting', () => {
  test('the old name works until the new one is approved, then sends visitors on for 30 days', async () => {
    const { call, decide, env, give, visit } = setup();
    await give('ak-lmn', B, 'chips');
    await call('ak-lmn', B, 'snacks');
    expect((await visit('chips.flisk.sh')).status).toBe(200);
    await decide('snacks', 'approve');
    expect(await visit('chips.flisk.sh', '/p')).toMatchObject({ status: 307, to: 'https://snacks.flisk.sh/p' });
    expect((await call('odykyi', A, 'chips')).status).toBe(409);
    expect(await resolveShort(env.DB, 'chips', Date.now() + 31 * DAY)).toBeNull();
  });
  test('the same person gets an old name back without approval, and the two swap', async () => {
    const { call, decide, give, visit } = setup();
    await give('ak-lmn', B, 'chips');
    await call('ak-lmn', B, 'snacks'); await decide('snacks', 'approve');
    expect(await call('ak-lmn', B, 'chips')).toMatchObject({ short: 'chips' });
    expect(await visit('snacks.flisk.sh')).toMatchObject({ status: 307, to: 'https://chips.flisk.sh/' });
  });
  test('a removed name stops at once and is held 30 days', async () => {
    const { call, env, give, project, fetchImpl, visit } = setup();
    await give('ak-lmn', B, 'chips');
    expect(await call('ak-lmn', B, null)).toMatchObject({ short: null, shortDomain: null });
    expect((await visit('chips.flisk.sh')).status).toBe(404);
    expect((await call('odykyi', A, 'chips')).error).toBe('chips is taken.');
    expect(await askName(env, project(A), 'odykyi', 'chips', { fetchImpl }, Date.now() + 31 * DAY)).toEqual({ state: 'waiting' });
  });
  test('deleting the app stops every name of it, also redirects and requests', async () => {
    const { api, call, decide, give, row, visit } = setup();
    await give('ak-lmn', B, 'chips');
    await call('ak-lmn', B, 'snacks'); await decide('snacks', 'approve');
    await call('ak-lmn', B, 'third');
    expect((await api('ak-lmn', 'DELETE', `/api/projects/${B}`)).status).toBe(204);
    for (const n of ['chips', 'snacks', 'third']) expect((await visit(`${n}.flisk.sh`)).status).toBe(404);
    expect(row('third')).toBeNull();
    expect((await call('odykyi', A, 'snacks')).status).toBe(409);
  });
  test('a name stopped for abuse stops at once and nobody gets it again', async () => {
    const { call, decide, env, give, project, fetchImpl, visit } = setup();
    await give('ak-lmn', B, 'chips');
    await decide('chips', 'block', 'Fake sign-in page');
    expect((await visit('chips.flisk.sh')).status).toBe(404);
    expect(await call('ak-lmn', B)).toMatchObject({ short: null, request: { state: 'blocked', reason: 'Fake sign-in page' } });
    for (const [login, id] of [['ak-lmn', B], ['odykyi', A]]) expect((await askName(env, project(id), login, 'chips', { fetchImpl }, Date.now() + 400 * DAY)).status).toBe(409);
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
    expect((await setup().visit('ship-login.flisk.sh')).text).toBe('No site has this name.');
  });
  test('a name somebody already holds keeps working when it becomes reserved later', async () => {
    const { db, visit } = setup();
    db.raw.run(`INSERT INTO short_names (id, name, project_id, user_login, state, asked_at) VALUES ('1', 'ship', '${B}', 'ak-lmn', 'approved', '1')`);
    expect((await visit('ship.flisk.sh')).text).toBe('pod https://ak-lmn.example.test/');
  });
});

test('the migration makes the same table and indexes as schema.sql', async () => {
  const read = (file) => Bun.file(new URL(`../${file}`, import.meta.url)).text();
  const shape = async (file, then = '') => {
    const db = new Database(':memory:');
    db.exec(await read(file));
    if (then) db.exec(then);
    return { columns: db.query('PRAGMA table_info(short_names)').all(), indexes: db.query("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'short_names' ORDER BY name").all() };
  };
  const later = (await read('migrations/0011_github_ids.sql')).split('\n').filter((l) => l.startsWith('ALTER TABLE short_names'));
  const made = await shape('migrations/0009_short_name.sql', later.join('\n'));
  expect(made.columns.length).toBe(13);
  expect(made).toEqual(await shape('schema.sql'));
});
