// The pages of ship.flisk.si. They are built from web/ (made from flisk-sh/portal-template, ADR 0046) into static files, and the ASSETS
// binding has them. The Worker runs before the files, because it also answers for the apps people deployed, on their own hosts: a file
// served by its path alone would take the place of an app's own page (wrangler.toml, run_worker_first).
import { privateReady } from './private-repo.js';

const PAGE = /^\/(?:(?:new|deploy|providers|requests|links|secrets|cost|p\/[0-9a-f]{16}(?:\/(?:links|secrets|cost))?)\/?)?$/;
export const isPage = (path) => PAGE.test(path);

// For search engines: the start page is the only page that opens without a sign-in. Only for ship.flisk.si, never for a deployed app.
export const CRAWLER_FILES = {
  '/robots.txt': ['text/plain; charset=utf-8', 'User-agent: *\nAllow: /\n\nSitemap: https://ship.flisk.si/sitemap.xml\n'],
  '/sitemap.xml': ['application/xml; charset=utf-8', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://ship.flisk.si/</loc></url>\n</urlset>\n'],
};

// Privacy, terms, about and contact are the shared pages of flisk.si (flisk-sh/gel ADR 0023).
const SHARED = /^\/(privacy|terms|about|contact)\/?$/;
export const sharedPage = (path) => { const m = SHARED.exec(path); return m && `https://flisk.si/${m[1]}/`; };

// The one HTML file behind every page, or null when it cannot be read. Where Ship may also read private repositories (ADR 0045) it says so,
// and `isClick` says that a person pressed a deploy button to get here (ADR 0056).
export async function pageHtml(env, origin, { isClick = false } = {}) {
  // "/" and not "/index.html", which Cloudflare answers with a redirect.
  const res = await env.ASSETS?.fetch(new Request(`${origin}/`)).catch(() => null);
  if (!res?.ok) return null;
  const text = await res.text();
  const html = isClick ? text.replace('<html ', '<html data-click="yes" ') : text;
  return privateReady(env) ? html.replace('<html ', '<html data-private="yes" ').replaceAll('Ship builds a public GitHub repo and', 'Ship builds a GitHub repo and') : html;
}
