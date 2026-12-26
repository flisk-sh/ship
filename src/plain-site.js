// Plain HTML pages go online without a machine (ADR 0047). Ship reads the public repository's archive from GitHub itself and stores the
// files. It says "plain" only when src/find-app.js on a pod would say `html` too; for everything else it answers null and the pod decides.
import { folderOf } from './app-folder.js';
import { readRepo } from './repo.js';
import { MAX_FILE, commitSite, storeFiles } from './static-site.js';
import { missingLinks } from './link-check.js';

// Everything is held in memory until it is clear which folder goes online. More than this is a job for a machine.
export const MAX_READ = 25_000_000;
export const MAX_ENTRIES = 3000;
const WAIT_MS = 45_000;
const BLOCK = 512;

const ascii = new TextDecoder('latin1');
const utf8 = new TextDecoder();
const field = (block, at, size) => ascii.decode(block.subarray(at, at + size)).split('\0')[0];
const utf8Field = (block, at, size) => utf8.decode(block.subarray(at, at + size)).split('\0')[0];
// "<length> <key>=<value>\n": what a tar says about the next file when it does not fit the header, such as a long name.
function pax(data) {
  const out = {};
  for (let at = 0; at < data.length;) {
    const space = data.indexOf(32, at);
    const size = Number(ascii.decode(data.subarray(at, space)));
    if (space < 0 || !Number.isInteger(size) || size <= space - at) break;
    const [, key, value] = /^([^=]+)=([^]*)\n$/.exec(utf8.decode(data.subarray(space + 1, at + size))) || [];
    if (key) out[key] = value;
    at += size;
  }
  return out;
}

