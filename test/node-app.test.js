import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import { buildStatusCommand, deploy, nodeBuildScript, nodeStartCommand, siteKindCommand, startNodeBuildCommand } from '../src/deploy.js';
import { serviceEnv } from '../src/web-api.js';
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

  // The command the pod runs to find the app, run here on a real folder.
  const find = (files) => {
    const root = mkdtempSync(join(tmpdir(), 'ship-'));
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, name)), { recursive: true });
      writeFileSync(join(root, name), text);
    }
    const out = execFileSync('sh', ['-c', siteKindCommand().replace('cd "$HOME/app"', `cd "${root}"`)]).toString().trim();
    rmSync(root, { recursive: true });
    return out;
  };
  const json = (o) => JSON.stringify(o);

  test('finds the app by its package.json, in a Flisk project too', () => {
    const flisk = { '.flisk/project.json': '{}' };
    expect(find({ ...flisk, 'package.json': json({ scripts: { start: 'x' } }) })).toBe('node .');
    expect(find({ ...flisk, 'package.json': json({ workspaces: ['services/*/*'] }), 'services/main/hello/package.json': json({ scripts: { build: 'vite build' } }), 'services/main/hello/index.html': '' })).toBe('static services/main/hello');
    expect(find({ 'package.json': '{}', 'services/main/api/package.json': json({ scripts: { start: 'x' } }) })).toBe('node services/main/api');
    expect(find({ ...flisk, 'package.json': '{}' })).toBe('none');
    expect(find({ 'README.md': '' })).toBe('none');
  });

  // What `flisk create` writes: web/ and api/ beside a root package.json, each with a service.json.
  const part = (appName, appType, over = {}) => json({ appName, appType, command: 'npm run dev', ...over });
  const root = { '.flisk/project.json': '{}', 'package.json': json({ workspaces: ['services/*/*', 'web', 'api'] }) };
  const web = { 'web/package.json': json({ scripts: { build: 'vite build' } }), 'web/index.html': '', 'web/service.json': part('shop-web', 'frontend', { backendName: 'shop-api', dependsOn: ['shop-api'] }) };
  const api = { 'api/package.json': json({ scripts: { start: 'x' } }), 'api/service.json': part('shop-api', 'backend', { port: 4000 }) };

  test('finds a website and its API together (ADR 0036)', () => {
    expect(find({ ...root, ...web, ...api })).toBe('webapi web api');
    expect(find({ ...root, ...web, ...api, 'jobs/service.json': part('shop-jobs', 'worker') })).toBe('webapi web api jobs');
    // An API that is not JavaScript has no package.json.
    expect(find({ ...root, ...web, 'api/service.json': part('shop-api', 'backend') })).toBe('otherapi api - web');
  });

  test('one part alone, a root start script, parts for Docker and folder names the shell could read', () => {
    expect(find({ ...root, ...web })).toBe('static web');
    expect(find({ ...root, ...api })).toBe('api api');
    expect(find({ ...web, ...api, 'package.json': json({ scripts: { start: 'x' } }) })).toBe('node .');
    const docker = { 'web/service.json': json({ appName: 'w', appType: 'frontend', backendName: 'shop-api' }) };
    expect(find({ ...root, ...web, ...api, ...docker })).toBe('api api');
    expect(find({ ...root, 'a$(id)/service.json': part('x', 'backend'), 'a$(id)/package.json': json({ scripts: { start: 'x' } }) })).toBe('none');
  });

  test('a website is never left out in silence', () => {
    // Next.js beside its API.
    expect(find({ ...root, ...api, 'web/package.json': json({ scripts: { build: 'x', start: 'x' } }), 'web/service.json': web['web/service.json'] })).toBe('otherweb web - api');
    // A website that names no API, and one with a worker.
    expect(find({ ...root, ...web, ...api, 'web/service.json': part('shop-web', 'frontend') })).toBe('static web - api');
    expect(find({ ...root, ...web, 'jobs/service.json': part('j', 'worker'), 'jobs/package.json': json({ scripts: { start: 'x' } }) })).toBe('static web - jobs');
  });

  const start = json({ scripts: { start: 'x' } });
  const site = (dir) => ({ [`${dir}/package.json`]: json({ scripts: { build: 'vite build' } }), [`${dir}/index.html`]: '' });

  test('finds one app in a folder with a usual name, with or without a root package.json (ADR 0039)', () => {
    expect(find(site('frontend'))).toBe('static frontend');
    expect(find({ 'package.json': json({ workspaces: ['apps/*'] }), 'apps/web/package.json': start })).toBe('node apps/web');
    expect(find({ ...site('client'), 'server/package.json': start })).toBe('several client,server');
    // Half an app: the other half is a server Ship cannot start.
    expect(find({ ...site('frontend'), 'backend/requirements.txt': '' })).toBe('several frontend,backend');
    expect(find({ ...site('frontend'), 'go.mod': '' })).toBe('several frontend,.');
    expect(find({ ...site('frontend'), Dockerfile: '' })).toBe('static frontend');
    // What was found before is still found first.
    expect(find({ 'package.json': start, ...site('frontend') })).toBe('node .');
    expect(find({ 'package.json': '{}', 'services/main/api/package.json': start, ...site('frontend') })).toBe('node services/main/api');
    expect(find({ 'apps/a$(id)/package.json': start })).toBe('none');
  });

  test('plain pages are found last, and never for half an app (ADR 0038)', () => {
    expect(find({ 'index.html': '<h1>hi</h1>' })).toBe('html .');
    expect(find({ 'README.md': '', 'docs/index.html': '' })).toBe('html docs');
    expect(find({ 'index.html': '', 'package.json': json({ devDependencies: { prettier: '3' } }) })).toBe('html .');
    // With a build, public/ is what goes into it, not what comes out.
    expect(find({ 'package.json': json({ scripts: { build: 'x' } }), 'public/index.html': '' })).toBe('none');
    // The source of an app nobody told how to build.
    expect(find({ 'index.html': '<script type="module" src="/src/main.tsx"></script>', 'package.json': '{}' })).toBe('none');
    for (const [server, kind] of [['requirements.txt', 'noserver . python'], ['go.mod', 'noserver . go'], ['Dockerfile', 'dockerfile .'], ['Gemfile', 'none']]) expect(find({ 'index.html': '', [server]: '' })).toBe(kind);
    expect(find({ 'index.html': '', 'backend/package.json': '{}' })).toBe('none');
    expect(find({ 'index.html': '', 'backend/go.mod': '' })).toBe('noserver backend go');
    // A server without a start script.
    expect(find({ 'package.json': json({ dependencies: { express: '5' }, scripts: { dev: 'x' } }), 'public/index.html': '' })).toBe('none');
  });

  // One line of the build script, run on a real folder.
  const runLine = (files, line) => {
    const dir = mkdtempSync(join(tmpdir(), 'ship-line-'));
    for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, name)), { recursive: true }); writeFileSync(join(dir, name), text); }
    const out = execFileSync('sh', ['-c', line], { cwd: dir }).toString().trim();
    rmSync(dir, { recursive: true });
    return out;
  };

  test('the Node version is the highest one the root or a part asks for', () => {
    const need = nodeBuildScript(null, 'frontend').split('\n').find((l) => l.startsWith('NEED='));
    const engines = (node) => json({ engines: { node } });
    expect(runLine({ 'frontend/package.json': engines('>=24') }, `${need}; echo $NEED`)).toBe('24');
    expect(runLine({ 'package.json': engines('^26.1'), 'frontend/package.json': engines('>=24') }, `${need}; echo $NEED`)).toBe('26');
    expect(runLine({}, `${need}; echo $NEED`)).toBe('0');
  });

  test('a pnpm-workspace.yaml with only settings is no workspace', () => {
    const line = nodeBuildScript(null, 'apps/web').split('\n').find((l) => l.includes('WORKSPACES=1'));
    expect(runLine({ 'pnpm-workspace.yaml': 'packages:\n  - apps/*\n' }, `${line}; echo "[$WORKSPACES]"`)).toBe('[1]');
    expect(runLine({ 'pnpm-workspace.yaml': 'onlyBuiltDependencies:\n  - esbuild\n' }, `${line}; echo "[$WORKSPACES]"`)).toBe('[]');
    expect(runLine({ 'package.json': json({ workspaces: ['web'] }) }, `${line}; echo "[$WORKSPACES]"`)).toBe('[1]');
  });

  test('the tool that installs comes with the pod or is installed: Node 25 has no corepack', () => {
    const lines = nodeBuildScript().split('\n');
    const have = lines.find((l) => l.includes('npm i -g $T'));
    expect(lines.indexOf(have)).toBeLessThan(lines.indexOf('echo "install with $PM"'));
    const run = (PM) => execFileSync('sh', ['-c', `sudo() { echo "sudo $*" >&2; }; command() { return 1; }; ${have}`], { env: { ...process.env, PM } }).toString().trim();
    expect(['corepack pnpm', 'corepack yarn', 'bun'].map(run)).toEqual(['install corepack', 'install corepack', 'install bun']);
  });

  test('the env of a service.json reaches the build, quoted, and never over a secret', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ship-env-'));
    writeFileSync(join(dir, 'service.json'), part('a', 'backend', { env: { SCHEMA: "it's $(id)", TAKEN: 'repo', 'BAD;id': 'x', N: 3 } }));
    const run = () => execFileSync('sh', ['-c', `${serviceEnv(dir)}; printf '%s|%s|%s' "$SCHEMA" "$TAKEN" "$N"`], { env: { ...process.env, TAKEN: 'secret' } }).toString();
    expect(run()).toBe("it's $(id)|secret|3");
    writeFileSync(join(dir, 'service.json'), part('w', 'frontend', { env: { SCHEMA: 'x' } }));
    expect(run()).toBe('|secret|');
    rmSync(dir, { recursive: true });
  });

  test('a database is not started for a name that only the files Flisk writes mention', () => {
    const line = nodeBuildScript().split('\n').find((l) => l.startsWith('if [ -z "$DATABASE_URL" ]'));
    for (const d of ['.agents', '.claude', '.flisk', 'shared-platform-engineering']) expect(line).toContain(`--exclude-dir=${d}`);
  });

  test('an app in a folder is built there and started there', () => {
    expect(nodeBuildScript(null, 'services/main/api')).toContain('cd "$HOME/app/services/main/api"');
    expect(nodeStartCommand('services/main/api')).toContain('cd "services/main/api" && (PORT=3000');
  });
});
