// Plain HTML pages go online without a machine or a provider (ADR 0047).
import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { siteKindCommand } from '../src/app-kinds.js';
import { deployStep } from '../src/deploy-steps.js';
import { handle } from '../src/index.js';
import { readPlainSite } from '../src/plain-site.js';
import { TARGETS } from '../src/targets.js';
import { chromePath, openChrome } from './chrome.js';
import { fakeD1 } from './d1.js';
import { keyEnv } from './fleet-key.js';
import { hiddenRepo, publicRepo, tarRepo } from './github-fake.js';
import { fits, newShip, says } from './local-ship.js';
import { sessionCookie } from './session.js';

const json = JSON.stringify;
const github = (files) => async (url) => (url.startsWith('https://codeload.github.com/octo/shop/tar.gz/cccc') ? tarRepo(files) : publicRepo());
const read = (files, limit) => readPlainSite({ owner: 'octo', repo: 'shop' }, github(files), limit);
const PAGE = '<h1>hi</h1>';

describe('what is only pages', () => {
  // What a pod would say about the same files.
  const onPod = (files) => {
    const root = mkdtempSync(join(tmpdir(), 'ship-'));
    for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(root, name)), { recursive: true }); writeFileSync(join(root, name), text); }
    const out = execFileSync('sh', ['-c', siteKindCommand().replace('cd "$HOME/app"', `cd "${root}"`)]).toString().trim();
    rmSync(root, { recursive: true });
    return out;
  };
  const vite = { 'package.json': json({ scripts: { build: 'vite build' } }), 'index.html': '' };
  test.each([
    ['a page', { 'index.html': PAGE }, ''],
    ['public', { 'README.md': '', 'public/index.html': PAGE }, 'public'],
    ['docs', { 'docs/index.html': PAGE, 'package.json': json({ devDependencies: { prettier: '3' } }) }, 'docs'],
    ['a page at the top before one in docs', { 'docs/index.html': 'docs', 'index.html': PAGE }, ''],
    ['sources at the top, a page in docs', { 'docs/index.html': PAGE, 'index.html': '<script src="/a.tsx"></script>' }, 'docs'],
  ])('%s goes online here, from the folder a pod would take', async (_, files, dir) => {
    expect((await read(files)).dir).toBe(dir);
    expect(onPod(files)).toBe(`html ${dir || '.'}`);
  });
  test.each([
    ['no page', { 'README.md': '' }],
    ['Vite', vite],
    ['an app with a start script', { 'index.html': '', 'package.json': json({ scripts: { start: 'x' } }) }],
    ['packages', { 'index.html': '', 'package.json': json({ dependencies: { express: '5' } }) }],
    ['a broken package.json', { 'index.html': '', 'package.json': '{' }],
    ['a server in a folder', { 'index.html': '', 'backend/package.json': '{}' }],
    ['Python', { 'index.html': '', 'requirements.txt': '' }],
    ['Go', { 'index.html': '', 'backend/go.mod': '' }],
    ['Docker', { 'index.html': '', Dockerfile: '' }],
    ['Jekyll', { 'index.html': '', '_config.yml': '' }],
    ['React sources', { 'index.html': '<script type="module" src="/src/main.tsx"></script>' }],
  ])('%s is left to a pod', async (_, files) => { expect(await read(files)).toBeNull(); });
  test('files that an archive leaves out or changes are left to a pod', async () => {
    expect(await read({ 'index.html': PAGE, '.gitattributes': 'img export-ignore\n' })).toBeNull();
    expect(await read({ 'index.html': PAGE, '.gitattributes': '*.png binary\n' })).not.toBeNull();
  });
});

test('hidden files at the top, links and node_modules stay behind; long and foreign names are kept', async () => {
  const long = `${'deep/'.repeat(30)}é.css`;
  const { files, sha } = await read({ 'index.html': PAGE, '.env': 'KEY=1', '.github/x.yml': '', '.well-known/x': 'x', 'node_modules/a/package.json': '{}', outside: { to: '/etc/passwd' }, [long]: 'a{}', 'é.txt': 'é' });
  expect(files.map((f) => f.path).sort()).toEqual(['.well-known/x', long, 'index.html', 'é.txt'].sort());
  expect(new TextDecoder().decode(files.find((f) => f.path === long).data)).toBe('a{}');
  expect(sha).toBe('c'.repeat(40));
});

test('too much to read, a broken archive, no answer and a private repository are left to a pod', async () => {
  expect(await read({ 'index.html': PAGE, 'big.bin': 'x'.repeat(5000) }, 4000)).toBeNull();
  const answers = (archive) => readPlainSite({ owner: 'octo', repo: 'shop' }, async (url) => (url.includes('codeload') ? archive() : publicRepo()));
  const whole = Buffer.from(await tarRepo({ 'index.html': PAGE, 'z.html': PAGE }).arrayBuffer());
  expect(await answers(() => new Response(whole.subarray(0, whole.length - 60)))).toBeNull();
  expect(await answers(() => new Response(Bun.gzipSync(Buffer.alloc(2048, 'x'))))).toBeNull();
  expect(await answers(() => new Response('', { status: 404 }))).toBeNull();
  expect(await answers(() => { throw new Error('down'); })).toBeNull();
  const asked = [];
  expect(await readPlainSite({ owner: 'octo', repo: 'shop' }, async (url) => { asked.push(url); return hiddenRepo(); })).toBeNull();
  expect(asked).toHaveLength(1);
});