// The regular files of a tar.gz, one at a time: { path, data }, without GitHub's top folder. Links and folders are left out.
// Throws when it is more than `limit` bytes, or not a tar.
export async function* tarFiles(body, limit = MAX_READ) {
  const reader = body.pipeThrough(new DecompressionStream('gzip')).getReader();
  let chunks = [], have = 0, read = 0;
  const take = async (n) => {
    while (have < n) {
      const { done, value } = await reader.read();
      if (done) return null;
      read += value.length;
      if (read > limit) throw new Error('too large');
      chunks.push(value);
      have += value.length;
    }
    const out = new Uint8Array(n);
    for (let at = 0; at < n;) {
      const part = chunks[0].subarray(0, n - at);
      out.set(part, at);
      at += part.length;
      if (part.length === chunks[0].length) chunks.shift(); else chunks[0] = chunks[0].subarray(part.length);
    }
    have -= n;
    return out;
  };
  try {
    let next = {};
    for (;;) {
      const head = await take(BLOCK);
      if (!head) throw new Error('cut off');
      if (head.every((b) => b === 0)) return;
      if (field(head, 257, 5) !== 'ustar') throw new Error('not a tar');
      const size = Number.parseInt(field(head, 124, 12).trim() || '0', 8);
      if (!(size >= 0 && size <= limit)) throw new Error('too large');
      const data = (await take(Math.ceil(size / BLOCK) * BLOCK))?.subarray(0, size);
      if (!data) throw new Error('cut off');
      const type = field(head, 156, 1) || '0';
      if (type === 'x') { next = pax(data); continue; }
      if (type === 'g') continue;
      if (type === 'L') { next = { path: utf8.decode(data).split('\0')[0] }; continue; } // the same from GNU tar, for a path of more than 100 characters
      const prefix = utf8Field(head, 345, 155);
      const path = (next.path ?? (prefix ? `${prefix}/` : '') + utf8Field(head, 0, 100)).split('/').slice(1).join('/');
      next = {};
      if (type === '0' && path) yield { path, data };
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

const name = (path) => path.split('/').pop();
// Any of these means that there may be more than pages here, and which of it runs is not for this file to say.
const MANIFESTS = ['requirements.txt', 'pyproject.toml', 'go.mod', 'Cargo.toml', 'Gemfile', 'composer.json', 'pom.xml', 'service.json'];
const AT_ROOT = ['_config.yml', 'Dockerfile'];
// GitHub leaves such files out of an archive, or fills something in. A clone has them as they are.
const ARCHIVE_RULE = /\bexport-(ignore|subst)\b/;
const SOURCE = /<script[^>]+src=.[^>]*[.](tsx?|jsx)\b/;

function isMore({ path, data }) {
  if (/(^|\/)node_modules\//.test(path)) return false;
  if (MANIFESTS.includes(name(path)) || AT_ROOT.includes(path)) return true;
  if (name(path) !== 'package.json') return false;
  if (path !== 'package.json') return true;
  try {
    const { scripts, dependencies } = JSON.parse(utf8.decode(data));
    return Boolean(scripts?.start || scripts?.build || Object.keys(dependencies || {}).length);
  } catch { return true; }
}

// What of the folder goes online: as copySiteCommand in src/app-kinds.js. Hidden files at its top stay behind.
const isShown = (path) => (!path.startsWith('.') || path.startsWith('.well-known/')) && !path.startsWith('node_modules/');

// { dir, sha, files: [{ path, data }] } when a public repository is nothing but pages, or null: not that, too big, or GitHub did not answer.
export async function readPlainSite({ owner, repo, folder: chosen }, fetchImpl = fetch, limit = MAX_READ) {
  const folder = folderOf(chosen);
  if (folder === null) return null;
  const top = folder ? `${folder}/` : '';
  try {
    const { state, sha } = await readRepo(owner, repo, fetchImpl);
    if (state !== 'public') return null;
    const res = await fetchImpl(`https://codeload.github.com/${owner}/${repo}/tar.gz/${sha}`, { headers: { 'user-agent': 'flisk-ship' }, redirect: 'manual', signal: AbortSignal.timeout(WAIT_MS) });
    if (!res.ok || !res.body) { await res.body?.cancel(); return null; }
    const all = [];
    for await (const { path, data } of tarFiles(res.body, limit)) {
      if (name(path) === '.gitattributes' && ARCHIVE_RULE.test(utf8.decode(data))) return null;
      if (!path.startsWith(top)) continue;
      const file = { path: path.slice(top.length), data };
      if (isMore(file) || all.length >= MAX_ENTRIES) return null;
      all.push(file);
    }
    for (const dir of ['', 'public/', 'docs/']) {
      const index = all.find((f) => f.path === `${dir}index.html`);
      if (!index || SOURCE.test(utf8.decode(index.data))) continue;
      const files = all.filter((f) => f.path.startsWith(dir)).map((f) => ({ ...f, path: f.path.slice(dir.length) })).filter((f) => isShown(f.path));
      return { dir: (top + dir).slice(0, -1), sha, files };
    }
    return null;
  } catch {
    return null;
  }
}

// Stores the pages as the site of this deployment and says what it did, in the words the page reads its steps from (src/deploy-steps.js).
export async function publishPlainSite(db, { deploymentId, projectId, site, log }) {
  await log(`static site: no build and no machine, the files ${site.dir ? `in ${site.dir}` : 'of the repo'} go online as they are`);
  const paths = new Set(site.files.map((f) => `/${f.path}`));
  const missing = [...new Set(site.files.filter((f) => f.path.endsWith('.html')).flatMap((f) => missingLinks(utf8.decode(f.data), (p) => paths.has(p))))].sort((a, b) => (a < b ? -1 : 1));
  await log(missing.length ? `links to missing files (visitors see 404):\n${missing.join('\n')}` : 'every local link has a file');
  await log('upload site to ship (kept there, no pod needed)');
  const fits = site.files.filter((f) => f.data.length <= MAX_FILE);
  for (const f of site.files) if (!fits.includes(f)) await log(`skipped (too large): ${f.path}`);
  await storeFiles(db, deploymentId, fits);
  await commitSite(db, deploymentId, projectId);
  await log(`uploaded ${fits.length} files, skipped ${site.files.length - fits.length}`);
}
