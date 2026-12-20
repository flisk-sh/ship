import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { TARGETS } from '../src/targets.js';
import { projectList } from '../src/overview.js';
import { WAKES_PER_DAY } from '../src/wake.js';
import { fakeD1 } from './d1.js';

const env0 = () => ({ DB: fakeD1(), SESSION_SECRET: 'test-session-secret-0123456789abcdef' });
const visit = (mode = 'navigate') => new Request('https://hello-octo.app.flisk.si/x', { headers: mode ? { 'sec-fetch-mode': mode } : {} });
const offline = async () => new Response('proxied', { status: 200 });

async function setup(row = { status: 'stopped', slept: 1, woken: 0 }, at = new Date(Date.now() - 3600000).toISOString()) {
  const env = env0();
  await env.DB.prepare("INSERT INTO projects (id, owner, repo, user_login, slug, created_at) VALUES ('p1', 'octo', 'hello', 'octo', 'hello-octo', '2026-01-01')").run();
  await env.DB.prepare("INSERT INTO deployments (id, project_id, status, slept, woken, created_at) VALUES ('d1', 'p1', ?, ?, ?, ?)").bind(row.status, row.slept, row.woken, at).run();
  const jobs = [];
  const open = (request = visit()) => handle(request, env, { startJob: async (p) => jobs.push(p), fetchImpl: offline });
  return { env, jobs, open };
}

describe('wake on visit', () => {
  test('a visit to a sleeping app starts one deploy, however many visit', async () => {
    const { jobs, open } = await setup();
    const first = await open();
    expect(first.status).toBe(503);
    expect(await first.text()).toContain('Waking octo/hello');
    expect((await open()).status).toBe(503);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ login: 'octo', project: { id: 'p1', repo: 'hello' } });
  });

  test('only a person opening a page wakes it', async () => {
    const { jobs, open } = await setup();
    for (const mode of [null, 'no-cors', 'cors']) expect((await open(visit(mode))).status).toBe(404);
    expect(jobs).toHaveLength(0);
  });

  test('an app its owner stopped stays off, also after it was asleep', async () => {
    const { env, jobs, open } = await setup();
    await TARGETS.fleet.stop(env, { id: 'p1' }, 'octo', { stopPod: async () => ({ status: 200 }) });
    expect((await open()).status).toBe(404);
    expect(jobs).toHaveLength(0);
  });

  test('a failed wake is tried again only after a while', async () => {
    const soon = await setup({ status: 'failed', slept: 0, woken: 1 }, new Date().toISOString());
    expect((await soon.open()).status).toBe(404);
    const later = await setup({ status: 'failed', slept: 0, woken: 1 });
    expect((await later.open()).status).toBe(503);
    expect(later.jobs).toHaveLength(1);
  });

  test('wakes are capped per day', async () => {
    const { env, jobs, open } = await setup();
    for (let i = 0; i < WAKES_PER_DAY; i++) {
      await env.DB.prepare("INSERT INTO deployments (id, project_id, status, woken, created_at) VALUES (?, 'p1', 'replaced', 1, ?)").bind(`w${i}`, new Date(Date.now() - 7200000).toISOString()).run();
    }
    expect(await (await open()).text()).toContain('Try again tomorrow');
    expect(jobs).toHaveLength(0);
  });

  test('the list shows a sleeping app with its link', async () => {
    const { env } = await setup();
    const [p] = (await projectList(env, 'octo', { fetchImpl: async () => Response.json({ pods: [] }) })).projects;
    expect(p).toMatchObject({ sleeping: true, domain: 'https://hello-octo.app.flisk.si' });
  });
});
