import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { deploy } from '../src/deploy.js';
import { deployError, deployStep } from '../src/deploy-steps.js';
import { fakeD1 } from './d1.js';
import { fakeFleet } from './fleet-fake.js';

const src = ['deploy', 'app-kinds', 'server-apps', 'sevalla'].map((f) => readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8')).join('\n');

describe('the steps of a deploy, from its log', () => {
  test.each([
    ['', 0],
    ['start pod\npod p1 started', 0],
    ['start pod\nclone o/r', 1],
    ['clone o/r\nnode app: install, migrate and build (x)', 2],
    ['clone o/r\nthe app is in web\nstatic site: install and build', 2],
    ['clone o/r\nweb and api: install and build api and web', 2],
    ['clone o/r\napi: install and build api', 2],
    ['clone o/r\nnode app: x\nstart the app\nwait for port 3000', 3],
    ['static site: install and build\nupload site to ship (kept there, no pod needed)', 3],
    ['target: Sevalla (x)\nstart Sevalla deployment', 2],
    ['start Sevalla deployment\nSevalla build done', 3],
  ])('%j is step %i', (log, step) => expect(deployStep(log)).toBe(step));

  test('the output of a failed build does not move the step', () => {
    const log = `clone o/r\nnode app: install\nerror: build failed: exit 1\n${'x\n'.repeat(60)}wait for port 3000`;
    expect(deployStep(log)).toBe(2);
    expect(deployError(log)).toBe('build failed: exit 1');
    expect(deployError(`error: ${'y'.repeat(900)}`)).toHaveLength(300);
    expect(deployError('live at x')).toBeNull();
  });

  // Through the real deploy, so a change of its words is noticed.
  test.each([
    ['a clone that fails', (id, cmd) => (/git clone/.test(cmd) ? { stdout: 'no such repo', exitCode: 128 } : { stdout: '', exitCode: 0 }), 1, 'clone failed: no such repo'],
    ['a repo with nothing to run', (id, cmd) => ({ stdout: /echo missing/.test(cmd) ? 'missing' : 'none', exitCode: 0 }), 2, 'nothing to run'],
  ])('%s is blamed on the right step', async (_, answer, step, reason) => {
    const db = fakeD1();
    db.raw.run("INSERT INTO projects (id, owner, repo, user_login, slug, created_at) VALUES ('p1', 'o', 'r', 'octo', 'r-o', 'now')");
    db.raw.run("INSERT INTO deployments (id, project_id, status, log, created_at) VALUES ('d1', 'p1', 'queued', '', 'now')");
    const fleet = fakeFleet({ run: (...a) => ({ status: 200, data: answer(...a), error: null }) });
    await deploy({ id: 'p1', owner: 'o', repo: 'r' }, { db, fleet, deploymentId: 'd1', sleep: async () => {}, maxPolls: 2 }).catch(() => {});
    const { status, log } = db.raw.query("SELECT status, log FROM deployments WHERE id = 'd1'").get();
    expect(status).toBe('failed');
    expect(deployError(log)).toStartWith(reason);
    expect(deployStep(log)).toBe(step);
  });

  // Renaming a log line would leave the page stuck on an earlier step.
  test.each(['clone ', 'node app: ', 'python app: ', 'go app: ', 'dockerfile: ', 'build jekyll site', 'static site: ', 'flisk up', 'start the app', 'wait for port ', 'upload site to ship', 'serve ', 'start Sevalla deployment', 'Sevalla build done'])('the deploy still logs %j', (line) => {
    expect(src.includes(`log('${line}`) || src.includes(`log(\`${line}`)).toBe(true);
  });
});
