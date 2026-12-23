// Public GitHub reads for deployed apps, without handing them a GitHub token.
// The Worker holds GITHUB_TOKEN (a public-read token that flisk-sh/secrets copies here). A deployed app gets
// GITHUB_API_URL=https://ship.flisk.si/gh/<project id> and, as its GITHUB_TOKEN, a key made for that project.
// The real token never reaches a pod, so code in a deployed repo cannot read it, and a key opens only its own path.
const enc = new TextEncoder();
const GITHUB = 'https://api.github.com';
export const KEY_PREFIX = 'ship_gh_';
const ID = /^[0-9a-f]{16}$/;
// Request headers GitHub needs; everything else (cookies, the app's own Authorization) stays behind.
const PASS_IN = ['accept', 'content-type', 'x-github-api-version', 'if-none-match'];
const PASS_OUT = ['content-type', 'etag', 'x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset', 'x-ratelimit-resource'];

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function hmac(env, data) {
  if (!env.SECRETS_KEY || env.SECRETS_KEY.length < 32) throw new Error('SECRETS_KEY is not set');
  const key = await crypto.subtle.importKey('raw', enc.encode(env.SECRETS_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, enc.encode(data));
}

// The key one project's app sends as its GitHub token. Derived, not stored: nothing to save or look up.
// A key cannot be changed by itself, being derived. An app whose key was seen is listed here and gets another one; its old key
// stops working at once, and the app has the new one after its next deploy.
const REISSUED = new Set(['0c3d18285d726383']); // 2026-12-23: the old key was in Fleet's usage log
export async function proxyKey(env, projectId) {
  return KEY_PREFIX + b64url(await hmac(env, `github-proxy:${REISSUED.has(projectId) ? '2:' : ''}${projectId}`));
}

export const proxyBase = (origin, projectId) => `${String(origin).replace(/\/$/, '')}/gh/${projectId}`;

const same = (a, b) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

const answer = (status, error) => new Response(JSON.stringify({ message: error }), { status, headers: { 'content-type': 'application/json' } });

// A mutation is refused even though a public-read token could not run one: this route only reads.
const isMutation = (body) => {
  try {
    return /^\s*mutation\b/i.test(String(JSON.parse(body)?.query ?? '').replace(/^\s*(#[^\n]*\n\s*)*/, ''));
  } catch {
    return true;
  }
};

// /gh/<project id>/<GitHub API path>: GET any path, or POST /graphql with a query. Returns null for other paths.
export async function githubProxy(env, request, url, fetchImpl = fetch) {
  const m = /^\/gh\/([^/]+)(\/.*)?$/.exec(url.pathname);
  if (!m) return null;
  const [, projectId, rest = '/'] = m;
  if (!ID.test(projectId)) return answer(404, 'Not Found');
  const auth = request.headers.get('authorization') || '';
  const sent = auth.replace(/^(Bearer|token)\s+/i, '');
  if (!env.SECRETS_KEY || !sent || !same(sent, await proxyKey(env, projectId))) return answer(401, 'Bad credentials');
  // Only after the key is right, so a stranger costs no database read. A deleted app's key is worth nothing.
  if (!(await env.DB.prepare('SELECT 1 AS here FROM projects WHERE id = ?').bind(projectId).first())) return answer(401, 'Bad credentials');

  const graphql = rest === '/graphql';
  if (request.method !== 'GET' && !(request.method === 'POST' && graphql)) return answer(405, 'This proxy only reads GitHub');
  let body;
  if (request.method === 'POST') {
    body = await request.text();
    if (body.length > 64 * 1024) return answer(413, 'Query too large');
    if (isMutation(body)) return answer(403, 'This proxy only reads GitHub');
  }

  const headers = new Headers({ 'user-agent': 'flisk-ship' });
  for (const h of PASS_IN) if (request.headers.get(h)) headers.set(h, request.headers.get(h));
  if (env.GITHUB_TOKEN) headers.set('authorization', `Bearer ${env.GITHUB_TOKEN}`);
  const res = await fetchImpl(`${GITHUB}${rest}${url.search}`, { method: request.method, headers, body, redirect: 'manual' }).catch(() => null);
  if (!res) return answer(502, 'GitHub did not answer');
  const out = new Headers();
  for (const h of PASS_OUT) if (res.headers.get(h)) out.set(h, res.headers.get(h));
  // Next-page links point back here, so a client that follows them only under its own base keeps paging.
  if (res.headers.get('link')) out.set('link', res.headers.get('link').split(`${GITHUB}/`).join(`${url.origin}/gh/${projectId}/`));
  return new Response(res.body, { status: res.status, headers: out });
}
