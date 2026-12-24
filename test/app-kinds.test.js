import { describe, expect, test } from 'bun:test';
import { KINDS, detectKind, nodeStartCommand, partsBuildScript, partsStartCommand, serveSiteCommand, startupCommand } from '../src/app-kinds.js';
import { fail } from '../src/pod.js';

// A pod that records what a kind asks of it. read() answers from `reads` by matching text.
function fakePod({ reads = {}, failJob = null } = {}) {
  const calls = [];
  return {
    calls,
    id: 'pod1',
    step: async (cmd, what) => { calls.push(['step', what]); },
    read: async (cmd) => { calls.push(['read']); for (const [k, v] of Object.entries(reads)) if (cmd.includes(k)) return v; return ''; },
    job: async (name, script, what) => { calls.push(['job', name, what]); if (failJob === name) throw fail(`${what} failed: boom`); return name === 'upload' ? 'uploaded 3 files' : ''; },
  };
}
const ctx = (pod, over = {}) => ({ pod, log: async () => {}, project: { slug: 'site-octo' }, deploymentId: 'd1', upload: null, polls: { build: 2, upload: 2 }, ...over });

describe('app kinds', () => {
  test('detectKind picks by the pod answer, anything else is flisk up', async () => {
    for (const [answer, name] of [['jekyll', 'jekyll'], ['node', 'node'], ['none', 'none'], ['', 'none'], ['weird', 'none']]) {
      expect((await detectKind(fakePod({ reads: { _config: answer } }))).name).toBe(name);
    }
  });

  test('node builds in a job, starts, and answers its start command for wake-ups', async () => {
    const pod = fakePod();
    expect(await KINDS.node.run(ctx(pod))).toEqual({ startup: nodeStartCommand() });
    expect(pod.calls).toEqual([['job', 'build', 'build'], ['step', 'start']]);
  });

  test('static builds, then uploads the built folder', async () => {
    const pod = fakePod({ reads: { 'for d in dist': 'dist' } });
    expect(await KINDS.static.run(ctx(pod, { dir: 'services/main/hello', upload: { origin: 'https://ship.flisk.si', token: 't' } }))).toEqual({ url: 'https://site-octo.app.flisk.si' });
    expect(pod.calls.filter((c) => c[0] === 'job').map((c) => c[1])).toEqual(['build', 'upload']);
  });

  test('a website with its API: one build, one start, then a wait for both; the parts left out are named', async () => {
    const pod = fakePod({ reads: { _config: 'webapi web api jobs,mail' } });
    const lines = [];
    const kind = await detectKind(pod);
    expect(await kind.run(ctx(pod, { log: async (l) => { lines.push(l); } }))).toEqual({ startup: partsStartCommand('web', 'api') });
    expect(pod.calls.slice(1)).toEqual([['job', 'build', 'build'], ['step', 'start'], ['job', 'ready', 'start']]);
    expect(lines[0]).toContain('jobs,mail');
    const script = partsBuildScript(null, 'web', 'api');
    expect(script.indexOf('cd "$HOME/app/api"')).toBeLessThan(script.indexOf('cd "$HOME/app/web"'));
  });

  test('an API alone is started from its own folder', async () => {
    const kind = await detectKind(fakePod({ reads: { _config: 'api api' } }));
    expect(await kind.run(ctx(fakePod()))).toEqual({ startup: partsStartCommand('', 'api') });
  });

  test('an API that does not start fails the deploy with its log', async () => {
    await expect(KINDS.webapi.run(ctx(fakePod({ failJob: 'ready' }), { dir: 'web', api: 'api' }))).rejects.toThrow('start failed: boom');
  });

  test('an API in another language is refused with the reason', async () => {
    const kind = await detectKind(fakePod({ reads: { _config: 'otherapi api' } }));
    await expect(kind.run(ctx(fakePod()))).rejects.toThrow('the API in api has no package.json with a start script');
    const web = await detectKind(fakePod({ reads: { _config: 'otherweb web' } }));
    await expect(web.run(ctx(fakePod()))).rejects.toThrow('the website in web');
  });

  test('a build that made no page fails the deploy', async () => {
    await expect(KINDS.static.run(ctx(fakePod(), { dir: '' }))).rejects.toThrow('index.html');
  });

  test('a repo with nothing to run says so instead of timing out', async () => {
    await expect(KINDS.none.run(ctx(fakePod({ reads: { 'command -v flisk': 'missing' } })))).rejects.toThrow('nothing to run');
  });

  test('flisk runs flisk up', async () => {
    const pod = fakePod();
    expect(await KINDS.none.run(ctx(pod))).toEqual({ startup: startupCommand() });
  });

  test('jekyll with upload is finished on ship: a url, no startup', async () => {
    const pod = fakePod();
    const r = await KINDS.jekyll.run(ctx(pod, { upload: { origin: 'https://ship.flisk.si', token: 't' } }));
    expect(r).toEqual({ url: 'https://site-octo.app.flisk.si' });
    expect(pod.calls.filter((c) => c[0] === 'job').map((c) => c[1])).toEqual(['build', 'upload']);
  });

  test('jekyll without upload serves _site from the pod', async () => {
    const pod = fakePod();
    expect(await KINDS.jekyll.run(ctx(pod))).toEqual({ startup: serveSiteCommand() });
  });

  test('a failed build stops the kind with the reason', async () => {
    await expect(KINDS.node.run(ctx(fakePod({ failJob: 'build' })))).rejects.toThrow('build failed: boom');
    await expect(KINDS.jekyll.run(ctx(fakePod({ failJob: 'build' })))).rejects.toThrow('jekyll build failed: boom');
  });
});
