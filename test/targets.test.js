import { describe, expect, test } from 'bun:test';
import { TARGETS, TARGET_NAMES, targetOf } from '../src/targets.js';
import { fakeD1 } from './d1.js';

const db = () => {
  const d = fakeD1();
  d.raw.run("INSERT INTO projects (id, owner, repo, user_login, slug, created_at, target) VALUES ('p1', 'o', 'r', 'octo', 'r-o', 'now', 'sevalla')");
  return d;
};
const rows = (d) => d.raw.query("SELECT id FROM deployments WHERE project_id = 'p1'").all().length;

describe('deploy targets', () => {
  test('every target has the same four parts; an old row without a target is Fleet', () => {
    expect(TARGET_NAMES).toEqual(['fleet', 'sevalla']);
    for (const t of Object.values(TARGETS)) for (const k of ['canUse', 'admit', 'run', 'remove']) expect(typeof t[k]).toBe('function');
    expect(targetOf({}).name).toBe('fleet');
    expect(targetOf({ target: 'sevalla' }).name).toBe('sevalla');
  });

  test('Fleet queues every deploy; Sevalla queues one at a time', async () => {
    const d = db();
    const p = { id: 'p1' };
    expect(await TARGETS.fleet.admit(d, p, 'a', 'now')).toBe(true);
    expect(await TARGETS.fleet.admit(d, p, 'b', 'now')).toBe(true);
    expect(rows(d)).toBe(2);
    const e = db();
    expect(await TARGETS.sevalla.admit(e, p, 'a', 'now')).toBe(true);
    expect(await TARGETS.sevalla.admit(e, p, 'b', 'now')).toBe(false);
    expect(rows(e)).toBe(1);
  });

  test('Sevalla needs a saved key; Fleet needs nothing', async () => {
    const env = { DB: db() };
    expect(await TARGETS.fleet.canUse(env, 'octo')).toBeNull();
    expect(await TARGETS.sevalla.canUse(env, 'octo')).toBe('save your Sevalla API key first');
  });

  test('removing a Fleet project stops its pods and keeps the project when one will not stop', async () => {
    const d = db();
    d.raw.run("INSERT INTO deployments (id, project_id, pod_id, status, log, created_at) VALUES ('x', 'p1', 'podA', 'live', '', 'now')");
    const stopped = [];
    expect(await TARGETS.fleet.remove({ DB: d }, { id: 'p1' }, 'octo', { stopPod: async (id) => { stopped.push(id); return { status: 200 }; } })).toBeNull();
    expect(stopped).toEqual(['podA']);
    expect((await TARGETS.fleet.remove({ DB: d }, { id: 'p1' }, 'octo', { stopPod: async () => ({ status: 500 }) })).status).toBe(502);
  });
});
