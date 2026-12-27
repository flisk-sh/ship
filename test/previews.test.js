// Previews of pull requests (ADR 0050): who may send one, what is kept, the limits, and what a visitor gets.
import { renderSVG } from 'uqr';
import { afterEach, beforeAll, describe, expect, setSystemTime, spyOn, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { handle } from '../src/index.js';
import { KEEP_MS, LIMITS, PreviewList, PreviewSite } from '../src/preview-store.js';
import { fakeD1 } from './d1.js';

const REPO = 'odykyi/agentic-comparison';
const SITE = 'agentic-comparison-odykyi';
let keys, sign;
beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'k', alg: 'RS256' }] });
  sign = (claims = {}, aud = 'https://ship.flisk.si', key = pair.privateKey) => new SignJWT({
    repository: REPO, repository_id: '1', repository_visibility: 'public', event_name: 'workflow_run', ref: 'refs/heads/main',
    workflow_ref: `${REPO}/.github/workflows/preview-comment.yml@refs/heads/main`, ...claims,
  }).setProtectedHeader({ alg: 'RS256', kid: 'k' }).setIssuer('https://token.actions.githubusercontent.com').setAudience(aud).setNotBefore('0s').setExpirationTime('5m').sign(key);
});
afterEach(() => setSystemTime());

// Objects by name over a Map that counts the rows written, as the free plan does.
function objects(Class) {
  const all = new Map();
  const make = () => {
    const rows = new Map(), seen = { rows, written: 0, alarm: null };
    const storage = {
      get: async (k) => structuredClone(rows.get(k)),
      put: async (k, v) => {
        if (v instanceof Uint8Array && v.byteLength > 2 * 1024 * 1024) throw new Error('too big for a row');
        rows.set(k, structuredClone(v)); seen.written++;
      },
      delete: async (k) => { seen.written++; return rows.delete(k); },
      deleteAll: async () => { rows.clear(); },
      setAlarm: async (at) => { seen.alarm = at; },
      deleteAlarm: async () => { seen.alarm = null; },
    };
    return Object.assign(seen, { object: new Class({ storage }) });
  };
  return { all, idFromName: (n) => n, get: (n) => { if (!all.has(n)) all.set(n, make()); return { fetch: (url, init) => all.get(n).object.fetch(new Request(url, init)) }; } };
}
const newEnv = (more) => ({ DB: fakeD1(), PREVIEW_REPOS: `1:${REPO}`, PREVIEW_SITE: objects(PreviewSite), PREVIEW_LIST: objects(PreviewList), ...more });

// The same command as the job on GitHub.
function tar(files, format = 'posix') {
  const root = mkdtempSync(join(tmpdir(), 'preview-'));
  for (const [name, data] of Object.entries(files)) { mkdirSync(dirname(join(root, 'site', name)), { recursive: true }); writeFileSync(join(root, 'site', name), data); }
  execFileSync('tar', [`--format=${format}`, '-czf', join(root, 'site.tar.gz'), '-C', join(root, 'site'), '.']);
  const out = readFileSync(join(root, 'site.tar.gz'));
  rmSync(root, { recursive: true });
  return out;
}
const PAGES = { 'index.html': '<h1>home</h1>', 'about/index.html': 'about', 'a.css': 'a{}', '404.html': 'lost' };
const send = async (env, { files = PAGES, body = tar(files), pull = 5, jwt, method = 'POST' } = {}) => handle(new Request(`https://ship.flisk.si/api/previews?pull=${pull}`, {
  method, headers: { authorization: `Bearer ${jwt ?? await sign()}` }, body: method === 'POST' ? body : undefined,
}), env, { githubKeys: keys });
const open = (env, path = '/', host = `pr-5--${SITE}.flisk.sh`, init) => handle(new Request(`https://${host}${path}`, init), env);

