// Private repositories (ADR 0045). Ship reads them as its own GitHub App, which can only read, in the repositories people picked.
// Nothing is stored: every read makes a key for one repository that GitHub ends after an hour. The key stays in this Worker. A machine
// clones through sourceRoute with a key of ours that works for one running deployment.
// This is the only file that knows where the right to read comes from.
import { SignJWT } from 'jose';
import { readRepo } from './repo.js';
import { LOGIN } from './session.js';
import { deploymentToken, same } from './static-site.js';

const API = 'https://api.github.com';
const WAIT_MS = 5000;
// As long as Ship waits for the clone on the machine (src/deploy.js).
const CLONE_MS = 120_000;
const MAX_ASK = 1024 * 1024;
const MAY_PUBLISH = ['admin', 'write'];

const SLUG = /^[a-z0-9-]{1,100}$/;
// Off until all three are there: then nothing here runs, and Ship is for public repositories.
export const privateReady = (env) => Boolean(env.GITHUB_READ_APP_ID && env.GITHUB_READ_APP_KEY && SLUG.test(env.GITHUB_READ_APP_SLUG || ''));
export const pickUrl = (env) => `https://github.com/apps/${env.GITHUB_READ_APP_SLUG}/installations/new`;

// GitHub hands out a PKCS#1 key ("BEGIN RSA PRIVATE KEY") and WebCrypto reads PKCS#8 only, which is the same key with a header.
const der = (tag, ...parts) => {
  const body = parts.flatMap((p) => [...p]);
  const size = body.length < 128 ? [body.length] : body.length < 256 ? [0x81, body.length] : [0x82, body.length >> 8, body.length & 255];
  return [tag, ...size, ...body];
};
const RSA = [0x02, 0x01, 0x00, 0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
function appKey(pem) {
  const raw = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\\n|\s/g, '')), (c) => c.charCodeAt(0));
  const pkcs8 = pem.includes('BEGIN RSA') ? Uint8Array.from(der(0x30, RSA, der(0x04, raw))) : raw;
  return crypto.subtle.importKey('pkcs8', pkcs8, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
}
// A minute back, because GitHub refuses a key from the future.
async function appToken(env, now = Math.floor(Date.now() / 1000)) {
  return new SignJWT({}).setProtectedHeader({ alg: 'RS256' }).setIssuer(String(env.GITHUB_READ_APP_ID)).setIssuedAt(now - 60).setExpirationTime(now + 300).sign(await appKey(env.GITHUB_READ_APP_KEY));
}

const NO = [301, 302, 307, 308, 403, 404, 422];
// null is a clear no. A limit or an outage throws, so it is never told to a person as "not allowed".
async function ask(fetchImpl, path, token, body) {
  const res = await fetchImpl(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'flisk-ship', ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body && JSON.stringify(body),
    redirect: 'manual',
    signal: AbortSignal.timeout(WAIT_MS),
  });
  if (res.ok) return res.json();
  await res.body?.cancel();
  const limited = res.headers.get('x-ratelimit-remaining') === '0' || res.headers.has('retry-after');
  if (NO.includes(res.status) && !limited) return null;
  throw new Error(`GitHub answered ${res.status}`);
}

// A key that reads this one repository, or null: not there, not picked for Ship, or not the person's to publish. Why is not said, so
// Ship tells nobody that a private repository exists. A login can pass to someone else, so the GitHub id must match too (ADR 0032).
async function repoKey(env, { owner, repo, user_id: id }, login, fetchImpl) {
  if (!id || !LOGIN.test(login || '')) return null;
  const at = await ask(fetchImpl, `/repos/${owner}/${repo}/installation`, await appToken(env));
  if (!at?.id || at.suspended_at) return null;
  const made = await ask(fetchImpl, `/app/installations/${Number(at.id)}/access_tokens`, await appToken(env), { repositories: [repo], permissions: { contents: 'read', metadata: 'read' } });
  if (!made?.token) return null;
  const may = await ask(fetchImpl, `/repos/${owner}/${repo}/collaborators/${login}/permission`, made.token);
  return may?.user?.id === id && MAY_PUBLISH.includes(may.permission) ? made.token : null;
}

const basic = (key) => `Basic ${btoa(`x-access-token:${key}`)}`;

