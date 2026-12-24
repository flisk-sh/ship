import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'bun:test';
import { SERVE, SERVE_FILE } from '../src/web-api.js';

// The script the pod runs, run here with Node. A stand-in `vite` prints what it was asked to serve.
let root;
afterEach(() => rmSync(root, { recursive: true, force: true }));
function serve(apiCode, service) {
  root = mkdtempSync(join(tmpdir(), 'ship-web-api-'));
  mkdirSync(join(root, 'web/node_modules/vite'), { recursive: true });
  mkdirSync(join(root, 'api'));
  writeFileSync(join(root, 'web/node_modules/vite/package.json'), JSON.stringify({ name: 'vite', type: 'module', main: 'index.js' }));
  writeFileSync(join(root, 'web/node_modules/vite/index.js'), "export const preview = async (o) => console.log('PREVIEW ' + JSON.stringify(o.preview) + ' ' + o.plugins[0].name);");
  writeFileSync(join(root, 'web', SERVE_FILE), SERVE);
  writeFileSync(join(root, 'api/package.json'), JSON.stringify({ scripts: { start: 'node server.cjs' } }));
  writeFileSync(join(root, 'api/server.cjs'), apiCode);
  writeFileSync(join(root, 'api/service.json'), JSON.stringify(service));
  const child = spawn('node', [SERVE_FILE, join(root, 'api'), 'web'], { cwd: join(root, 'web'), env: { ...process.env, HOME: root } });
  let out = '';
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { out += d; });
  const exit = new Promise((r) => child.on('exit', (code) => r({ code, out })));
  const seen = async (text) => { for (let i = 0; i < 100 && !out.includes(text); i++) await Bun.sleep(100); return out; };
  return { child, exit, seen };
}

test('the page opens only after the API answers, on its own port', async () => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const { child, exit, seen } = serve("require('http').createServer((q, r) => r.end('ok')).listen(process.env.PORT, 'localhost');",
    { port, healthCheckPath: '/health' });
  const out = await seen('PREVIEW');
  expect(out).toContain('PREVIEW {"host":"0.0.0.0","port":3000,"strictPort":true,"open":false} ship-any-host');
  child.kill('SIGTERM');
  await exit;
  // The API goes with it.
  await Bun.sleep(300);
  expect(await fetch(`http://localhost:${port}/`).then(() => 'up', () => 'down')).toBe('down');
}, 20000);

test('an API that stops ends the page too, and its error is in the log', async () => {
  const { code, out } = await serve("throw new Error('no key set');", { port: 4000 }).exit;
  expect(code).toBe(1);
  expect(out).toContain('no key set');
  expect(out).not.toContain('PREVIEW');
}, 20000);

test('an API on the port of the website is refused before anything starts', async () => {
  const { code, out } = await serve('', { port: 3000 }).exit;
  expect(code).toBe(1);
  expect(out).toContain('error: the api uses port 3000');
});
