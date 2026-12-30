// The folder of the repository that the app is in, chosen by its person (ADR 0048).
import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { folderOf, foundFolders, foundLine } from '../src/app-folder.js';
import { detectKind } from '../src/app-kinds.js';
import { handle } from '../src/index.js';
import { readPlainSite } from '../src/plain-site.js';
import { fakeD1 } from './d1.js';
import { keyEnv } from './fleet-key.js';
import { publicRepo, tarRepo } from './github-fake.js';
import { sessionCookie } from './session.js';
import { chromePath, openChrome } from './chrome.js';
import { fits, newShip, says } from './local-ship.js';

const json = JSON.stringify;
const START = json({ scripts: { start: 'node s.js' } });

test('a folder is a plain path in the repo, and nothing a shell could read as more', () => {
  for (const [typed, folder] of [['apps/web', 'apps/web'], [' ./apps/web/ ', 'apps/web'], ['/site', 'site'], ['.', ''], ['', ''], [null, ''], [undefined, ''], ['a.b-c_d', 'a.b-c_d']]) expect([typed, folderOf(typed)]).toEqual([typed, folder]);
  for (const typed of ['..', '../x', 'a/../b', 'a//b', '-rf', 'a b', 'a"b', '$(id)', '`id`', 'a;b', 'a\nb', '.hidden', 'x'.repeat(201), `x${'/'.repeat(1e6)}x`, 3, {}]) expect([typed, folderOf(typed)]).toEqual([typed, null]);
});

test('the folders a deploy found are read back from its log', () => {
  expect(foundFolders(`clone o/r\n${foundLine(['frontend', 'apps/api'])}\nerror: x`)).toEqual(['frontend', 'apps/api']);
  expect(foundFolders('error: x')).toEqual([]);
  expect(foundFolders('apps found in: $(id), web')).toEqual(['web']);
});

// The pod's own commands, on a folder here. What a kind would run is only written down.
async function choose(files, folder) {
  const home = mkdtempSync(join(tmpdir(), 'ship-'));
  for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(home, 'app', name)), { recursive: true }); writeFileSync(join(home, 'app', name), text); }
  const ran = [], lines = [];
  const pod = {
    read: async (cmd) => (ran.push(cmd), execFileSync)('sh', ['-c', cmd], { env: { ...process.env, HOME: home } }).toString().trim(),
    job: async (name, script) => { ran.push(script); }, step: async (cmd) => { ran.push(cmd); }, stop: async () => '',
  };
  const kind = await detectKind(pod, folder);
  const error = await kind.run({ pod, log: async (l) => { lines.push(l); }, project: { slug: 'a-b' }, polls: { build: 1 } }).then(() => null, (e) => e.message);
  rmSync(home, { recursive: true });
  return { kind: kind.name, error, ran: ran.join('\n'), lines };
}

test('one of several apps is started from its folder, and the others do not matter', async () => {
  const both = { 'frontend/package.json': json({ scripts: { build: 'vite build' } }), 'frontend/index.html': '', 'server/package.json': START, 'backend/requirements.txt': 'flask', 'backend/app.py': 'from flask import Flask\napp = Flask(__name__)\n' };
  const none = await choose(both);
  expect(none).toMatchObject({ kind: 'several', lines: ['apps found in: frontend, server, backend'] });
  expect(none.error).toContain('Choose one under App folder');
  const node = await choose(both, 'server');
  expect(node).toMatchObject({ kind: 'node', error: null });
  expect(node.ran).toContain('cd "$HOME/app/server"');
  const python = await choose(both, 'backend');
  expect(python).toMatchObject({ kind: 'python', error: null });
  expect(python.ran).toContain('cd "$HOME/app/backend"');
});

