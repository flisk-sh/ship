// Apps from private repositories (ADR 0045), against git's own server and a real `git clone`.
import { afterAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deployStep } from '../src/deploy-steps.js';
import { deploy } from '../src/deploy.js';
import { handle } from '../src/index.js';
import { ASSETS } from './local-ship.js';
import { privateReady, privateSource, readRepoFor, repoProblem } from '../src/private-repo.js';
import { deploymentToken, uploadToken } from '../src/static-site.js';
import { checkPushes } from '../src/watch.js';
import { fakeD1 } from './d1.js';
import { fakeFleet } from './fleet-fake.js';
import { REPO_KEY, appEnv, folders, pkcs8Key, privateGithub } from './private-github.js';

afterAll(() => folders.forEach((f) => rmSync(f, { recursive: true, force: true })));
const DEP = 'd'.repeat(16);
const secret = { id: 'p1', owner: 'octo', repo: 'secret', user_id: 7 };
const envOf = () => {
  const env = { DB: fakeD1(), SESSION_SECRET: 'x'.repeat(40), ...appEnv };
  env.DB.raw.run("INSERT INTO projects (id, owner, repo, user_login, user_id, slug, created_at) VALUES ('p1', 'octo', 'secret', 'octo', 7, 'secret-octo', '2026-01-01')");
  env.DB.raw.run(`INSERT INTO deployments (id, project_id, status, log, created_at) VALUES ('${DEP}', 'p1', 'running', '', '2026-01-02')`);
  return env;
};

describe('what Ship may read', () => {
  test('the owner of a picked repository, with a key for that repository that only reads', async () => {
    const gh = privateGithub();
    expect(await readRepoFor(appEnv, secret, 'octo', gh.fetchImpl)).toEqual({ state: 'private', sha: gh.sha });
    expect(gh.state.asked).toEqual({ repositories: ['secret'], permissions: { contents: 'read', metadata: 'read' } });
    expect(await repoProblem(appEnv, secret, 'octo', gh.fetchImpl)).toBeNull();
    // The other form of the same key, and one pasted on a single line.
    for (const key of [pkcs8Key, appEnv.GITHUB_READ_APP_KEY.replace(/\n/g, '\\n')]) expect((await readRepoFor({ ...appEnv, GITHUB_READ_APP_KEY: key }, secret, 'octo', gh.fetchImpl)).state).toBe('private');
  });

  test('every other case gets the same answer as a repository that does not exist', async () => {
    const words = async (change, project = secret, login = 'octo') => {
      const gh = privateGithub();
      Object.assign(gh.state, change);
      return repoProblem(appEnv, project, login, gh.fetchImpl);
    };
    const no = { error: 'Ship cannot read octo/secret. Check the name. If it is private, let Ship read it on GitHub.', install: 'https://github.com/apps/flisk-ship/installations/new' };
    expect(await words({ picked: false })).toEqual(no);
    expect(await words({ suspended: '2026-01-01' })).toEqual(no);
    for (const permission of ['read', 'none']) expect(await words({ permission })).toEqual(no);
    // The login belongs to another account now.
    expect(await words({ id: 8 })).toEqual(no);
    // A call that does not say who the person is, by id.
    expect(await words({}, { ...secret, user_id: null })).toEqual(no);
    expect(await words({}, secret, '../../user')).toEqual(no);
  });

  test('a limit at GitHub is not told as "not allowed"', async () => {
    const gh = privateGithub();
    gh.state.limited = true;
    expect(await repoProblem(appEnv, secret, 'octo', gh.fetchImpl)).toBeNull();
    await expect(privateSource({ ...appEnv, SESSION_SECRET: 'x' }, secret, 'octo', { origin: 'https://ship.test', deploymentId: DEP, fetchImpl: gh.fetchImpl })).rejects.toThrow('GitHub did not answer');
  });

  test('without the app nothing changes, and Sevalla stays public only', async () => {
    const gh = privateGithub();
    for (const name of Object.keys(appEnv)) expect(privateReady({ ...appEnv, [name]: undefined })).toBe(false);
    expect((await repoProblem({}, secret, 'octo', gh.fetchImpl)).error).toContain('Ship cannot read a private one.');
    expect((await repoProblem(appEnv, { ...secret, target: 'sevalla' }, 'octo', gh.fetchImpl)).error).toContain('cannot read a private one for Sevalla.');
    expect(gh.calls.filter((c) => c.includes('api.github.com'))).toEqual([]);
  });
});

