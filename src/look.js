// What a visitor gets at an app's address, in a few words (docs/adr/0052). For an agent that cannot open the address itself.
// It calls the code behind the address, not the address: so it never wakes an app and never comes back to this route.
import { APP_HOST, proxyToPod } from './domain.js';
import { serveStatic } from './static-site.js';

const WAIT_MS = 10_000;
const MAX_READ = 256 * 1024;
const MAX_TEXT = 1000;
const MAX_TITLE = 200;
const MAX_LOCATION = 500;

// A path of the app itself. Spaces and control characters are written %20 and so on in an address.
export const lookPath = (path) => (path === null ? '/' : /^\/[^?#\\\s\x00-\x1f\x7f]{0,199}$/.test(path) ? path : null);

// The text inside these is not on the page. The title is kept apart.
const NOT_SHOWN = new Set(['script', 'style', 'template', 'noscript', 'svg', 'title']);
const INSIDE_A_LINE = new Set(['a', 'abbr', 'b', 'code', 'em', 'i', 'kbd', 'mark', 's', 'small', 'span', 'strong', 'sub', 'sup', 'u', 'wbr']);
// Data in a script tag runs nothing.
const DATA = /\stype\s*=\s*["']?(?:application\/(?:[a-z]+\+)?json|importmap|speculationrules)\b/i;
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', middot: '·', bull: '•', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', times: '×', rarr: '→', larr: '←' };
const point = (n) => (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '\ufffd');
const plain = (s, max) => Array.from(
  s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,6}));/gi, (all, dec, hex, name) => (dec ? point(Number(dec)) : hex ? point(Number.parseInt(hex, 16)) : NAMED[name.toLowerCase()] ?? all))
    .replace(/\s+/g, ' ').trim(),
).slice(0, max).join('');

// Where a tag ends: a ">" inside a quoted value does not count. A quote opens a value only after "=".
function tagEnd(html, from) {
  let quote = '', before = '';
  for (let i = from; i < html.length; i++) {
    const c = html[i];
    if (quote) { if (c === quote) quote = ''; } else if ((c === '"' || c === "'") && before === '=') quote = c; else if (c === '>') return i;
    if (c > ' ') before = c;
  }
  return html.length;
}

// Title, visible text and whether scripts build the page. One walk over the page: any app can send any page, so nothing here may go
// back over what it has read.
export function readPage(html) {
  let text = '', title = null, script = false;
  const name = /<\/?([a-z][^\s/>]*)/iy;
  for (let at = 0; at < html.length;) {
    const lt = html.indexOf('<', at);
    if (lt < 0) { text += html.slice(at); break; }
    text += html.slice(at, lt);
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      at = end < 0 ? html.length : end + 3;
      continue;
    }
    if (html[lt + 1] === '!' || html[lt + 1] === '?') { at = tagEnd(html, lt) + 1; continue; }
    name.lastIndex = lt;
    const m = name.exec(html);
    if (!m) { text += '<'; at = lt + 1; continue; }
    const tag = m[1].toLowerCase();
    const end = tagEnd(html, name.lastIndex);
    at = end + 1;
    if (!INSIDE_A_LINE.has(tag)) text += ' ';
    if (html[lt + 1] === '/' || !NOT_SHOWN.has(tag)) continue;
    // <svg /> is closed already. HTML reads the others as open, also with a slash.
    if (tag === 'svg' && html[end - 1] === '/') continue;
    if (tag === 'script' && !DATA.test(html.slice(lt, end))) script = true;
    const close = new RegExp(`</${tag}(?=[\\s/>])`, 'gi');
    close.lastIndex = at;
    const stop = close.exec(html)?.index ?? html.length;
    if (tag === 'title') title ??= plain(html.slice(at, stop), MAX_TITLE);
    at = stop;
  }
  return { title, text: plain(text, MAX_TEXT), script };
}

// The first MAX_READ bytes. `whole` is false when there was more, or the app stopped sending.
async function readStart(res) {
  const reader = res.body?.getReader();
  const chunks = [];
  let have = 0;
  try {
    while (reader && have < MAX_READ) {
      const { done, value } = await reader.read();
      if (done) return { bytes: join(chunks, have), whole: true };
      chunks.push(value);
      have += value.length;
    }
    if (reader) await reader.cancel();
  } catch {
    // Its time is up, or the connection broke: what came so far is what a visitor has too.
  }
  return { bytes: join(chunks, have).subarray(0, MAX_READ), whole: !reader };
}
function join(chunks, size) {
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
function decode(bytes, type) {
  const charset = /charset\s*=\s*"?([\w-]+)/i.exec(type)?.[1];
  try { return new TextDecoder(charset || 'utf-8').decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

// Live, sleeping, or the state of the last deploy. The same rule as the list of projects: a push deploy that failed changed nothing.
async function stateOf(db, { id, target }) {
  if (await db.prepare("SELECT 1 AS up FROM deployments WHERE project_id = ? AND status = 'live' LIMIT 1").bind(id).first()) {
    // While a new deploy runs, and after one failed, visitors still get the version before it.
    const newest = await db.prepare('SELECT id, status FROM deployments WHERE project_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').bind(id).first();
    return { state: 'live', ...(['queued', 'running', 'failed'].includes(newest.status) && { newest: { id: newest.id, state: newest.status } }) };
  }
  const last = await db.prepare("SELECT status, slept FROM deployments WHERE project_id = ? ORDER BY (pushed = 1 AND status = 'failed'), created_at DESC, rowid DESC LIMIT 1").bind(id).first();
  if (!last) return { state: 'none' };
  return { state: last.status === 'stopped' && last.slept && target !== 'sevalla' ? 'sleeping' : last.status };
}

// `project`: { id, slug, target }. Whose it is was checked before. `path` comes from lookPath.
export async function lookAt(env, project, path, { fetchImpl = fetch, waitMs = WAIT_MS } = {}) {
  const now = await stateOf(env.DB, project);
  if (now.state !== 'live' || !project.slug) return { state: now.state };
  const started = Date.now();
  const signal = AbortSignal.timeout(waitMs);
  const request = new Request(`https://${project.slug}.${APP_HOST}${path}`, { headers: { accept: 'text/html,*/*;q=0.8', 'user-agent': 'flisk-ship-look' } });
  const res = (await serveStatic(env, project.slug, request)) || (await proxyToPod(env, request, project.slug, (url, init) => fetchImpl(url, { ...init, signal })));
  const type = res.headers.get('content-type') || '';
  const { bytes, whole } = await readStart(res);
  const out = { ...now, status: res.status, ms: Date.now() - started, type: type.slice(0, 100) || null };
  // Named, never followed: this must not become a way to open other sites.
  if (res.status >= 300 && res.status < 400) return { ...out, location: res.headers.get('location')?.slice(0, MAX_LOCATION) ?? null };
  if (/^\s*(text\/html|application\/xhtml\+xml)\b/i.test(type)) return { ...out, ...readPage(decode(bytes, type)) };
  const said = Number(res.headers.get('content-length') || Number.NaN);
  return { ...out, size: whole ? bytes.length : Number.isSafeInteger(said) ? said : null };
}
