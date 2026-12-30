import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { freeSlug, slugFor, slugOfHost } from '../src/domain.js';
import { fakeD1 } from './d1.js';

describe('names under app.flisk.si', () => {
  test('a slug is <repo>-<owner>, lower case, safe for a host name', () => {
    expect(slugFor('odykyi', 'agentic-comparison')).toBe('agentic-comparison-odykyi');
    expect(slugFor('Octo', 'My_Repo.v2')).toBe('my-repo-v2-octo');
    expect(slugFor('a', 'b')).toMatch(/^[a-z0-9-]{3,40}$/);
    expect(slugFor('o'.repeat(39), 'r'.repeat(99)).length).toBeLessThanOrEqual(40);
  });
  test('only a real <name>.app.flisk.si host is a site host', () => {
    expect(slugOfHost('agentic-comparison-odykyi.app.flisk.si')).toBe('agentic-comparison-odykyi');
    for (const h of ['app.flisk.si', 'ship.flisk.si', 'a.b.app.flisk.si', 'x.app.flisk.si.evil.com', '-ab.app.flisk.si']) expect(slugOfHost(h)).toBeNull();
  });

  const env = () => {
    const db = fakeD1();
    db.raw.run("INSERT INTO projects (id, owner, repo, user_login, slug, created_at) VALUES ('p1', 'octo', 'hello', 'octo', 'hello-octo', 'now')");
    db.raw.run("INSERT INTO deployments (id, project_id, status, url, log, created_at) VALUES ('d1', 'p1', 'live', 'https://pod.example.test', '', '2026-01-02')");
    db.raw.run("INSERT INTO deployments (id, project_id, status, url, log, created_at) VALUES ('d0', 'p1', 'failed', NULL, '', '2026-01-03')");
    return { DB: db };
  };
  const get = (host, path = '/x?y=1') => new Request(`https://${host}${path}`, { headers: { cookie: 'a=b', 'cf-connecting-ip': '1.2.3.4' } });

  test('a live site is proxied to its pod with path and query, not the visitor address', async () => {
    let seen;
    const fetchImpl = async (u, init) => { seen = { u, init }; return new Response('hi', { status: 200 }); };
    const res = await handle(get('hello-octo.app.flisk.si'), env(), { fetchImpl });
    expect(await res.text()).toBe('hi');
    expect(seen.u).toBe('https://pod.example.test/x?y=1');
    expect(seen.init.headers.get('cf-connecting-ip')).toBeNull();
    expect(seen.init.headers.get('host')).toBeNull();
  });
  test('an unknown name or one with no live deploy is a 404, and the pod is never called', async () => {
    const fetchImpl = async () => { throw new Error('should not be called'); };
    expect((await handle(get('nobody-octo.app.flisk.si'), env(), { fetchImpl })).status).toBe(404);
  });
  test('a pod that does not answer is a 502', async () => {
    const res = await handle(get('hello-octo.app.flisk.si'), env(), { fetchImpl: async () => { throw new Error('down'); } });
    expect(res.status).toBe(502);
  });

  test('a path with [ or ] reaches an Upstash pod double-encoded, which their edge turns back into %5B (Next.js chunks)', async () => {
    let seen;
    const e = env();
    e.DB.raw.run("UPDATE deployments SET url = 'https://a-3000.box.upstash.dev' WHERE id = 'd1'");
    const fetchImpl = async (u) => { seen = u; return new Response('js'); };
    await handle(get('hello-octo.app.flisk.si', '/_next/static/chunks/app/%5Busername%5D/(card)/page-1.js?v=1'), e, { fetchImpl });
    expect(seen).toBe('https://a-3000.box.upstash.dev/_next/static/chunks/app/%255Busername%255D/(card)/page-1.js?v=1');
    await handle(get('hello-octo.app.flisk.si', '/x/%5by%5d'), env(), { fetchImpl });
    expect(seen).toBe('https://pod.example.test/x/%5by%5d');
  });
});
