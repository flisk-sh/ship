// GitHub as Ship's app sees it: octo/secret is private and holds one commit. The git part is git's own server, over a real repository.
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { jwtVerify } from 'jose';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
export const appEnv = { GITHUB_READ_APP_ID: '4242', GITHUB_READ_APP_SLUG: 'flisk-ship', GITHUB_READ_APP_KEY: privateKey.export({ type: 'pkcs1', format: 'pem' }) };
export const pkcs8Key = privateKey.export({ type: 'pkcs8', format: 'pem' });
export const folders = []; // made here, for the test to delete
export const REPO_KEY = 'ghs_only_for_this_test';

const GIT = '/usr/bin/git';
const ONE_FILE = { 'package.json': '{}' };
const git = (cwd, ...args) => {
  const r = spawnSync(GIT, ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], { cwd, encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr);
  return r.stdout.trim();
};
function repository(files) {
  const root = mkdtempSync(join(tmpdir(), 'ship-github-'));
  folders.push(root);
  const work = join(root, 'octo/secret.git');
  mkdirSync(work, { recursive: true });
  git(work, 'init', '-q', '-b', 'main');
  for (const [name, text] of Object.entries(files)) writeFileSync(join(work, name), text);
  git(work, 'add', '-A');
  git(work, 'commit', '-qm', 'first');
  return { root, sha: git(work, 'rev-parse', 'HEAD') };
}

// git http-backend is a CGI program: the request goes in as variables, the answer comes out as headers and a body.
function backend(root, url, init) {
  const r = spawnSync(GIT, ['http-backend'], {
    input: Buffer.from(init.body ?? ''), maxBuffer: 1e8,
    env: {
      PATH: '/usr/bin:/bin', GIT_PROJECT_ROOT: root, GIT_HTTP_EXPORT_ALL: '1', PATH_INFO: `${url.pathname.replace(/\.git\//, '.git/.git/')}`, QUERY_STRING: url.search.slice(1),
      REQUEST_METHOD: init.method || 'GET', CONTENT_TYPE: init.headers['content-type'] || '', HTTP_CONTENT_ENCODING: init.headers['content-encoding'] || '', GIT_PROTOCOL: init.headers['git-protocol'] || '',
    },
  });
  const end = r.stdout.indexOf('\r\n\r\n');
  const head = Object.fromEntries(r.stdout.subarray(0, end).toString().split('\r\n').map((l) => l.split(': ')));
  return new Response(r.stdout.subarray(end + 4), { status: Number.parseInt(head.Status || '200', 10), headers: { 'content-type': head['Content-Type'] } });
}

/** `state` may be changed by a test: what the person may do, whether the repository is picked, and whether GitHub works. */
export function privateGithub(files = ONE_FILE) {
  const { root, sha } = repository(files);
  const state = { picked: true, suspended: null, permission: 'write', id: 7, limited: false };
  const calls = [];
  const fetchImpl = async (address, init = {}) => {
    const url = new URL(address);
    calls.push(`${init.method || 'GET'} ${url.host}${url.pathname}`);
    const auth = init.headers?.authorization;
    const gone = () => Response.json({ message: 'Not Found' }, { status: 404 });
    if (url.host === 'github.com') {
      if (!url.pathname.startsWith('/octo/secret.git/') || auth !== `Basic ${btoa(`x-access-token:${REPO_KEY}`)}`) return new Response('no', { status: 401 });
      return backend(root, url, init);
    }
    if (state.limited) return Response.json({}, { status: 403, headers: { 'x-ratelimit-remaining': '0' } });
    if (url.pathname.endsWith('/permission')) {
      if (auth !== `Bearer ${REPO_KEY}`) return Response.json({}, { status: 401 });
      return Response.json({ permission: state.permission, user: { login: 'octo', id: state.id } });
    }
    const { payload } = await jwtVerify(auth.slice(7), publicKey, { algorithms: ['RS256'] });
    if (payload.iss !== '4242' || payload.exp - payload.iat > 600) return Response.json({}, { status: 401 });
    if (url.pathname === '/repos/octo/secret/installation') return state.picked ? Response.json({ id: 99, suspended_at: state.suspended }) : gone();
    if (url.pathname === '/app/installations/99/access_tokens') {
      state.asked = JSON.parse(init.body);
      return Response.json({ token: REPO_KEY }, { status: 201 });
    }
    return gone();
  };
  return { fetchImpl, state, calls, sha, root };
}
