// The script a pod runs to put a static site online, run here for real against a pretend Ship.
import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { uploadScript } from '../src/static-site.js';

test('hidden files stay behind, and .well-known goes along', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ship-site-'));
  for (const d of ['.git', '.well-known', 'assets']) mkdirSync(join(dir, d));
  for (const f of ['index.html', '.gitkeep', '.env', '.git/config', '.well-known/security.txt', 'assets/.gitignore', 'assets/app.js']) writeFileSync(join(dir, f), 'x');
  const got = [];
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (r) => { got.push(new URL(r.url).pathname.replace('/api/upload/0123456789abcdef/', '')); return new Response('{}'); } });
  try {
    const run = Bun.spawn(['sh', '-c', uploadScript({ origin: `http://127.0.0.1:${server.port}`, deploymentId: '0123456789abcdef', token: 't', dir })], { stdout: 'pipe' });
    expect(await run.exited).toBe(0);
    expect(got.sort()).toEqual(['.well-known/security.txt', 'assets/app.js', 'commit', 'index.html']);
  } finally { server.stop(true); rmSync(dir, { recursive: true, force: true }); }
});
