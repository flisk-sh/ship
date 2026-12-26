// Ship's real deploy steps, with a folder on this computer in place of the pod: the commands run, npm runs, the app starts on port 3000.
import { afterAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { cloneCommand, deploy, headCommand } from '../src/deploy.js';
import { fakeD1 } from './d1.js';

const homes = [];
// The app's processes are found by their folder, as src/why-down.js does.
const stopIn = (home) => {
  for (const pid of readdirSync('/proc').filter((n) => /^\d+$/.test(n))) {
    try { if (readlinkSync(`/proc/${pid}/cwd`).startsWith(home)) process.kill(Number(pid), 'SIGKILL'); } catch { /* gone, or not ours */ }
  }
};
afterAll(() => homes.forEach((home) => rmSync(home, { recursive: true, force: true })));

async function put(files, { secrets = {}, links = {} } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'ship-pod-'));
  homes.push(home);
  const repo = join(home, 'repo');
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, name)), { recursive: true });
    writeFileSync(join(repo, name), text);
  }
  for (const [name, to] of Object.entries(links)) symlinkSync(to, join(repo, name));
  const clone = `${cloneCommand('octo', 'shop')} && ${headCommand()}`;
  const db = fakeD1();
  db.raw.run("INSERT INTO deployments (id, project_id, status, log, created_at) VALUES ('d1', 'p1', 'queued', '', 'now')");
  const said = {};
  const fleet = {
    start: async () => ({ data: { id: 'pod1' } }),
    run: async (_, command) => {
      const r = spawnSync('sh', ['-c', command === clone ? `cp -R "${repo}" "$HOME/app"` : command], { env: { PATH: process.env.PATH, HOME: home }, encoding: 'utf8', timeout: 30000 });
      return { data: { stdout: r.stdout, stderr: r.stderr, exitCode: r.status ?? 1 } };
    },
    write: async (_, path, text) => { writeFileSync(path.replace('~', home), text); return { data: {} }; },
    share: async () => {
      said.page = await fetch('http://127.0.0.1:3000/').then(async (r) => ({ status: r.status, text: await r.text() }));
      return { data: { url: 'https://pod1.example.test' } };
    },
    stop: async () => { stopIn(home); return { status: 200 }; },
  };
  await deploy({ owner: 'octo', repo: 'shop', slug: null }, { db, fleet, deploymentId: 'd1', secrets, pollMs: 300, maxPolls: 10, buildPollMs: 300 }).catch(() => {});
  stopIn(home);
  return { ...db.raw.query('SELECT status, log FROM deployments').get(), ...said, site: join(home, 'app/.ship-site') };
}
const app = (code, scripts = {}) => ({ 'package.json': JSON.stringify({ name: 'shop', scripts: { start: 'node s.js', ...scripts } }), 's.js': code });
const answers = (status, port = 'process.env.PORT') => `require('http').createServer((q, r) => { r.statusCode = ${status}; r.end('hello') }).listen(${port})`;

// /proc tells which ports an app listens on; a pod is Linux too.
describe.skipIf(!existsSync('/proc/net/tcp'))('a deploy on a local folder', () => {
  test('an API with nothing on / and an app behind a sign-in are up', async () => {
    for (const status of [404, 401]) expect(await put(app(answers(status)))).toMatchObject({ status: 'live', page: { status } });
  }, 30000);

  test('an app that crashes shows its own error, without the values of its secrets', async () => {
    const { status, log } = await put(app("throw new Error('Bad key ' + process.env.STRIPE_KEY)"), { secrets: { STRIPE_KEY: 'sk_only_for_this_test', MODE: 'key' } });
    expect(status).toBe('failed');
    expect(log).toContain('error: the app stopped while it was starting: Error: Bad key [STRIPE_KEY]\n');
    expect(log).not.toContain('sk_only_for_this_test');
  }, 30000);

  test('a secret is not left in half where the log is cut', async () => {
    const secrets = { DATABASE_URL: `postgres://app:${'p'.repeat(200)}@db/app`, PEM: '-----BEGIN KEY-----\nabcdefghijklmnop\nqrstuvwxyzabcdef\n-----END KEY-----' };
    // The end of the log starts inside the address, and only one line of the key is printed.
    const { log } = await put(app("console.error('x'.repeat(40) + process.env.DATABASE_URL); console.error(('y'.repeat(99) + '\\n').repeat(13)); throw new Error('no ' + process.env.DATABASE_URL + ' ' + process.env.PEM.split('\\n')[1])"), { secrets });
    expect(log).toContain('Error: no [DATABASE_URL] [PEM]');
    expect(log).not.toMatch(/pppp|abcdefgh/);
  }, 30000);

  test('an app on its own port is told which one it took', async () => {
    // Ports below 32768: Linux gives the ones above to any other connection, so a fixed one there is sometimes taken.
    expect((await put(app(answers(200, 23217)))).log).toContain('error: the app listens on port 23217, not on the one Ship gives it.');
  }, 30000);

  test('an app that took the right port and stays silent is not sent to look at its port', async () => {
    const { log } = await put(app("for (const p of [process.env.PORT, 23218]) require('net').createServer((c) => c.destroy()).listen(p)"));
    expect(log).toContain('error: the app did not answer on port 3000 in time');
  }, 30000);

  test('an app that answers with a server error says so', async () => {
    expect((await put(app(answers(500)))).log).toContain('error: the app runs, but answers with a server error (HTTP 500)');
  }, 30000);

  test('a failed build starts with its error, not with the end of a stack trace', async () => {
    const { log } = await put({ ...app('', { build: 'node b.js' }), 'b.js': "console.error('\\x1b[31msrc/App.tsx(3,7): error TS2304: Cannot find name foo\\x1b[0m'); for (let i = 0; i < 60; i++) console.error('    at /node_modules/a/long/path/' + i + '.js'); process.exit(2)" });
    expect(log).toContain('error: build failed: src/App.tsx(3,7): error TS2304: Cannot find name foo\n');
    expect(log).toContain('/59.js');
  }, 30000);

  test('plain pages go online as they are; hidden files and links stay behind', async () => {
    const { status, page, site } = await put({ 'index.html': '<h1>hi</h1>', 'css/a.css': 'a{}', '.env': 'KEY=1', '.well-known/x': 'x' }, { links: { outside: '/etc/hostname' } });
    expect({ status, page }).toEqual({ status: 'live', page: { status: 200, text: '<h1>hi</h1>' } });
    expect(readdirSync(site).sort((a, b) => a.localeCompare(b))).toEqual(['.well-known', 'css', 'index.html']);
  }, 30000);
});
