import { describe, expect, test } from 'bun:test';
import { maxCost, projectList, stopAfterMinutes } from '../src/overview.js';
import { TARGETS } from '../src/targets.js';
import { DeployJob } from '../src/deploy-job.js';
import { fakeD1 } from './d1.js';
import { keyEnv } from './fleet-key.js';
import { handle } from '../src/index.js';
import { sessionCookie } from '../src/session.js';

const NOW = Date.parse('2026-01-01T01:00:00Z');
const pod = (over = {}) => ({ id: 'podA', provider: 'upstash', cpu: 2, ram: 4, pricePerHour: 0.1, started: '2026-01-01T00:00:00Z', stopped: null, status: 'running', ...over });
function db({ isStatic = 0, status = 'live' } = {}) {
  const d = fakeD1();
  d.raw.run("INSERT INTO projects (id, owner, repo, user_login, slug, created_at, target) VALUES ('p1', 'o', 'r', 'octo', 'r-o', 'now', 'fleet')");
  d.raw.run("INSERT INTO deployments (id, project_id, pod_id, status, url, log, static, created_at) VALUES ('d1', 'p1', 'podA', ?, 'https://x.dev', '', ?, 'now')", [status, isStatic]);
  return d;
}
const fleet = (pods, status = 200) => async () => new Response(JSON.stringify({ pods }), { status });
const env = (d, over = {}) => ({ DB: d, ...keyEnv, ...over });
const row = (d) => d.raw.query("SELECT status, log FROM deployments WHERE id = 'd1'").get();

describe('cost and pods', () => {
  test('cost is the list price for the time the pod was up', () => {
    expect(maxCost(pod(), NOW)).toBeCloseTo(0.1);
    expect(maxCost(pod({ stopped: '2026-01-01T00:30:00Z' }), NOW)).toBeCloseTo(0.05);
    expect(maxCost(pod({ pricePerHour: null }), NOW)).toBeNull();
  });

  test('a pod its provider ended costs nothing after Fleet noticed; one that may still run keeps counting', async () => {
    const gone = pod({ status: 'gone', gone: '2026-01-01T00:30:00Z' });
    expect(maxCost(gone, NOW)).toBeCloseTo(0.05);
    expect(maxCost(gone, NOW + 86400000)).toBeCloseTo(0.05);
    expect(maxCost(pod({ status: 'likely-stopped', gone: null }), NOW)).toBeCloseTo(0.1);
    const r = await projectList(env(db()), 'octo', { fetchImpl: fleet([gone]), now: NOW + 86400000 });
    expect(r.projects[0].maxCost).toBeCloseTo(0.05);
    expect(r.projects[0].pod.maxCost).toBeCloseTo(0.05);
  });

  test('a project shows its pod, what it cost and when it stops by itself', async () => {
    const r = await projectList(env(db()), 'octo', { fetchImpl: fleet([pod()]), now: NOW });
    const [p] = r.projects;
    expect(p).toMatchObject({ repo: 'o/r', status: 'live', runningPods: 1, domain: 'https://r-o.app.flisk.si' });
    expect(p.maxCost).toBeCloseTo(0.1);
    expect(p.pod).toMatchObject({ provider: 'upstash', cpu: 2, ram: 4, stopsAt: '2026-01-01T00:30:00.000Z' });
  });

  test('a live row whose pod is gone shows stopped; another person sees nothing', async () => {
    const e = env(db());
    const r = await projectList(e, 'octo', { fetchImpl: fleet([pod({ status: 'stopped', stopped: '2026-01-01T00:10:00Z' })]), now: NOW });
    expect(r.projects[0]).toMatchObject({ status: 'stopped', domain: null, runningPods: 0 });
    expect((await projectList(e, 'eve', { fetchImpl: fleet([]), now: NOW })).projects).toEqual([]);
  });

  test('Fleet being away keeps the projects and says pods are unknown', async () => {
    const r = await projectList(env(db()), 'octo', { fetchImpl: fleet([], 500), now: NOW });
    expect(r.podsKnown).toBe(false);
    expect(r.projects).toHaveLength(1);
  });

  test('stop ends the pods and marks the deploy stopped, but leaves a static site live', async () => {
    for (const [isStatic, want] of [[0, 'stopped'], [1, 'live']]) {
      const d = db({ isStatic });
      expect(await TARGETS.fleet.stop(env(d), { id: 'p1' }, 'octo', { stopPod: async () => ({ status: 200 }) })).toBeNull();
      expect(row(d).status).toBe(want);
    }
    const d = db();
    expect((await TARGETS.fleet.stop(env(d), { id: 'p1' }, 'octo', { stopPod: async () => ({ status: 500 }) })).status).toBe(502);
    expect(row(d).status).toBe('live');
  });
});

