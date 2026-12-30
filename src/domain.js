// Every deployed site gets a name under app.flisk.si: <repo>-<login>.app.flisk.si, where login is the person who deploys it. Founder's Worker owns the
// *.app.flisk.si route, so it hands names it does not know to this Worker (a service binding), which proxies to the pod.
export const APP_HOST = 'app.flisk.si';
const HOST = /^([a-z0-9][a-z0-9-]{1,38}[a-z0-9])\.app\.flisk\.si$/;

export function slugFor(owner, repo) {
  const s = `${repo}-${owner}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');
  return s.length >= 3 ? s : `${s}-site`.slice(0, 40);
}

// The starter page of Flisk Platform (worker/starter.js there): everybody deploys that one repository, so its name would say
// nothing about theirs. Not "my-page": that is the repository the platform asks them to make next.
const STARTER = 'flisk-sh/platform';

// The name ends in the person's own login, not the repository owner's (ADR 0059): many people deploy one public repository,
// and with the owner in the name only the first of them got a clean one.
export const baseSlug = (owner, repo, login) => slugFor(login, `${owner}/${repo}`.toLowerCase() === STARTER ? 'page' : repo);

// The name for a new project. A slug already held by any other project is never reused: the public name routes to
// the newest live deploy of every project with that slug, so sharing one would let a second deploy take over the first.
export async function freeSlug(db, owner, repo, login, newSuffix) {
  const base = baseSlug(owner, repo, login);
  for (let i = 0; i < 5; i++) {
    const slug = i === 0 ? base : `${base.slice(0, 33).replace(/-+$/g, '')}-${newSuffix()}`;
    if (!(await db.prepare('SELECT 1 AS taken FROM projects WHERE slug = ? LIMIT 1').bind(slug).first())) return slug;
  }
  throw new Error('no free public name');
}

export const slugOfHost = (hostname) => HOST.exec(String(hostname || '').toLowerCase())?.[1] || null;
export const domainOf = (slug) => (slug ? `https://${slug}.${APP_HOST}` : null);

export const boxPath = (path) => path.replace(/%5B|\[/gi, '%255B').replace(/%5D|\]/gi, '%255D');

const DROP = ['host', 'cf-connecting-ip', 'cf-ray', 'cf-visitor', 'cf-ipcountry', 'x-forwarded-for', 'x-forwarded-proto', 'x-real-ip'];

// The newest live deployment of the project with this slug. Nothing else is reachable: no slug, no live deploy, 404.
export async function proxyToPod(env, request, slug, fetchImpl = fetch) {
  const row = await env.DB.prepare(`SELECT d.url FROM projects p JOIN deployments d ON d.project_id = p.id
    WHERE p.slug = ? AND d.status = 'live' AND d.url IS NOT NULL ORDER BY d.created_at DESC LIMIT 1`).bind(slug).first();
  if (!row?.url) return new Response('This site is not online.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const from = new URL(request.url), to = new URL(row.url);
  to.pathname = from.pathname; to.search = from.search;
  // Upstash Box public URLs answer 404 for a path with [ or ] (encoded or not), which every Next.js dynamic route
  // has (/_next/static/chunks/app/[username]/page.js). Their edge decodes the path once, so %255B reaches the pod as %5B.
  if (/\.upstash\.(dev|com)$/.test(to.hostname)) to.href = to.origin + boxPath(to.pathname) + to.search;
  const headers = new Headers(request.headers);
  for (const h of DROP) headers.delete(h);
  const init = { method: request.method, headers, redirect: 'manual' };
  if (!['GET', 'HEAD'].includes(request.method)) init.body = request.body;
  const res = await fetchImpl(to.href, init).catch(() => null);
  if (!res) return new Response('The site did not answer.', { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  return res;
}
