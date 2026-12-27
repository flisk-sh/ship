import { describe, expect, test } from 'bun:test';
import { PUSHES_PER_DAY, checkPushes } from '../src/watch.js';
import { readRepo } from '../src/repo.js';
import { repoProblem } from '../src/private-repo.js';
import { deploy } from '../src/deploy.js';
import { fakeD1 } from './d1.js';
import { fakeFleet } from './fleet-fake.js';
import { emptyRepo, hiddenRepo, publicRepo } from './github-fake.js';

const OLD = 'a'.repeat(40);
const NEW = 'b'.repeat(40);
const refs = (sha) => async () => new Response(`001e# service=git-upload-pack\n0000015b${sha} HEAD\0multi_ack\n003f${sha} refs/heads/main\n0000`);

async function setup({ status = 'live', sha = OLD } = {}) {
  const env = { DB: fakeD1(), SESSION_SECRET: 'test-session-secret-0123456789abcdef' };
  await env.DB.prepare("INSERT INTO projects (id, owner, repo, user_login, slug, created_at) VALUES ('p1', 'octo', 'hello', 'octo', 'hello-octo', '2026-01-01')").run();
  await env.DB.prepare("INSERT INTO deployments (id, project_id, status, sha, created_at) VALUES ('d1', 'p1', ?, ?, '2026-01-02')").bind(status, sha).run();
  const jobs = [];
  const check = (head) => checkPushes(env, { startJob: async (p) => jobs.push(p), fetchImpl: refs(head) });
  return { env, jobs, check };
}

describe('redeploy on push', () => {
  test('reads HEAD from the git protocol', async () => {
    expect((await readRepo('octo', 'hello', refs(NEW))).sha).toBe(NEW);
    expect((await readRepo('octo', 'hello', async () => new Response('no', { status: 401 }))).sha).toBeNull();
  });

  test('says why a repository cannot be read, and nothing when GitHub gives no answer', async () => {
    const shop = { owner: 'octo', repo: 'shop' };
    expect((await repoProblem({}, shop, 'octo', hiddenRepo))?.error).toContain('GitHub does not show octo/shop to the public');
    expect((await repoProblem({}, shop, 'octo', emptyRepo))?.error).toContain('octo/shop has no commits yet');
    for (const answer of [publicRepo, async () => new Response('busy', { status: 503 }), async () => new Response('odd'), async () => { throw new Error('offline'); }]) {
      expect(await repoProblem({}, shop, 'octo', answer)).toBeNull();
    }
  });

  test('a repository with thousands of refs is read only as far as its first one', async () => {
    let parts = 0;
    const body = new ReadableStream({ pull: (c) => { c.enqueue(new TextEncoder().encode(parts++ ? 'more refs\n' : `0000015b${NEW} HEAD\0multi_ack\n`)); } });
    expect(await readRepo('octo', 'big', async () => new Response(body))).toEqual({ state: 'public', sha: NEW });
    expect(parts).toBeLessThan(5);
  });

  test('a new commit starts one deploy, the same commit none', async () => {
    const { jobs, check } = await setup();
    await check(OLD);
    expect(jobs).toHaveLength(0);
    await check(NEW);
    await check(NEW);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ login: 'octo', project: { id: 'p1' } });
  });

  test("a push does not deploy the platform's starter page again, and any other folder of that repository it does", async () => {
    const { env, jobs, check } = await setup();
    const at = (folder) => env.DB.prepare("UPDATE projects SET owner = 'flisk-sh', repo = 'platform', folder = ?").bind(folder).run();
    await at('starters/page');
    await check(NEW);
    expect(jobs).toHaveLength(0);
    await at(null);
    await check(NEW);
    expect(jobs).toHaveLength(1);
  });

  test('a push deploy that failed is not repeated for the same commit', async () => {
    const { env, jobs, check } = await setup();
    await check(NEW);
    await env.DB.prepare("UPDATE deployments SET status = 'failed' WHERE pushed = 1").run();
    await check(NEW);
    expect(jobs).toHaveLength(1);
  });

  test('a deploy with no recorded commit takes the current one without redeploying', async () => {
    const { env, jobs, check } = await setup({ sha: null });
    await check(NEW);
    expect(jobs).toHaveLength(0);
    expect((await env.DB.prepare("SELECT sha FROM deployments WHERE id = 'd1'").first()).sha).toBe(NEW);
  });

  test('sleeping and stopped apps are left alone, and the watching ends', async () => {
    const { jobs, check } = await setup({ status: 'stopped' });
    expect(await check(NEW)).toBe(false);
    expect(jobs).toHaveLength(0);
  });

  test('push deploys are capped per day', async () => {
    const { env, jobs, check } = await setup();
    for (let i = 0; i < PUSHES_PER_DAY; i++) {
      await env.DB.prepare("INSERT INTO deployments (id, project_id, status, pushed, sha, created_at) VALUES (?, 'p1', 'replaced', 1, ?, ?)").bind(`x${i}`, OLD, new Date(Date.now() - 1000).toISOString()).run();
    }
    await check(NEW);
    expect(jobs).toHaveLength(0);
  });

  test('a deploy records the commit it cloned', async () => {
    const { env } = await setup({ status: 'queued', sha: null });
    const fleet = fakeFleet({ run: (id, cmd) => ({ status: 200, data: { stdout: /rev-parse/.test(cmd) ? NEW : '200', exitCode: 0 }, error: null }) });
    await deploy({ id: 'p1', owner: 'octo', repo: 'hello' }, { db: env.DB, fleet, deploymentId: 'd1', sleep: async () => {}, maxPolls: 1, buildPolls: 1 }).catch(() => {});
    expect((await env.DB.prepare("SELECT sha FROM deployments WHERE id = 'd1'").first()).sha).toBe(NEW);
  });
});