describe('who may send a preview', () => {
  test('the publishing workflow of a listed repository gets a link that opens the pages', async () => {
    const env = newEnv(), res = await send(env);
    expect([res.status, await res.json()]).toEqual([201, { url: `https://pr-5--${SITE}.flisk.sh`, files: 4 }]);
    const page = await open(env);
    expect([page.status, await page.text(), page.headers.get('x-robots-tag')]).toEqual([200, '<h1>home</h1>', 'noindex']);
  });
  test.each([
    ['a job that a pull request started', { event_name: 'pull_request' }],
    ['a job that a pull request started with write rights', { event_name: 'pull_request_target' }],
    ['another workflow', { workflow_ref: `${REPO}/.github/workflows/other.yml@refs/heads/main` }],
    ['a workflow file of another repository', { workflow_ref: 'mallory/x/.github/workflows/preview-comment.yml@refs/heads/main' }],
    ['a repository that is not listed', { repository_id: '2' }],
    ['a private repository', { repository_visibility: 'private' }],
  ])('%s is refused', async (_, claims) => {
    const env = newEnv();
    expect((await send(env, { jwt: await sign(claims) })).status).toBe(401);
    expect(env.PREVIEW_SITE.all.size + env.PREVIEW_LIST.all.size).toBe(0);
  });
  test('a token for another site, from another key, too old, or none is refused', async () => {
    const env = newEnv(), other = await generateKeyPair('RS256'), good = await sign();
    for (const jwt of [await sign({}, 'https://gel.flisk.si/ledger'), await sign({}, undefined, other.privateKey), 'x']) expect((await send(env, { jwt })).status).toBe(401);
    setSystemTime(Date.now() + 10 * 60 * 1000);
    expect((await send(env, { jwt: good })).status).toBe(401);
    expect((await handle(new Request('https://ship.flisk.si/api/previews?pull=5', { method: 'POST', body: 'x' }), env, { githubKeys: keys })).status).toBe(401);
  });
  test('an empty list stops sending and serving', async () => {
    const env = newEnv();
    await send(env);
    env.PREVIEW_REPOS = '';
    expect((await send(env)).status).toBe(401);
    expect((await open(env)).status).toBe(404);
  });
  test.each(['', '0', '5--x', 'abc', '1/2'])('"%s" is not a pull request', async (pull) => { expect((await send(newEnv(), { pull: encodeURIComponent(pull) })).status).toBe(400); });
});

describe('what a visitor gets', () => {
  test('folders, pages without .html, types, and the site\'s own 404 page', async () => {
    const env = newEnv();
    await send(env, { files: { ...PAGES, 'team.html': 'team' } });
    for (const [path, status, body, type] of [['/about/', 200, 'about', 'text/html'], ['/about', 200, 'about', 'text/html'], ['/team', 200, 'team', 'text/html'], ['/a.css', 200, 'a{}', 'text/css'], ['/no', 404, 'lost', 'text/html'], ['/constructor', 404, 'lost', 'text/html']]) {
      const res = await open(env, path);
      expect([path, res.status, await res.text(), res.headers.get('content-type').split(';')[0]]).toEqual([path, status, body, type]);
    }
    expect((await open(env, '/', undefined, { method: 'POST', body: 'x' })).status).toBe(405);
  });
  test('a name nobody sent, or of a repository that is not listed, costs no object', async () => {
    const env = newEnv();
    for (const host of ['pr-5--other.flisk.sh', `pr-0--${SITE}.flisk.sh`, `x--${SITE}.flisk.sh`]) expect((await open(env, '/', host)).status).toBe(404);
    expect(env.PREVIEW_SITE.all.size).toBe(0);
  });
  test('a file larger than a row comes back whole', async () => {
    const env = newEnv(), big = new Uint8Array(4_500_000).map((_, i) => (i * 31) % 251);
    await send(env, { files: { ...PAGES, 'big.bin': big, 'z.txt': 'after' } });
    expect(Buffer.compare(Buffer.from(await (await open(env, '/big.bin')).arrayBuffer()), Buffer.from(big))).toBe(0);
    expect(await (await open(env, '/z.txt')).text()).toBe('after');
  });
});

test.each(['posix', 'gnu', 'ustar'])('a long path keeps its name in a %s tar', async (format) => {
  const env = newEnv(), dir = `${'long-folder-name/'.repeat(7)}`;
  await send(env, { body: tar({ ...PAGES, [`${dir}a.txt`]: 'a', [`${dir}b.txt`]: 'b' }, format) });
  expect([await (await open(env, `/${dir}a.txt`)).text(), await (await open(env, `/${dir}b.txt`)).text()]).toEqual(['a', 'b']);
});