test('a deploy stores the pages, starts nothing, and replaces the ones before', async () => {
  const env = { DB: fakeD1(), SESSION_SECRET: 'x'.repeat(40), ...keyEnv };
  env.DB.raw.run("INSERT INTO projects (id, owner, repo, user_login, slug, created_at) VALUES ('p1', 'octo', 'shop', 'octo', 'shop-octo', 'now')");
  const put = async (id, files) => {
    env.DB.raw.run("INSERT INTO deployments (id, project_id, status, log, created_at) VALUES (?, 'p1', 'queued', '', ?)", [id, id]);
    const calls = [], real = globalThis.fetch;
    globalThis.fetch = async (req) => { const r = new Request(req); calls.push(`${r.method} ${new URL(r.url).pathname}`); return Response.json({ connections: {} }); };
    try { await TARGETS.fleet.run(env, { project: { id: 'p1', owner: 'octo', repo: 'shop', slug: 'shop-octo' }, deploymentId: id, login: 'octo', secrets: {} }, { githubFetch: github(files) }); } finally { globalThis.fetch = real; }
    expect(calls).toEqual(['GET /v1/connections']);
    return env.DB.raw.query('SELECT status, url, static, sha, pod_id, log FROM deployments WHERE id = ?').get(id);
  };
  const row = await put('d1', { 'index.html': `${PAGE}<a href="/gone.html">x</a>`, 'big.bin': 'x'.repeat(1_900_001), ...Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`p/${i}.html`, String(i)])) });
  expect(row).toMatchObject({ status: 'live', url: 'https://shop-octo.app.flisk.si', static: 1, sha: 'c'.repeat(40), pod_id: null });
  expect(row.log).toContain('/gone.html');
  expect(row.log).toContain('skipped (too large): big.bin');
  expect(row.log).toContain('uploaded 121 files, skipped 1');
  expect(deployStep(row.log)).toBe(3);
  const open = async (path) => (await handle(new Request(`https://shop-octo.app.flisk.si${path}`), env)).text();
  expect(await open('/p/119')).toBe('119');
  await put('d2', { 'index.html': 'second' });
  expect(await open('/')).toBe('second');
  expect(await open('/p/119')).toBe('Not found');
});

test('only pages are let through without a provider, for a person and for an agent that asks first', async () => {
  const env = { DB: fakeD1(), SESSION_SECRET: 'x'.repeat(40), ...keyEnv };
  env.DB.raw.run("INSERT INTO projects (id, owner, repo, user_login, slug, created_at) VALUES ('00000000000000a1', 'octo', 'shop', 'octo', 'shop-octo', 'now')");
  const headers = { cookie: (await sessionCookie(env, { login: 'octo', id: 7 })).split(';')[0], 'x-flisk-account': '7' };
  const opts = (files) => ({ fetchImpl: async () => Response.json({ connections: {}, pods: [] }), githubFetch: github(files), startJob: async () => {} });
  const first = async (files) => (await (await handle(new Request('https://ship.test/api/projects?deploy=octo/shop', { headers }), env, opts(files))).json()).deploy;
  const press = async (files) => (await handle(new Request('https://ship.test/api/projects/00000000000000a1/deploy', { method: 'POST', headers }), env, opts(files))).status;
  const app = { 'package.json': json({ scripts: { start: 'x' } }) };
  expect((await first(app)).needs).toBe('provider');
  expect(await press(app)).toBe(409);
  expect(await first({ 'index.html': PAGE })).toBeNull();
  expect(await press({ 'index.html': PAGE })).toBe(202);
});

const browserTest = chromePath || process.env.CI ? test : test.skip;
browserTest('a new person puts a page online without connecting anything, on a phone', async () => {
  const ship = newShip();
  let chrome;
  try {
    chrome = await openChrome({ width: 375, height: 812, mobile: true });
    await chrome.goto(`${ship.origin}/?repo=octo/pages`);
    await chrome.until(says('Sign in with GitHub'), 'the sign-in button');
    await chrome.press('Sign in with GitHub');
    await chrome.until(says('Press Deploy to put octo/pages online.'), 'the way back from sign-in');
    await chrome.press('Deploy');
    await chrome.until(says('octo/pages is live'), 'the live screen', 20000);
    expect(await chrome.read(fits)).toBe(true);
    expect(ship.pods).toEqual([]);
    expect(ship.connections).toEqual({});
    expect(chrome.errors).toEqual([]);
  } finally {
    await chrome?.close();
    ship.stop();
  }
}, 60000);
