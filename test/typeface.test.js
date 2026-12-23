import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { handle } from '../src/index.js';
import { fakeD1 } from './d1.js';

const SHEET = '<link rel="stylesheet" href="https://flisk.si/assets/fonts/flisk-sans.css?v=1">';
const env0 = () => ({ DB: fakeD1(), SESSION_SECRET: 'test-session-secret-0123456789abcdef' });
const OLD = /fonts\.googleapis|fonts\.gstatic|Mona Sans|Inter\b|Geist/;

async function wakePage() {
  const env = env0();
  await env.DB.prepare("INSERT INTO projects (id, owner, repo, user_login, slug, created_at) VALUES ('p1', 'octo', 'hello', 'octo', 'hello-octo', '2026-01-01')").run();
  await env.DB.prepare("INSERT INTO deployments (id, project_id, status, slept, woken, created_at) VALUES ('d1', 'p1', 'stopped', 1, 0, ?)").bind(new Date(Date.now() - 3600000).toISOString()).run();
  const request = new Request('https://hello-octo.app.flisk.si/x', { headers: { 'sec-fetch-mode': 'navigate' } });
  return handle(request, env, { startJob: async () => {}, fetchImpl: async () => new Response('x') });
}

describe('the typeface is Flisk Sans', () => {
  test('the start page, 404 page and wake page load the stylesheet and name the font', async () => {
    const start = await handle(new Request('https://ship.test/'), env0());
    const missing = await handle(new Request('https://ship.test/nope'), env0());
    const wake = await wakePage();
    for (const res of [start, missing, wake]) {
      const html = await res.text();
      expect(html).toContain(SHEET);
      expect(html).toContain("'Flisk Sans'");
      expect(html).not.toMatch(OLD);
    }
  });
  test('the page CSP lets the stylesheet in from flisk.si and the font in from raw.githubusercontent.com', async () => {
    const csp = (await handle(new Request('https://ship.test/'), env0())).headers.get('content-security-policy');
    expect(csp).toMatch(/style-src [^;]*https:\/\/flisk\.si/);
    expect(csp).toMatch(/font-src [^;]*https:\/\/raw\.githubusercontent\.com/);
    expect(csp).not.toMatch(/font-src[^;]*'self'/);
    expect(csp).not.toMatch(OLD);
  });
  test('the privacy page loads it and says GitHub gets the IP address', () => {
    const html = readFileSync(new URL('../public/privacy/index.html', import.meta.url), 'utf8');
    const md = readFileSync(new URL('../PRIVACY.md', import.meta.url), 'utf8');
    expect(html).toContain(SHEET);
    expect(html).toContain("'Flisk Sans'");
    expect(html).not.toMatch(OLD);
    for (const text of [html, md]) expect(text).toMatch(/Flisk Sans loads from GitHub[^.]*raw\.githubusercontent\.com[^.]*flisk\.si[^.]*GitHub receives your IP address/);
  });
});
