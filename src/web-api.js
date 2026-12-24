// The parts of a Flisk project that run as plain processes (what `flisk create` writes), on one pod and one address (ADR 0036).
// SERVE runs on the pod with Node: `node .ship-serve.mjs <api folder> [web]`. It starts the API on the port its service.json
// names, waits until it answers, and only then opens PORT. With a website it runs from inside that folder, so `vite` is the
// project's own: the built website, and the paths of the `proxy` in vite.config.ts sent to the API, as in development.
// Without one, PORT leads straight to the API, which `flisk create` binds to localhost only. When the API stops, all of it stops.
import { PORT } from './pod.js';

export const SERVE_FILE = '.ship-serve.mjs';
// Made when both answer. An open port is not enough: an API that ignores PORT could hold it.
export const READY_FILE = '$HOME/.ship-ready';
export const SERVE = `import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';

const [api, web] = process.argv.slice(2);
let service = {};
try { service = JSON.parse(readFileSync(api + '/service.json', 'utf8')); } catch {}
const port = Number.isInteger(service.port) ? service.port : 4000;
if (web && port === ${PORT}) {
  console.error('error: the api uses port ${PORT}, which the website needs; give it another port in ' + api.split('/').pop() + '/service.json and vite.config.ts');
  process.exit(1);
}
const inner = port === ${PORT} ? 4000 : port;
const child = spawn('npm', ['run', '--silent', 'start'], { cwd: api, detached: true, stdio: 'inherit', env: { ...process.env, PORT: String(inner) } });
const end = (code) => { try { process.kill(-child.pid); } catch {} process.exit(code); };
child.on('exit', (code) => { console.error('the api stopped with exit code ' + code); end(1); });
child.on('error', (e) => { console.error('the api did not start: ' + e.message); end(1); });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => end(0));

const path = typeof service.healthCheckPath === 'string' && service.healthCheckPath.startsWith('/') ? service.healthCheckPath : '/';
const until = Date.now() + 90000;
let up = false;
while (!up && Date.now() < until) {
  up = await fetch('http://localhost:' + inner + path, { signal: AbortSignal.timeout(5000) }).then((r) => r.status < 500, () => false);
  if (!up) await new Promise((r) => setTimeout(r, 1000));
}
if (!up) { console.error('error: the api did not answer on port ' + inner + path + ' in time'); end(1); }
try {
  if (web) {
    const { preview } = await import('vite');
    // The public name differs per provider, and this server is meant to be public, so every host name is allowed. Set after
    // the merge: a list in the project's own config would otherwise be joined with it.
    const anyHost = { name: 'ship-any-host', configResolved(c) { c.preview.allowedHosts = true; } };
    await preview({ plugins: [anyHost], preview: { host: '0.0.0.0', port: ${PORT}, strictPort: true, open: false } });
  } else {
    await new Promise((resolve, reject) => {
      createServer((c) => {
        const to = connect(inner, 'localhost');
        c.on('error', () => to.destroy()).pipe(to);
        to.on('error', () => c.destroy()).pipe(c);
      }).on('error', reject).listen(${PORT}, '0.0.0.0', resolve);
    });
  }
} catch (e) { console.error('error: ' + e.message); end(1); }
writeFileSync(join(homedir(), '${READY_FILE.replace('$HOME/', '')}'), '');
`;

// Waits for SERVE, longer than SERVE waits for the API; when it ends or never gets there, fails with its first error and the
// end of its log.
export const readyScript = () => [
  'for i in $(seq 1 60); do',
  `  if [ -f "${READY_FILE}" ]; then exit 0; fi`,
  '  if [ -f /tmp/up.exit ]; then break; fi',
  '  sleep 2',
  'done',
  // The error's own line first: a stack trace pushes it out of the few characters the log shows.
  `grep -m1 -E '(^|[A-Za-z ])[Ee]rror: ' /tmp/up.log | cut -c1-150`,
  'tail -c 120 /tmp/up.log',
  'exit 1',
].join('\n');

// The `env` of a part's service.json, as `flisk up` gives it. Values already set (the project's secrets) win. Not for a
// website: its values name addresses on the developer's own computer.
const ENV_OF = `const fs = require("fs"); let s = {}; try { s = JSON.parse(fs.readFileSync(process.argv[1] + "/service.json", "utf8")); } catch {}
if (s.command && s.appType !== "frontend") for (const [k, v] of Object.entries(s.env || {})) {
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) && process.env[k] === undefined && ["string", "number", "boolean"].includes(typeof v)) console.log("export " + k + "=\\x27" + String(v).replaceAll("\\x27", "\\x27\\\\\\x27\\x27") + "\\x27");
}`;
export const serviceEnv = (path) => `eval "$(node -e '${ENV_OF}' "${path}")"`;
