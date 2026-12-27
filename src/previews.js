// Previews of pull requests: pr-<number>--<name>.flisk.sh (ADR 0050). GitHub builds the pages, a job there sends them here, and Ship keeps
// them until the pull request closes. The job proves who it is with the token GitHub signs for it, so there is no key to keep.
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { renderSVG } from 'uqr';
import { slugFor } from './domain.js';
import { MAX_READ } from './plain-site.js';

const ISSUER = 'https://token.actions.githubusercontent.com';
export const AUDIENCE = 'https://ship.flisk.si';
// The one workflow that may send. It is started by `workflow_run`, so GitHub takes it from the default branch and not from the pull request.
const WORKFLOW = '.github/workflows/preview-comment.yml';
// The address of the preview as a QR code, for the comment on the pull request. No page of a site can take this name: it starts with a dot,
// and /_ship/ does not work here because Cloudflare answers it with Ship's own files before the Worker runs.
export const QR_PATH = '/.ship/qr.svg';
const LABEL = /^pr-([1-9][0-9]{0,8})--([a-z0-9-]+)$/;

const github = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks`));
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const text = (body, status) => new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });

// [{ id, repo, slug }] from PREVIEW_REPOS.
export const previewRepos = (env) => String(env.PREVIEW_REPOS || '').split(',').map((s) => /^\s*(\d+):([\w.-]+)\/([\w.-]+)\s*$/.exec(s)).filter(Boolean)
  .map(([, id, owner, name]) => ({ id, repo: `${owner}/${name}`, slug: slugFor(owner, name) }));

// The repository a job may send for, or null. The id counts: a name can pass to someone else.
export async function repoOfJob(env, request, keys = github) {
  const jwt = /^Bearer (\S+)$/.exec(request.headers.get('authorization') || '')?.[1];
  if (!jwt) return null;
  let c;
  try {
    ({ payload: c } = await jwtVerify(jwt, keys, { issuer: ISSUER, audience: AUDIENCE, algorithms: ['RS256'], requiredClaims: ['exp', 'nbf'], clockTolerance: 5 }));
  } catch { return null; }
  if (c.event_name !== 'workflow_run' || c.repository_visibility !== 'public') return null;
  if (c.workflow_ref !== `${c.repository}/${WORKFLOW}@${c.ref}`) return null;
  return previewRepos(env).find((r) => r.id === String(c.repository_id)) ?? null;
}

const siteOf = (env, label) => env.PREVIEW_SITE.get(env.PREVIEW_SITE.idFromName(label));
const ask = async (env, what, body) => (await env.PREVIEW_LIST.get(env.PREVIEW_LIST.idFromName('list')).fetch(`https://list/${what}`, { method: 'POST', body: JSON.stringify(body) })).json();

// POST /api/previews?pull=<number>   the pages, as one tar.gz made with `tar -C <folder> .`   -> { url, files }
// DELETE /api/previews?pull=<number>  the pull request closed
export async function previewRoute(env, request, keys) {
  try {
    return await previewCall(env, request, keys);
  } catch (err) {
    // Also when the account's Durable Objects are stopped until midnight UTC, because their free rows of the day are used up.
    console.error(`previews: ${err?.message || err}`);
    return json({ error: 'previews cannot be stored right now, try again later' }, 503);
  }
}

async function previewCall(env, request, keys) {
  if (!['POST', 'DELETE'].includes(request.method)) return json({ error: 'not found' }, 404);
  const from = await repoOfJob(env, request, keys);
  if (!from) return json({ error: 'this job may not send previews' }, 401);
  const pull = new URL(request.url).searchParams.get('pull') ?? '', label = `pr-${pull}--${from.slug}`;
  if (!/^[1-9][0-9]{0,8}$/.test(pull)) return json({ error: 'pull is not the number of a pull request' }, 400);
  if (request.method === 'DELETE') {
    await siteOf(env, label).fetch('https://site/', { method: 'DELETE' });
    await ask(env, 'drop', { label });
    return json({ ok: true });
  }
  if (!request.body) return json({ error: 'no pages were sent' }, 400);
  if (Number(request.headers.get('content-length')) > MAX_READ) return json({ error: 'the site is too large' }, 413);
  const place = await ask(env, 'reserve', { label, repo: from.id });
  if (place.error) return json({ error: place.error }, 429);
  const res = await siteOf(env, label).fetch('https://site/', { method: 'PUT', body: request.body }).catch(() => json({ error: 'the pages could not be stored' }, 503));
  const out = await res.json();
  await ask(env, 'settle', { label, ...(res.ok ? { bytes: out.bytes } : { before: place.before }) });
  return res.ok ? json({ url: `https://${label}.flisk.sh`, files: out.files }, 201) : json(out, res.status);
}

// A visit to a preview. Only listed repositories are looked up, so a made-up name costs no object.
export async function servePreview(env, request, label) {
  const [, , slug] = LABEL.exec(label) || [];
  if (!slug || !previewRepos(env).some((r) => r.slug === slug)) return text('No preview has this name.', 404);
  if (!['GET', 'HEAD'].includes(request.method)) return text('A preview can only be read.', 405);
  // Drawn from the name alone, so it costs no storage.
  if (new URL(request.url).pathname === QR_PATH) return new Response(request.method === 'HEAD' ? null : renderSVG(`https://${label}.flisk.sh`, { border: 4 }), { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff' } });
  return siteOf(env, label).fetch(`https://site${new URL(request.url).pathname}`, { method: request.method }).catch(() => text('This preview does not answer right now.', 503));
}