test('a folder nobody would guess, and an app below the chosen folder', async () => {
  const files = { 'code/shop/package.json': START, 'examples/web/package.json': START, 'examples/README.md': '' };
  expect((await choose(files)).kind).toBe('none');
  expect((await choose(files, 'code/shop')).ran).toContain('cd "$HOME/app/code/shop"');
  expect((await choose(files, 'examples')).ran).toContain('cd "$HOME/app/examples/web"');
  // A folder wins over an app at the top.
  expect((await choose({ ...files, 'package.json': START }, 'code/shop')).ran).toContain('cd "$HOME/app/code/shop"');
});

test('Dockerfile, Jekyll, pages and a Flisk project with two parts work in a folder', async () => {
  const docker = await choose({ 'svc/Dockerfile': 'FROM x' }, 'svc');
  expect(docker.kind).toBe('dockerfile');
  expect(docker.lines).toContain('the app is in svc');
  const jekyll = await choose({ 'site/_config.yml': '' }, 'site');
  expect(jekyll.ran).toContain('cd "$HOME/app/site"');
  expect(jekyll.ran).toContain('$HOME/app/site/_site');
  expect((await choose({ 'x/docs/index.html': '' }, 'x')).ran).toContain('cd "$HOME/app/x/docs"');
  const part = (appName, appType, more) => json({ appName, appType, command: 'x', ...more });
  const parts = await choose({ 'p/package.json': '{}', 'p/web/package.json': json({ scripts: { build: 'x' } }), 'p/web/index.html': '', 'p/web/service.json': part('w', 'frontend', { dependsOn: ['a'] }), 'p/api/package.json': START, 'p/api/service.json': part('a', 'backend') }, 'p');
  expect(parts.kind).toBe('webapi');
  expect(parts.lines[0]).toBe('web and api: install and build p/api and p/web');
  // It starts a real shell for every look at a folder: on a busy runner that passes the usual 5 seconds.
}, 30_000);

test('a folder that is not there, has nothing in it or cannot be a name says so', async () => {
  expect((await choose({ 'README.md': '' }, 'web')).error).toContain('the repo has no folder web');
  expect((await choose({ 'web/README.md': '' }, 'web')).error).toContain('nothing to run in web');
  const bad = await choose({ 'README.md': '' }, '$(id)');
  expect(bad.error).toContain('cannot use');
  expect(bad.ran).toBe('');
});

test('pages in the chosen folder need no machine, whatever is beside it', async () => {
  const github = (files) => async (url) => (url.includes('codeload') ? tarRepo(files) : publicRepo());
  const files = { 'package.json': START, 'landing/index.html': '<h1>hi</h1>', 'landing/a.css': '', 'landing2/x': '' };
  expect(await readPlainSite({ owner: 'o', repo: 'r' }, github(files))).toBeNull();
  const site = await readPlainSite({ owner: 'o', repo: 'r', folder: 'landing' }, github(files));
  expect(site.dir).toBe('landing');
  expect(site.files.map((f) => f.path)).toEqual(['a.css', 'index.html']);
});

const ID = 'a'.repeat(16);
test('only its owner sets the folder, and the next deploy gets it', async () => {
  const env = { DB: fakeD1(), SESSION_SECRET: 'x'.repeat(40) };
  env.DB.raw.run(`INSERT INTO projects (id, owner, repo, user_login, slug, created_at) VALUES ('${ID}', 'o', 'r', 'octo', 'r-o', 'now')`);
  const put = async (folder, login = 'octo', id = 7) => {
    const headers = { cookie: (await sessionCookie(env, { login, id })).split(';')[0], 'x-flisk-account': String(id) };
    return handle(new Request(`https://ship.test/api/projects/${ID}/folder`, { method: 'PUT', headers, body: json({ folder }) }), env, {});
  };
  const saved = () => env.DB.raw.query('SELECT folder FROM projects').get().folder;
  expect((await put('web', 'eve', 8)).status).toBe(404);
  expect((await put('../x')).status).toBe(400);
  expect(saved()).toBeNull();
  expect(await (await put('./apps/web/')).json()).toEqual({ folder: 'apps/web' });
  expect(saved()).toBe('apps/web');
  expect((await put('')).status).toBe(200);
  expect(saved()).toBeNull();
  expect((await handle(new Request(`https://ship.test/api/projects/${ID}/folder`, { method: 'PUT', body: '{}' }), env, {})).status).toBe(401);
});

