// What GitHub answers a clone without an account, for a repository in each state (src/watch.js, readRepo).
const SHA = 'c'.repeat(40);
export const publicRepo = async () => new Response(`001e# service=git-upload-pack\n0000015b${SHA} HEAD\0multi_ack\n003f${SHA} refs/heads/main\n0000`);
export const hiddenRepo = async () => new Response('Repository not found.', { status: 401 });
export const emptyRepo = async () => new Response(`001e# service=git-upload-pack\n000000b2${'0'.repeat(40)} capabilities^{}\0multi_ack\n0000`);

// The archive GitHub makes of a repository, as `git archive` does: { path: text }, and links as { path: { to } }.
const entry = (path, type, data = Buffer.alloc(0), to = '') => {
  const h = Buffer.alloc(512);
  h.write(path, 0, 100); h.write('0000644\0', 100); h.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124); h.write(type, 156); h.write(to, 157, 100); h.write('ustar\x0000', 257, 'latin1');
  return Buffer.concat([h, data, Buffer.alloc((512 - (data.length % 512)) % 512)]);
};
const record = (key, value) => { let n = 0; const rest = Buffer.byteLength(` ${key}=${value}\n`); while (n !== String(n).length + rest) n = String(n).length + rest; return Buffer.from(`${n} ${key}=${value}\n`); };
export const tarRepo = (files) => new Response(Bun.gzipSync(Buffer.concat([
  entry('pax_global_header', 'g', record('comment', SHA)),
  entry('repo/', '5'),
  ...Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)).flatMap(([name, text]) => {
    const path = `repo/${name}`;
    if (text?.to) return [entry(path, '2', undefined, text.to)];
    const data = Buffer.from(text);
    return Buffer.byteLength(path) > 100 ? [entry('repo/long', 'x', record('path', path)), entry(path.slice(0, 90), '0', data)] : [entry(path, '0', data)];
  }),
  Buffer.alloc(1024),
])));
