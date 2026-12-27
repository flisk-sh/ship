import { afterAll, describe, expect, test } from 'bun:test';
import { lookAt, lookPath, readPage } from '../src/look.js';
import { fakeD1 } from './d1.js';

const PROJECT = { id: 'a'.repeat(16), slug: 'shop-octo', target: 'fleet' };
const world = async (...deploys) => {
  const DB = fakeD1();
  await DB.prepare("INSERT INTO projects (id, owner, repo, user_login, user_id, slug, created_at, target) VALUES (?, 'octo', 'shop', 'octo', 7, ?, '2026-12-01', ?)").bind(PROJECT.id, PROJECT.slug, PROJECT.target).run();
  for (const [n, d] of deploys.entries()) {
    await DB.prepare('INSERT INTO deployments (id, project_id, status, log, created_at, url, static, slept, pushed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(`d${n}`, PROJECT.id, d.status, '', `2026-12-0${n + 1}`, d.url ?? null, d.static ?? 0, d.slept ?? 0, d.pushed ?? 0).run();
  }
  return { DB };
};
const file = (env, path, type, data) => env.DB.prepare("INSERT INTO site_files (deployment_id, path, type, size, data) VALUES ('d0', ?, ?, ?, ?)").bind(path, type, data.length, new TextEncoder().encode(data)).run();
const never = () => { throw new Error('nothing may be asked'); };

// An app on a machine, on this computer.
const asked = [];
const app = Bun.serve({
  port: 0,
  fetch(req) {
    const { pathname } = new URL(req.url);
    asked.push([req.method, pathname, req.headers.get('cookie')]);
    if (pathname === '/old') return new Response(null, { status: 302, headers: { location: 'https://elsewhere.test/x' } });
    if (pathname === '/big') return new Response('<p>start</p>' + 'x'.repeat(400_000) + '<script>1</script>', { headers: { 'content-type': 'text/html' } });
    if (pathname === '/file') return new Response(new Uint8Array(300_000), { headers: { 'content-type': 'application/pdf' } });
    if (pathname === '/slow') return new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode('<h1>Half</h1>')) }), { headers: { 'content-type': 'text/html' } });
    if (pathname === '/silent') return new Promise(() => {});
    if (pathname === '/broken') return new Response('<title>Error</title>Oops', { status: 500, headers: { 'content-type': 'text/html' } });
    return new Response('<title>Shop</title><h1>Welcome</h1>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
  },
});
afterAll(() => app.stop(true));
const running = () => world({ status: 'live', url: `http://localhost:${app.port}` });

describe('what a visitor gets', () => {
  test('from a machine: one GET without cookies', async () => {
    asked.length = 0;
    expect(await lookAt(await running(), PROJECT, '/')).toEqual({ state: 'live', status: 200, ms: expect.any(Number), type: 'text/html; charset=utf-8', title: 'Shop', text: 'Welcome', script: false });
    expect(asked).toEqual([['GET', '/', null]]);
  });
  test('an error of the app is told, with its text', async () => {
    expect(await lookAt(await running(), PROJECT, '/broken')).toMatchObject({ state: 'live', status: 500, title: 'Error', text: 'Oops' });
  });
  test('a redirect is named and not followed', async () => {
    asked.length = 0;
    const out = await lookAt(await running(), PROJECT, '/old');
    expect(out).toMatchObject({ status: 302, location: 'https://elsewhere.test/x' });
    expect(out.text).toBeUndefined();
    expect(asked).toHaveLength(1);
  });
  test('a large page is read in part; of another file only type and size are told', async () => {
    const env = await running();
    const big = await lookAt(env, PROJECT, '/big');
    expect(big.text).toStartWith('start xxx');
    expect(big.text).toHaveLength(1000);
    expect(big.script).toBe(false);
    const { ms, ...pdf } = await lookAt(env, PROJECT, '/file');
    expect(pdf).toEqual({ state: 'live', status: 200, type: 'application/pdf', size: 300_000 });
  });
  test('an app that hangs ends in time, with what came until then', async () => {
    const env = await running();
    expect(await lookAt(env, PROJECT, '/slow', { waitMs: 200 })).toMatchObject({ status: 200, text: 'Half' });
    expect(await lookAt(env, PROJECT, '/silent', { waitMs: 200 })).toMatchObject({ state: 'live', status: 502 });
  });
  test('stored pages: the start page, another one, and a missing one', async () => {
    const env = await world({ status: 'live', static: 1 });
    await file(env, 'index.html', 'text/html; charset=utf-8', '<title>Blog</title>Hello');
    await file(env, 'about.html', 'text/html; charset=utf-8', 'About us');
    await file(env, 'a.css', 'text/css; charset=utf-8', 'body{}');
    const look = (path) => lookAt(env, PROJECT, path, { fetchImpl: never });
    expect(await look('/')).toMatchObject({ status: 200, title: 'Blog', text: 'Hello' });
    expect(await look('/about')).toMatchObject({ status: 200, title: null, text: 'About us' });
    expect(await look('/a.css')).toMatchObject({ type: 'text/css; charset=utf-8', size: 6 });
    expect(await look('/none')).toMatchObject({ state: 'live', status: 404 });
  });
});