describe('the clone', () => {
  const ask = (env, gh, path, { token, method = 'GET', body } = {}) => handle(new Request(`https://ship.test/api/source/${path}`, { method, body, headers: token ? { authorization: `Bearer ${token}` } : {} }), env, { githubFetch: gh.fetchImpl });

  test('passes on a clone of this deployment only, while it runs, and never a push', async () => {
    const env = envOf(), gh = privateGithub(), token = await deploymentToken(env, 'source', DEP);
    const refs = `${DEP}/octo/secret.git/info/refs?service=git-upload-pack`;
    const good = await ask(env, gh, refs, { token });
    expect(good.status).toBe(200);
    expect(await good.text()).toContain(gh.sha);
    for (const [path, how] of [
      [refs, {}],
      [refs, { token: 'x'.repeat(64) }],
      [refs, { token: await uploadToken(env, DEP) }],
      [refs.replace(DEP, 'e'.repeat(16)), { token }],
      [refs.replace('secret', 'other'), { token }],
      [refs.replace('upload', 'receive'), { token }],
      [`${refs}&service=git-receive-pack`, { token }],
      [refs, { token, method: 'POST', body: 'x' }],
    ]) expect((await ask(env, gh, path, how)).status).toBe(403);
    expect((await ask(env, gh, `${DEP}/octo/secret.git/git-receive-pack`, { token, method: 'POST', body: 'x' })).status).toBe(404);
    // Taken back on GitHub in between.
    gh.state.picked = false;
    expect((await ask(env, gh, refs, { token })).status).toBe(403);
    gh.state.picked = true;
    env.DB.raw.run("UPDATE deployments SET status = 'live'");
    expect((await ask(env, gh, refs, { token })).status).toBe(403);
  });

  test('a machine gets the code and its commit, and no key stays on it or in the log', async () => {
    const env = envOf(), gh = privateGithub({ 'package.json': '{"name":"secret"}' });
    const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => handle(req, env, { githubFetch: gh.fetchImpl }) });
    const home = mkdtempSync(join(tmpdir(), 'ship-machine-'));
    folders.push(home);
    const commands = [], files = [];
    const sh = async (command) => {
      commands.push(command);
      const p = Bun.spawn(['sh', '-c', command], { env: { PATH: process.env.PATH, HOME: home, GIT_CONFIG_NOSYSTEM: '1' }, stdout: 'pipe', stderr: 'pipe' });
      const [stdout, stderr] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
      return { data: { stdout, stderr, exitCode: await p.exited } };
    };
    const fleet = {
      start: async () => ({ data: { id: 'pod1' } }),
      run: (_, command) => (/git clone|ship-clone/.test(command) ? sh(command) : { data: { stdout: '', stderr: '', exitCode: 0 } }),
      write: async (_, path, text) => { files.push(text); writeFileSync(path.replace('~', home), text); return { data: {} }; },
      share: async () => ({ data: { url: 'https://pod1.example.test' } }), stop: async () => ({ status: 200 }),
    };
    try {
      await deploy({ ...secret, slug: null }, {
        db: env.DB, fleet, deploymentId: DEP, sleep: async () => {}, maxPolls: 1,
        source: () => privateSource(env, secret, 'octo', { origin: `http://127.0.0.1:${server.port}`, deploymentId: DEP, fetchImpl: gh.fetchImpl }),
      }).catch(() => {});
      const row = env.DB.raw.query('SELECT sha, log FROM deployments').get();
      expect(row.log).not.toContain('clone failed');
      expect(row.sha).toBe(gh.sha);
      expect(readFileSync(join(home, 'app/package.json'), 'utf8')).toBe('{"name":"secret"}');
      const token = await deploymentToken(env, 'source', DEP);
      expect(files[0]).toContain(token);
      expect(existsSync(join(home, '.ship-clone'))).toBe(false);
      const left = spawnSync('grep', ['-rlE', `${token}|${REPO_KEY}`, home], { encoding: 'utf8' });
      expect(left.stdout).toBe('');
      for (const said of [commands.join('\n'), row.log, files.join('\n').replaceAll(token, '')]) expect(said).not.toMatch(new RegExp(`${token}|${REPO_KEY}`));
      expect(readFileSync(join(home, 'app/.git/config'), 'utf8')).toContain('https://github.com/octo/secret.git');
    } finally {
      server.stop(true);
    }
  }, 30000);

  test('a key file that cannot be written is a failure to get the code, not to build it', async () => {
    const env = envOf(), fleet = fakeFleet({ run: (_, cmd) => ({ status: 200, data: { stdout: '', exitCode: /chmod/.test(cmd) ? 1 : 0 }, error: null }) });
    await deploy(secret, { db: env.DB, fleet, deploymentId: DEP, source: async () => ({ url: 'https://ship.test/x.git', header: 'x' }) }).catch(() => {});
    expect(deployStep(env.DB.raw.query('SELECT log FROM deployments').get().log)).toBe(1);
  });

  test('no machine is started for a repository that was taken back', async () => {
    const env = envOf(), gh = privateGithub(), fleet = fakeFleet();
    gh.state.picked = false;
    await expect(deploy(secret, { db: env.DB, fleet, deploymentId: DEP, source: () => privateSource(env, secret, 'octo', { origin: 'https://ship.test', deploymentId: DEP, fetchImpl: gh.fetchImpl }) })).rejects.toThrow('Ship cannot read octo/secret');
    expect(fleet.calls).toEqual([]);
  });

  test('a page at the top of a private repo is refused, one in public/ is not', async () => {
    const run = async (kind, from) => {
      const env = envOf();
      const fleet = fakeFleet({ run: (_, cmd) => ({ status: 200, data: { stdout: /_config\.yml/.test(cmd) ? kind : /http_code/.test(cmd) ? '200' : '', exitCode: 0 }, error: null }) });
      await deploy(secret, { db: env.DB, fleet, deploymentId: DEP, sleep: async () => {}, maxPolls: 1, source: async () => from }).catch(() => {});
      return env.DB.raw.query('SELECT status, log FROM deployments').get();
    };
    const from = { url: 'https://ship.test/x.git', header: 'Authorization: Bearer x' };
    expect((await run('html .', from)).log).toContain('error: this repo is private and its page is at the top');
    expect((await run('html public', from)).status).toBe('live');
    expect((await run('html .', null)).status).toBe('live');
  });
});

