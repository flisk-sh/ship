import { describe, expect, test } from 'bun:test';
import { buildStatusCommand, deploy, nodeBuildScript, nodeStartCommand, siteKindCommand, startNodeBuildCommand } from '../src/deploy.js';
import { fakeD1 } from './d1.js';
import { fakeFleet } from './fleet-fake.js';

function setup(build = 'DONE:0') {
  const db = fakeD1();
  db.raw.run("INSERT INTO deployments (id, project_id, status, log, created_at) VALUES ('d1', 'p1', 'queued', '', 'now')");
  const fleet = fakeFleet({
    run: (id, cmd) => {
      if (cmd === siteKindCommand()) return { status: 200, data: { stdout: 'node\n', exitCode: 0 }, error: null };
      if (cmd === buildStatusCommand()) return { status: 200, data: { stdout: build, exitCode: 0 }, error: null };
      return { status: 200, data: { stdout: /curl/.test(cmd) ? '200' : '', exitCode: 0 }, error: null };
    },
  });
  const deps = { db, fleet, deploymentId: 'd1', sleep: async () => {}, maxPolls: 3, buildPolls: 3 };
  const row = () => db.raw.query("SELECT * FROM deployments WHERE id = 'd1'").get();
  return { fleet, deps, row };
}
const project = { owner: 'octo', repo: 'next-app' };
const runs = (fleet) => fleet.calls.filter((c) => c[0] === 'run').map((c) => c[2]);

describe('node app deploy (no flisk up: the pod has no Docker)', () => {
  test('builds in the background, starts the app, shares it with the start command as the wake-up command', async () => {
    const { fleet, deps, row } = setup();
    const r = await deploy(project, deps);
    expect(r.url).toBe('https://app-3000.example.test');
    expect(runs(fleet)).toContain(startNodeBuildCommand());
    expect(runs(fleet)).toContain(nodeStartCommand());
    expect(runs(fleet).some((c) => /flisk up/.test(c))).toBe(false);
    expect(fleet.calls.find((c) => c[0] === 'share')).toEqual(['share', 'pod1', 3000, nodeStartCommand()]);
    expect(row()).toMatchObject({ status: 'live', url: 'https://app-3000.example.test' });
    expect(row().log).toContain('node app: install, migrate and build');
    expect(nodeBuildScript('https://x.app.flisk.si')).toContain('BASE_URL=https://x.app.flisk.si');
  });

  test('a failed build stops the pod and shows the end of the build log', async () => {
    const { fleet, deps, row } = setup('DONE:1\nType error: x is not assignable');
    await expect(deploy(project, deps)).rejects.toThrow(/build failed: Type error/);
    expect(fleet.calls.at(-1)).toEqual(['stop', 'pod1']);
    expect(row().status).toBe('failed');
  });

  test('a build that never finishes fails instead of waiting forever', async () => {
    const { fleet, deps } = setup('RUNNING');
    await expect(deploy(project, deps)).rejects.toThrow(/did not finish in time/);
    expect(fleet.calls.at(-1)).toEqual(['stop', 'pod1']);
  });

  test('the build script loads secrets, makes a postgres only without DATABASE_URL, caps Next build workers', () => {
    const s = nodeBuildScript();
    expect(s.startsWith('set -e')).toBe(true);
    expect(s).toContain('. "$HOME/.ship.env"');
    expect(s).toContain('if [ -z "$DATABASE_URL" ]');
    expect(s).toContain('>> "$HOME/.ship.env"');
    expect(s).toContain('npm ci');
    expect(s).toContain('db:migrate');
    expect(s).toContain('CIRCLE_NODE_TOTAL=4');
    // The generated password never reaches the deployment log through an echo.
    for (const line of s.split('\n').filter((l) => /echo .*\$PW/.test(l))) expect(line).toMatch(/>> "\$HOME\/\.ship\.env"$/);
  });

  test('installs a newer Node only when asked, starts mongodb only without a Mongo URL, never overrides secrets', () => {
    const s = nodeBuildScript();
    expect(s).toContain('sudo n "$NEED"');
    expect(s).toContain('if [ -z "$MONGODB_URI" ]');
    expect(s).toContain('MONGODB_URI=mongodb://127.0.0.1:27017/app');
    expect(s).toContain('if [ -z "$SESSION_SECRET" ]');
    expect(s).not.toMatch(/"BASE_URL=/);
    expect(nodeStartCommand()).toContain('mongod --dbpath');
  });

  test('the start command starts postgres when the pod has it and serves on 3000', () => {
    const c = nodeStartCommand();
    expect(c).toContain('sudo service postgresql start');
    expect(c).toContain('PORT=3000');
    expect(c).toContain('run start');
  });

  test('a Flisk project or a repo without a start script still goes to flisk up', () => {
    expect(siteKindCommand()).toContain('[ ! -f .flisk/project.json ]');
    expect(siteKindCommand()).toContain('scripts?.start');
  });
});
