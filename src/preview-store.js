// Where previews are kept (ADR 0050). The free plan stops every Durable Object of the account for the rest of the day after 100,000 written
// rows. So the files of a site are joined into a few large rows and not kept one by one.
import { MAX_READ, tarFiles } from './plain-site.js';
import { cleanPath, filesFor, typeOf } from './static-site.js';

const PACK = 1_900_000; // a stored value holds 2 MB
const MAX_FILES = 1000;
const DAY = 24 * 60 * 60 * 1000;
export const KEEP_MS = 7 * DAY;
export const LIMITS = { uploadsADay: 100, openPerRepo: 10, bytes: 1_000_000_000 };

const HEADERS = { 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff' };
const said = (error, status) => Response.json({ error }, { status });

// One preview. Its rows: `index` = { files: { path: [start, size] }, packs }, and `pack0`, `pack1`... = the files, one after the other.
export class PreviewSite {
  constructor(state) {
    this.storage = state.storage;
  }

  async fetch(request) {
    if (request.method === 'PUT') return this.store(request.body);
    if (request.method === 'DELETE') { await this.storage.deleteAll(); await this.storage.deleteAlarm(); return new Response(null, { status: 204 }); }
    return this.serve(request);
  }

  async store(body) {
    const files = Object.create(null), parts = [];
    let bytes = 0, count = 0;
    try {
      for await (const { path: raw, data } of tarFiles(body, MAX_READ)) {
        const path = cleanPath(encodeURIComponent(raw).replaceAll('%2F', '/'));
        if (!path) return said('a file has a name that cannot be an address', 400);
        if (++count > MAX_FILES) return said(`the site has more than ${MAX_FILES} files`, 413);
        files[path] = [bytes, data.length];
        parts.push(data);
        bytes += data.length;
      }
    } catch (err) {
      return err.message === 'too large' ? said(`the site is larger than ${MAX_READ / 1e6} MB`, 413) : said('the pages are not a tar.gz that can be read', 400);
    }
    if (!files['index.html']) return said('the site has no index.html', 400);
    const all = new Uint8Array(bytes);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    const packs = Math.ceil(bytes / PACK), before = (await this.storage.get('index'))?.packs ?? 0;
    // Nothing is awaited between these, so they are stored together or not at all.
    const writes = [this.storage.put('index', { files: { ...files }, packs })];
    for (let i = 0; i < packs; i++) writes.push(this.storage.put(`pack${i}`, all.slice(i * PACK, (i + 1) * PACK)));
    for (let i = packs; i < before; i++) writes.push(this.storage.delete(`pack${i}`));
    writes.push(this.storage.setAlarm(Date.now() + KEEP_MS));
    await Promise.all(writes);
    return Response.json({ files: count, bytes }, { status: 201 });
  }

  async read([start, size]) {
    const out = new Uint8Array(size);
    for (let at = 0; at < size;) {
      const from = start + at, pack = await this.storage.get(`pack${Math.floor(from / PACK)}`);
      const part = pack.subarray(from % PACK, (from % PACK) + size - at);
      out.set(part, at);
      at += part.length;
    }
    return out;
  }

  async serve(request) {
    const index = await this.storage.get('index');
    if (!index) return new Response('This preview is gone: its pull request closed, or had no push for a week.', { status: 404, headers: { ...HEADERS, 'content-type': 'text/plain; charset=utf-8' } });
    const has = (p) => Object.hasOwn(index.files, p);
    const found = filesFor(new URL(request.url).pathname).tries.find((p) => p && has(p));
    const path = found ?? (has('404.html') ? '404.html' : null);
    const body = request.method === 'HEAD' ? null : path ? await this.read(index.files[path]) : 'Not found';
    return new Response(body, { status: found ? 200 : 404, headers: { ...HEADERS, 'content-type': path ? typeOf(path) : 'text/plain; charset=utf-8', 'cache-control': 'private, max-age=60' } });
  }

  async alarm() {
    await this.storage.deleteAll();
  }
}

// The one object that knows all previews, so that together they stay inside the limits. One row, `list`:
// { day, uploads, open: { <label>: { repo, bytes, at } } }.
export class PreviewList {
  constructor(state) {
    this.storage = state.storage;
  }

  async fetch(request) {
    const what = new URL(request.url).pathname, { label, repo, bytes, before } = await request.json();
    const now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
    const list = (await this.storage.get('list')) ?? { day, uploads: 0, open: {} };
    if (list.day !== day) Object.assign(list, { day, uploads: 0 });
    // Previews end by themselves after KEEP_MS, without telling.
    for (const [name, p] of Object.entries(list.open)) if (p.at < now - KEEP_MS) delete list.open[name];
    let answer = {};
    if (what === '/reserve') {
      const others = Object.entries(list.open).filter(([name]) => name !== label).map(([, p]) => p);
      const error = list.uploads >= LIMITS.uploadsADay ? 'today\'s uploads are used up'
        : others.filter((p) => p.repo === repo).length >= LIMITS.openPerRepo ? `${LIMITS.openPerRepo} previews of this repository are open`
          : others.reduce((sum, p) => sum + p.bytes, MAX_READ) > LIMITS.bytes ? 'the room for previews is full' : null;
      if (error) return Response.json({ error });
      answer = { before: list.open[label] };
      list.uploads++;
      list.open[label] = { repo, bytes: MAX_READ, at: now };
    } else if (what === '/settle' && bytes !== undefined) {
      if (list.open[label]) list.open[label].bytes = bytes;
    } else if (what === '/settle' && before) {
      list.open[label] = before;
    } else delete list.open[label];
    await this.storage.put('list', list);
    return Response.json(answer);
  }
}