// What Ship can read of a project's repository, for its owner: as readRepo, and 'private' when only the app may read it.
// Without an account first, so a public repository costs what it always did. `hidden` comes with an 'unknown' that is about the app.
export async function readRepoFor(env, project, login, fetchImpl = fetch) {
  const { owner, repo } = project;
  const open = await readRepo(owner, repo, fetchImpl);
  if (open.state !== 'hidden' || !privateReady(env) || project.target === 'sevalla') return open;
  try {
    const key = await repoKey(env, project, login, fetchImpl);
    if (!key) return open;
    const read = await readRepo(owner, repo, fetchImpl, basic(key));
    return read.state === 'public' ? { ...read, state: 'private' } : read;
  } catch (e) {
    console.error(JSON.stringify({ private_repo: e?.message }));
    return { state: 'unknown', sha: null, hidden: true };
  }
}

// Why a deploy of this repository could only fail, or null: { error, install }, install being the page where the person picks what Ship
// may read. Asked before a machine is started.
export const repoProblem = async (env, project, login, fetchImpl) => problemOf(env, project, (await readRepoFor(env, project, login, fetchImpl)).state);
function problemOf(env, project, state) {
  const name = `${project.owner}/${project.repo}`;
  if (state === 'empty') return { error: `${name} has no commits yet. Push your code to GitHub first.` };
  if (state !== 'hidden') return null;
  if (!privateReady(env) || project.target === 'sevalla') return { error: `GitHub does not show ${name} to the public. Check the name, or make the repository public: Ship cannot read a private one${project.target === 'sevalla' && privateReady(env) ? ' for Sevalla' : ''}.` };
  return { error: `Ship cannot read ${name}. Check the name. If it is private, let Ship read it on GitHub.`, install: pickUrl(env) };
}

// Where the machine clones a private repository from: { url, header }, or null for a public one, which it clones from GitHub.
export async function privateSource(env, project, login, { origin, deploymentId, fetchImpl }) {
  if (!privateReady(env) || !env.SESSION_SECRET) return null;
  const { state, hidden } = await readRepoFor(env, project, login, fetchImpl);
  const problem = hidden ? { error: 'GitHub did not answer, try again' } : problemOf(env, project, state);
  if (problem) throw new Error(problem.error);
  if (state !== 'private') return null;
  return { url: `${origin}/api/source/${deploymentId}/${project.owner}/${project.repo}.git`, header: `Authorization: Bearer ${await deploymentToken(env, 'source', deploymentId)}` };
}

const refuse = (status, text) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
const PATH = /^\/api\/source\/([0-9a-f]{16})\/([^/]+)\/([^/]+)\.git\/(info\/refs|git-upload-pack)$/;

// The two calls of a clone, passed on to GitHub with the key for this repository. Nothing else of git gets through, and no push.
export async function sourceRoute(env, request, url, fetchImpl = fetch) {
  const m = PATH.exec(url.pathname);
  if (!m || !privateReady(env)) return refuse(404, 'not found');
  const [, id, owner, repo, call] = m;
  const given = /^Bearer (\S+)$/.exec(request.headers.get('authorization') || '')?.[1] || '';
  if (!env.SESSION_SECRET || !same(given, await deploymentToken(env, 'source', id))) return refuse(403, 'not allowed');
  const refs = call === 'info/refs';
  if (request.method !== (refs ? 'GET' : 'POST') || (refs && url.search !== '?service=git-upload-pack')) return refuse(403, 'only a clone is possible here');
  const project = await env.DB.prepare(`SELECT p.owner, p.repo, p.user_login, p.user_id FROM deployments d JOIN projects p ON p.id = d.project_id
    WHERE d.id = ? AND d.status = 'running' AND p.owner = ? AND p.repo = ?`).bind(id, owner, repo).first();
  if (!project) return refuse(403, 'this deployment is not running');
  const body = refs ? undefined : await request.arrayBuffer();
  if (body?.byteLength > MAX_ASK) return refuse(413, 'too large');

  let res;
  try {
    const key = await repoKey(env, project, project.user_login, fetchImpl);
    if (!key) return refuse(403, 'Ship may not read this repository any more');
    const headers = { authorization: basic(key), 'user-agent': 'git/flisk-ship' };
    for (const h of ['accept', 'content-type', 'content-encoding', 'git-protocol']) if (request.headers.get(h)) headers[h] = request.headers.get(h);
    res = await fetchImpl(`https://github.com/${owner}/${repo}.git/${call}${url.search}`, { method: request.method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(CLONE_MS) });
  } catch {
    return refuse(502, 'GitHub did not answer');
  }
  if (!res.ok) return refuse(502, `GitHub answered ${res.status}`);
  return new Response(res.body, { headers: { 'content-type': res.headers.get('content-type') || 'application/octet-stream', 'cache-control': 'no-store' } });
}
