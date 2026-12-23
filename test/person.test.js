import { beforeAll, describe, expect, spyOn, test } from 'bun:test';
import { handle } from '../src/index.js';
import { signServiceJwt } from '../src/service-jwt.js';
import { fakeD1 } from './d1.js';

const KID = '202612221500';
const AUD = 'https://ship.flisk.si';
const b64u = (buf) => Buffer.from(buf).toString('base64url');
let pair;
beforeAll(async () => {
  const p = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  pair = { priv: b64u(await crypto.subtle.exportKey('pkcs8', p.privateKey)), pub: b64u(await crypto.subtle.exportKey('raw', p.publicKey)) };
});
const T = '2026-12-01T00:00:00.000Z';

// Ana (id 7) has two projects: one on pods with a stored site and a short name, one queued for nothing. Bob has one.
function seeded() {
  const db = fakeD1();
  const project = db.raw.prepare('INSERT INTO projects (id, owner, repo, user_login, user_id, slug, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  project.run('a1', 'ana', 'shop', 'ana', 7, 'shop-ana', T);
  project.run('a2', 'ana', 'blog', 'ana-old', 7, 'blog-ana', T);
  project.run('b1', 'bob', 'site', 'bob', 8, 'site-bob', T);
  const deployment = db.raw.prepare('INSERT INTO deployments (id, project_id, pod_id, status, url, log, static, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  deployment.run('d1', 'a1', 'pod-1', 'live', 'https://shop-ana.app.flisk.si', 'KEY=printed-by-the-app', 1, T);
  deployment.run('d2', 'a2', 'pod-2', 'live', null, '', 0, T);
  deployment.run('d3', 'b1', 'pod-3', 'live', null, '', 1, T);
  db.raw.run("INSERT INTO site_files (deployment_id, path, type, size, data) VALUES ('d1', 'index.html', 'text/html', 2, 'hi'), ('d3', 'index.html', 'text/html', 2, 'yo')");
  db.raw.run(`INSERT INTO project_secrets (project_id, name, value_enc, updated_at) VALUES ('a1', 'API_KEY', 'v1.sealed.value', '${T}'), ('b1', 'X', 'v1.b.b', '${T}')`);
  const name = db.raw.prepare('INSERT INTO short_names (id, name, project_id, user_login, user_id, state, asked_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  name.run('n1', 'shop', 'a1', 'ana', 7, 'approved', T);
  name.run('n2', 'blog', 'a2', 'ana', 7, 'waiting', T);
  name.run('n3', 'bad', 'a2', 'ana', 7, 'blocked', T);
  name.run('n4', 'bobs', 'b1', 'bob', 8, 'approved', T);
  db.raw.run(`INSERT INTO user_keys (user_login, user_id, provider, key_enc, updated_at) VALUES ('ana', 7, 'sevalla', 'v1.sealed.key', '${T}'), ('bob', 8, 'sevalla', 'v1.b.key', '${T}')`);
  return db;
}
const all = (db, sql) => db.raw.query(sql).all();
const envOf = (DB) => ({ DB, SESSION_SECRET: 'test-session-secret-0123456789abcdef', LOGIN_PUBLIC_KEY: 'AAAA', [`FS1_PUB_ACCOUNT_${KID}`]: pair.pub });
const token = (action, over = {}) => signServiceJwt({ iss: 'account', kid: KID, aud: AUD, login: 'ana', githubId: 7, action, why: 'person', ...over }, pair.priv, Date.now() / 1000);
const pods = (status = 200) => { const stopped = []; return { stopped, stopPod: async (id) => { stopped.push(id); return { status: typeof status === 'function' ? status(id) : status }; }, fetchImpl: async () => new Response('', { status: 500 }) }; };
const send = (db, method, jwt, opts = pods(), path = '/person-data') => handle(new Request(AUD + path, { method, headers: { authorization: `Bearer ${jwt}` } }), envOf(db), opts);
const quiet = async (run) => { const spies = ['log', 'warn', 'error'].map((k) => spyOn(console, k).mockImplementation(() => {})); try { return await run(); } finally { for (const s of spies) s.mockRestore(); } };

describe('download', () => {
  test('has everything of this person by GitHub id, no secret value and nothing of others', async () => {
    const res = await send(seeded(), 'GET', await token('person_read'));
    expect(res.status).toBe(200);
    const text = await res.text();
    const { data, service } = JSON.parse(text);
    expect(service).toBe('ship');
    expect(data.projects.map((p) => p.repo)).toEqual(['shop', 'blog']);
    expect(data.projects[0].deployments[0]).toMatchObject({ status: 'live', stored_files: 1 });
    expect(data.projects[0].app_secret_names).toEqual([{ name: 'API_KEY', updated_at: T }]);
    expect(data.short_names.map((n) => n.name)).toEqual(['shop', 'blog', 'bad']);
    expect(data.saved_keys).toEqual([{ provider: 'sevalla', updated_at: T }]);
    expect(text).not.toMatch(/sealed|printed-by-the-app|bob/);
    expect(data.not_in_this_file.length).toBe(3);
  });
  test('old rows without an id that GitHub cannot settle make it fail, not look complete', async () => {
    const db = seeded();
    db.raw.run(`INSERT INTO projects (id, owner, repo, user_login, created_at) VALUES ('a3', 'ana', 'old', 'ana', '${T}')`);
    expect((await quiet(async () => send(db, 'GET', await token('person_read')))).status).toBe(502);
    const known = { ...pods(), fetchImpl: async () => Response.json({ id: 7, created_at: '2020-01-01T00:00:00Z' }) };
    expect((await (await send(db, 'GET', await token('person_read'), known)).json()).data.projects.length).toBe(3);
  });
});

describe('delete', () => {
  test('stops the pods, deletes all rows of this person and says what stays', async () => {
    const db = seeded(), opts = pods();
    const res = await quiet(async () => send(db, 'DELETE', await token('person_delete'), opts));
    const body = await res.json();
    expect(body.status).toBe('completed');
    expect(opts.stopped.sort()).toEqual(['pod-1', 'pod-2']);
    expect(all(db, 'SELECT id FROM projects')).toEqual([{ id: 'b1' }]);
    expect(all(db, 'SELECT id FROM deployments')).toEqual([{ id: 'd3' }]);
    expect(all(db, 'SELECT deployment_id AS id FROM site_files')).toEqual([{ id: 'd3' }]);
    expect(all(db, 'SELECT project_id AS id FROM project_secrets')).toEqual([{ id: 'b1' }]);
    expect(all(db, 'SELECT user_login FROM user_keys')).toEqual([{ user_login: 'bob' }]);
    expect(all(db, 'SELECT name, state, user_login, user_id, project_id FROM short_names ORDER BY name')).toEqual([
      { name: 'bad', state: 'blocked', user_login: '', user_id: null, project_id: '' },
      { name: 'bobs', state: 'approved', user_login: 'bob', user_id: 8, project_id: 'b1' },
      { name: 'shop', state: 'old', user_login: '', user_id: null, project_id: '' },
    ]);
    expect(body.stays[0].what).toContain('shop.');
    expect(body.stays[0].until).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(body.stays.map((s) => s.what).join()).toContain('sevalla');
    // A second time there is nothing left to do.
    expect((await (await quiet(async () => send(db, 'DELETE', await token('person_delete'), opts))).json()).status).toBe('completed');
  });
  test('one pod that does not stop: nothing is deleted and it is not called done', async () => {
    const db = seeded();
    const res = await quiet(async () => send(db, 'DELETE', await token('person_delete'), pods((id) => (id === 'pod-2' ? 500 : 200))));
    expect(res.status).toBe(502);
    expect(all(db, 'SELECT id FROM projects').length).toBe(3);
    expect(all(db, 'SELECT * FROM site_files').length).toBe(2);
    expect(all(db, 'SELECT * FROM user_keys').length).toBe(2);
  });
  test('a running deploy, also one that starts while pods stop: in progress and nothing deleted', async () => {
    const db = seeded();
    const start = () => db.raw.run(`INSERT OR IGNORE INTO deployments (id, project_id, status, created_at) VALUES ('d9', 'a1', 'queued', '${T}')`);
    const during = pods((id) => { start(); return 200; });
    expect((await (await quiet(async () => send(db, 'DELETE', await token('person_delete'), during))).json()).status).toBe('in_progress');
    const before = pods();
    expect((await (await quiet(async () => send(db, 'DELETE', await token('person_delete'), before))).json()).status).toBe('in_progress');
    expect(before.stopped).toEqual([]);
    expect(all(db, 'SELECT id FROM projects').length).toBe(3);
  });
  test('a token works once, and the 21st person in an hour is refused', async () => {
    const db = seeded();
    const jwt = await token('person_delete', { githubId: 100 });
    const many = async () => (await handle(new Request(`${AUD}/person-data?check=limit`), envOf(db), pods())).json();
    expect(await many()).toEqual({ service: 'ship', many: false });
    expect((await quiet(() => send(db, 'DELETE', jwt))).status).toBe(200);
    expect((await quiet(() => send(db, 'DELETE', jwt))).status).toBe(401);
    for (let i = 1; i < 20; i++) expect((await quiet(async () => send(db, 'DELETE', await token('person_delete', { githubId: 100 + i })))).status).toBe(200);
    expect((await quiet(async () => send(db, 'DELETE', await token('person_delete')))).status).toBe(429);
    expect(await many()).toEqual({ service: 'ship', many: true }); // what GEL asks, to tell the owner
    expect(all(db, 'SELECT id FROM projects').length).toBe(3);
  });
});

test('the key of account is good for its check and these two calls, and for nothing else', async () => {
  const db = seeded();
  expect((await send(db, 'GET', await token('check', { why: 'cleanup' }), pods(), '/fs1/check')).status).toBe(204);
  expect((await quiet(async () => send(db, 'GET', await token('project_list'), pods(), '/api/projects'))).status).toBe(401);
  expect((await quiet(async () => send(db, 'GET', await token('person_read', { githubId: undefined })))).status).toBe(403);
  expect((await quiet(async () => send(db, 'DELETE', await token('person_read')))).status).toBe(401);
  expect((await quiet(async () => send(db, 'DELETE', await token('person_delete', { iss: 'platform' })))).status).toBe(401);
});