test('a push to a private repository deploys it, and one run stays under the limit of requests', async () => {
  const env = envOf(), gh = privateGithub(), jobs = [];
  env.DB.raw.run("UPDATE deployments SET status = 'live', sha = ?", ['a'.repeat(40)]);
  const check = () => checkPushes(env, { fetchImpl: gh.fetchImpl, startJob: async (p) => jobs.push(p) });
  await check();
  expect(jobs).toHaveLength(1);
  for (let i = 0; i < 20; i++) {
    env.DB.raw.run(`INSERT INTO projects (id, owner, repo, user_login, user_id, slug, created_at) VALUES ('q${i}', 'octo', 'secret', 'octo', 7, 's${i}', '2026-01-01')`);
    env.DB.raw.run(`INSERT INTO deployments (id, project_id, status, sha, created_at) VALUES ('q${i}', 'q${i}', 'live', '${gh.sha}', '2026-01-02')`);
  }
  gh.calls.length = 0;
  await check();
  expect(gh.calls.length).toBeLessThanOrEqual(40);
  // The rest is first in line for the next run.
  await check();
  await check();
  expect(env.DB.raw.query("SELECT COUNT(*) AS n FROM projects WHERE checked_at IS NULL").get().n).toBe(0);
});

test('the start page says what is true on this copy of Ship', async () => {
  const page = async (env) => (await handle(new Request('https://ship.test/'), { ASSETS, SESSION_SECRET: 'x'.repeat(40), ...env })).text();
  expect(await page({})).toContain('Ship builds a public GitHub repo');
  expect(await page({})).not.toContain('data-private');
  expect(await page(appEnv)).toContain('<html lang="en" data-private="yes">');
  expect(await page(appEnv)).not.toContain('public GitHub repo');
});