test('a deploy can name the folder, and it stays for the next one (ADR 0049)', async () => {
  const jobs = [];
  const env = { ...keyEnv, DB: fakeD1(), SESSION_SECRET: 'x'.repeat(40), DEPLOY_JOB: { idFromName: (n) => n, get: () => ({ fetch: async (url, init) => { if (url === 'https://job/start') jobs.push(JSON.parse(init.body)); return Response.json({ plain: true }); } }) } };
  const headers = { cookie: (await sessionCookie(env, { login: 'octo', id: 7 })).split(';')[0], 'x-flisk-account': '7' };
  const github = async (url) => (url.includes('codeload') ? tarRepo({ 'landing/index.html': '' }) : publicRepo());
  const opts = { githubFetch: github, fetchImpl: async () => Response.json({ pods: [], connections: { upstash: { hint: 'x' } } }) };
  const call = async (method, path, body) => { const res = await handle(new Request(`https://ship.test${path}`, { method, headers, body: body && json(body) }), env, opts); return { status: res.status, body: await res.json() }; };
  env.DB.raw.run(`INSERT INTO projects (id, owner, repo, user_login, user_id, slug, created_at) VALUES ('${ID}', 'o', 'r', 'octo', 7, 'r-o', 'now')`);
  const saved = () => env.DB.raw.query('SELECT folder FROM projects').get().folder;
  const deploy = (body) => call('POST', `/api/projects/${ID}/deploy`, body);

  expect(await deploy({ folder: '../x' })).toMatchObject({ status: 400, body: { needs: 'folder' } });
  expect(saved()).toBeNull();
  const first = await deploy({ folder: './landing/' });
  expect(first.status).toBe(202);
  expect(saved()).toBe('landing');
  // Refused, because the first still runs: the folder stays as it was.
  expect((await deploy({ folder: 'other' })).status).toBe(409);
  expect(saved()).toBe('landing');
  env.DB.raw.run("UPDATE deployments SET status = 'failed'");
  expect((await deploy()).status).toBe(202);
  expect(jobs.map((j) => j.project.folder)).toEqual(['landing', 'landing']);
  expect((await call('GET', '/api/projects?deploy=o/r&folder=..')).body.deploy).toMatchObject({ needs: 'folder' });
  expect((await call('GET', '/api/projects?deploy=o/r&folder=landing')).body.deploy).toBeNull();
  env.DB.raw.run("UPDATE projects SET target = 'sevalla'");
  expect(await deploy({ folder: 'web' })).toMatchObject({ status: 400, body: { needs: 'folder' } });
});

const browserTest = chromePath || process.env.CI ? test : test.skip;
browserTest('a repo with two apps asks which one, and puts that one online, on a phone', async () => {
  const ship = newShip({ kind: (cmd) => (cmd.includes('$HOME/app/server') ? 'node .' : 'several frontend,server') });
  ship.connections.upstash = { hint: 'test' };
  let chrome;
  try {
    chrome = await openChrome({ width: 375, height: 812, mobile: true });
    const { until, press, read } = chrome;
    await chrome.goto(`${ship.origin}/?repo=octo/shop`);
    await until(says('Sign in with GitHub'), 'the sign-in button');
    await press('Sign in with GitHub');
    await until(says('Press Deploy to put octo/shop online.'), 'the way back from sign-in');
    await press('Deploy');
    await until(says('Which app do you want online?'), 'the question', 30000);
    expect(await read(fits)).toBe(true);
    await press('Deploy server');
    await until(says('octo/shop is live'), 'the live screen', 30000);
    await until(says('App folder: server'), 'the folder');
    expect(ship.db.query('SELECT folder FROM projects').get().folder).toBe('server');
    expect(chrome.errors).toEqual([]);
  } finally {
    await chrome?.close();
    ship.stop();
  }
}, 60000);