test('says when a visitor still gets the version before a newer deploy', async () => {
  const newest = async (...later) => (await lookAt(await world({ status: 'live', url: 'https://pod.test' }, ...later), PROJECT, '/', { fetchImpl: async () => new Response('x') })).newest;
  expect(await newest()).toBeUndefined();
  expect(await newest({ status: 'running' })).toEqual({ id: 'd1', state: 'running' });
  expect(await newest({ status: 'failed', pushed: 1 })).toEqual({ id: 'd1', state: 'failed' });
  expect(await newest({ status: 'live', url: 'https://pod2.test' })).toBeUndefined();
});

describe('an app that is not live', () => {
  test('is not opened and not woken', async () => {
    const state = async (...deploys) => lookAt(await world(...deploys), PROJECT, '/', { fetchImpl: never });
    expect(await state()).toEqual({ state: 'none' });
    expect(await state({ status: 'stopped', slept: 1 })).toEqual({ state: 'sleeping' });
    expect(await state({ status: 'stopped' })).toEqual({ state: 'stopped' });
    expect(await state({ status: 'failed' })).toEqual({ state: 'failed' });
    // A push that failed while the app slept changed nothing.
    expect(await state({ status: 'stopped', slept: 1 }, { status: 'failed', pushed: 1 })).toEqual({ state: 'sleeping' });
    const env = await world({ status: 'stopped', slept: 1 });
    await lookAt(env, PROJECT, '/', { fetchImpl: never });
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM deployments').first()).n).toBe(1);
  });
});

test('a path stays inside the app', async () => {
  expect(lookPath(null)).toBe('/');
  for (const good of ['/', '/about', '/a/b.html', '/%20', '//elsewhere.test/x']) expect(lookPath(good)).toBe(good);
  for (const bad of ['', 'about', 'https://elsewhere.test', '/a?b=1', '/a#b', '/a b', '/a\nb', '/\\elsewhere.test', `/${'a'.repeat(200)}`]) expect(lookPath(bad)).toBeNull();
  // Two slashes are a path here, never another host.
  const opened = [];
  await lookAt(await world({ status: 'live', url: 'https://pod.test' }), PROJECT, '//elsewhere.test/x', { fetchImpl: async (u) => { opened.push(new URL(u).host); return new Response('x'); } });
  expect(opened).toEqual(['pod.test']);
});

describe('the words of a page', () => {
  test('without tags, scripts, styles and comments', () => {
    expect(readPage(`<!DOCTYPE html><html><head><title>A &amp; B</title><style>p{}</style></head><body><!-- no --><p title="a > b">One</p><p>T<b>w</b>o &#39;&#x41;&bogus;</p><script src="/a.js"></script><noscript>Turn it on</noscript><svg><title>icon</title></svg></body>`))
      .toEqual({ title: 'A & B', text: "One Two 'A&bogus;", script: true });
  });
  test('data in a script tag is not a script, and a page may be cut anywhere', () => {
    expect(readPage('<script type="application/ld+json">{}</script>1 < 2')).toEqual({ title: null, text: '1 < 2', script: false });
    for (const cut of ['a<script>x', 'a<!-- x', 'a<p class="x', 'a<', 'a<title>x']) expect(readPage(cut).text).toStartWith('a');
  });
  test('text after a closed svg, and scripts with "json" in their name', () => {
    expect(readPage('<svg class="logo"/><h1>Welcome</h1><svg><path/></svg> Shop').text).toBe('Welcome Shop');
    for (const app of ['<script src="/json-viewer.js"></script>', '<script id="application/json">', '<script type="module" src="/a.js">', '<script/>']) expect(readPage(app).script).toBe(true);
    for (const data of ['<script type=application/json>', "<script id=x type='importmap'>", '<script type = "application/ld+json">']) expect(readPage(data).script).toBe(false);
  });
  test('a page made to be slow is read quickly', () => {
    const started = performance.now();
    for (const bad of ['<', '<a', '<!--', '<script>', '<script', '<p x="', '</', '&#', '<title>', '<svg></sv', '<script type', '<script\n', ' ']) readPage(bad.repeat(Math.floor(262_144 / bad.length)));
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