describe('the automatic stop', () => {
  const job = async (d, at, fleetStatus = 200, vars = {}) => {
    const calls = { alarms: [], cleared: false, stops: 0 };
    const state = { storage: { get: async () => ({ deploymentId: 'd1', login: 'octo', at }), setAlarm: async (t) => calls.alarms.push(t), deleteAll: async () => { calls.cleared = true; } } };
    const real = globalThis.fetch;
    globalThis.fetch = async () => { calls.stops++; return new Response('{}', { status: fleetStatus }); };
    try { await new DeployJob(state, env(d, vars)).alarm(); } finally { globalThis.fetch = real; }
    return calls;
  };

  test('before the time is up it only sets the alarm again', async () => {
    const d = db();
    const at = Date.now() - 15 * 60000;
    const c = await job(d, at);
    expect(c).toEqual({ alarms: [at + 30 * 60000], cleared: false, stops: 0 });
    expect(row(d).status).toBe('live');
  });

  test('after 30 minutes the pod is stopped and the log says why', async () => {
    const d = db();
    const c = await job(d, Date.now() - 31 * 60000);
    expect(c.stops).toBe(1);
    expect(c.cleared).toBe(true);
    expect(row(d).status).toBe('stopped');
    expect(row(d).log).toContain('after 30 minutes');
  });

  test('a stop Fleet does not confirm is tried again', async () => {
    const d = db();
    const c = await job(d, Date.now() - 31 * 60000, 500);
    expect(c.alarms).toHaveLength(1);
    expect(c.cleared).toBe(false);
    expect(row(d).status).toBe('live');
  });

  test('0 turns it off, and a static site is never stopped', async () => {
    expect(stopAfterMinutes({ PODS_STOP_AFTER_MINUTES: '0' })).toBe(0);
    expect(stopAfterMinutes({})).toBe(30);
    expect((await job(db(), 0, 200, { PODS_STOP_AFTER_MINUTES: '0' })).stops).toBe(0);
    expect((await job(db({ isStatic: 1 }), 0)).stops).toBe(0);
  });
});

describe('one project per repo', () => {
  test('adding a repo again answers the same project; another person gets their own', async () => {
    const e = { DB: fakeD1(), SESSION_SECRET: 'x'.repeat(40), LOGIN_PUBLIC_KEY: 'AAAA' };
    const add = async (login, repo) => {
      const cookie = (await sessionCookie(e, { login, id: 7 })).split(';')[0];
      const res = await handle(new Request('https://ship.test/api/projects', { method: 'POST', headers: { cookie, 'x-flisk-account': '7', 'content-type': 'application/json' }, body: JSON.stringify({ repo }) }), e);
      return { status: res.status, ...(await res.json()) };
    };
    const first = await add('octo', 'o/r');
    const again = await add('octo', 'O/R');
    expect([first.status, again.status, again.id]).toEqual([201, 200, first.id]);
    expect((await add('eve', 'o/r')).id).not.toBe(first.id);
  });
});