describe('staying inside the free plan', () => {
  test('a site of 158 files takes 2 rows, and a smaller one after a push leaves nothing behind', async () => {
    const env = newEnv(), many = Object.fromEntries(Array.from({ length: 157 }, (_, i) => [`p${i}.html`, 'x'.repeat(8000)]));
    await send(env, { files: { ...many, 'index.html': 'one' } });
    const seen = env.PREVIEW_SITE.all.get(`pr-5--${SITE}`);
    expect(seen.written).toBe(2);
    await send(env, { files: { 'index.html': 'one', 'big.bin': new Uint8Array(4_000_000) } });
    await send(env, { files: { 'index.html': 'two' } });
    expect([...seen.rows.keys()].sort()).toEqual(['index', 'pack0']);
    expect(await (await open(env)).text()).toBe('two');
    expect((await open(env, '/p1')).status).toBe(404);
  });
  test('too many files, too much, no front page or no tar.gz is refused, and the preview before it stays', async () => {
    const env = newEnv();
    await send(env);
    const many = Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`${i}`, '']));
    expect((await send(env, { files: { ...PAGES, ...many } })).status).toBe(413);
    expect((await send(env, { files: { ...PAGES, big: new Uint8Array(26_000_000) } })).status).toBe(413);
    expect((await send(env, { files: { 'a.html': '' } })).status).toBe(400);
    expect((await send(env, { body: 'not a tar' })).status).toBe(400);
    expect(await (await open(env)).text()).toBe('<h1>home</h1>');
    const { list } = Object.fromEntries(env.PREVIEW_LIST.all.get('list').rows);
    expect(list.open[`pr-5--${SITE}`].bytes).toBeLessThan(100);
  });
  test('the limit of open previews, which closing one makes room in', async () => {
    const env = newEnv();
    for (let pull = 1; pull <= LIMITS.openPerRepo; pull++) expect((await send(env, { pull })).status).toBe(201);
    const no = await send(env, { pull: 99 });
    expect([no.status, (await no.json()).error]).toEqual([429, '10 previews of this repository are open']);
    expect((await send(env, { pull: 3 })).status).toBe(201);
    expect((await send(env, { pull: 3, method: 'DELETE' })).status).toBe(200);
    expect((await open(env, '/', `pr-3--${SITE}.flisk.sh`)).status).toBe(404);
    expect((await send(env, { pull: 99 })).status).toBe(201);
  });
  test('the limit for a day, and a new day', async () => {
    const env = newEnv(), body = tar(PAGES);
    for (let i = 0; i < LIMITS.uploadsADay; i++) await send(env, { body });
    expect((await send(env, { body })).status).toBe(429);
    setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
    expect((await send(env, { body })).status).toBe(201);
  });
  test('storage that is stopped for the day is a 503 that says so, for sending, closing and visiting', async () => {
    const stopped = { idFromName: (n) => n, get: () => ({ fetch: async () => { throw new Error('Exceeded allowed rows read or written in Durable Objects free tier.'); } }) };
    const env = newEnv({ PREVIEW_SITE: stopped, PREVIEW_LIST: stopped });
    const log = spyOn(console, 'error').mockImplementation(() => {});
    for (const method of ['POST', 'DELETE']) {
      const res = await send(env, { method });
      expect([res.status, await res.json()]).toEqual([503, { error: 'previews cannot be stored right now, try again later' }]);
    }
    log.mockRestore();
    expect((await open(env)).status).toBe(503);
  });
  test('a preview ends a week after its last push', async () => {
    const env = newEnv(), start = Date.now();
    await send(env);
    const seen = env.PREVIEW_SITE.all.get(`pr-5--${SITE}`);
    expect(seen.alarm).toBeGreaterThanOrEqual(start + KEEP_MS);
    await seen.object.alarm();
    expect((await open(env)).status).toBe(404);
    setSystemTime(start + KEEP_MS + 60_000);
    await send(env, { pull: 6 });
    expect(Object.keys(env.PREVIEW_LIST.all.get('list').rows.get('list').open)).toEqual([`pr-6--${SITE}`]);
  });
});

test('a preview has a QR code of its own address, drawn without its storage', async () => {
  const env = newEnv();
  const res = await open(env, '/.ship/qr.svg');
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toBe('image/svg+xml');
  expect(await res.text()).toBe(renderSVG(`https://pr-5--${SITE}.flisk.sh`, { border: 4 }));
  expect(env.PREVIEW_SITE.all.size).toBe(0);
  expect((await open(env, '/.ship/qr.svg', 'pr-5--not-listed.flisk.sh')).status).toBe(404);
});
