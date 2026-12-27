// Ship as it is, on this computer. Only login.flisk.si and Fleet are played here.
import { existsSync } from 'node:fs';
import { DeployJob } from '../src/deploy-job.js';
import { handle } from '../src/index.js';
import { fakeD1 } from './d1.js';
import { emptyRepo, hiddenRepo, publicRepo, tarRepo } from './github-fake.js';
import { keyEnv, privateKey, publicKey } from './fleet-key.js';
import { fileURLToPath } from 'node:url';

export const GOOD_KEY = 'box_only_for_this_test';

// The built pages, as Cloudflare serves them: /_ship/ by itself, and the page through the binding (wrangler.toml).
const DIST = fileURLToPath(new URL('../web/dist', import.meta.url));
if (!existsSync(`${DIST}/index.html`)) throw new Error('The pages are not built. Run: bun run build');
export const ASSETS = { fetch: async (req) => { const { pathname } = new URL(req.url); return new Response(Bun.file(DIST + (pathname === '/' ? '/index.html' : pathname))); } };

async function loginToken(aud, who) {
  const payload = Buffer.from(JSON.stringify({ aud, ...who, exp: Math.floor(Date.now() / 1000) + 60 })).toString('base64url');
  const key = await crypto.subtle.importKey('pkcs8', Buffer.from(privateKey, 'base64url'), 'Ed25519', false, ['sign']);
  return `${payload}.${Buffer.from(await crypto.subtle.sign('Ed25519', key, new TextEncoder().encode(payload))).toString('base64url')}`;
}

/** `kind` says what a pod finds in the repository. `database` is the address the app asks for, which Ship makes on the pod unless a secret has it. `person` is who login.flisk.si says is there; a test may change it. `more` is added to Ship's settings. `asked` keeps what Ship asked login for. */
export function newShip({ database = null, more = {}, kind = () => 'node' } = {}) {
  const person = { login: 'newcomer', id: 7 };
  const asked = [];
  const connections = {};
  const pods = [];
  const written = [];
  // Fleet: one key is right, and every command on a pod works.
  const fleet = async (req, path) => {
    const body = await req.json().catch(() => ({}));
    if (path === '/v1/connections') return Response.json({ connections });
    if (req.method === 'PUT' && path === '/v1/connections/upstash') {
      if (!Object.values(body).includes(GOOD_KEY)) return Response.json({ error: 'upstash did not accept this key.' }, { status: 400 });
      connections.upstash = { hint: 'test' };
      return Response.json({ ok: true });
    }
    if (path === '/v1/pods' && req.method === 'GET') return Response.json({ pods });
    if (path === '/v1/pods') {
      pods.unshift({ id: 'pod1', provider: 'upstash', cpu: 2, ram: 4, pricePerHour: 0.1, started: new Date().toISOString(), stopped: null, gone: null, status: 'running', order: body.order });
      return Response.json({ id: 'pod1', provider: 'upstash' }, { status: 201 });
    }
    if (path.endsWith('/public')) return Response.json({ url: 'https://pod1.example.test' });
    if (body.content !== undefined) written.push(body.content);
    const cmd = body.command || '';
    if (database && cmd.includes('.ship.env') && cmd.includes('grep -oE')) return Response.json({ stdout: written.some((w) => w.includes(`export ${database}=`)) ? '' : database, stderr: '', exitCode: 0 });
    const stdout = /_config\.yml/.test(cmd) ? kind(cmd) : /build\.exit/.test(cmd) && /DONE/.test(cmd) ? 'DONE:0' : /http_code/.test(cmd) ? '200' : '';
    return Response.json({ stdout, stderr: '', exitCode: 0 });
  };
  // octo/private and octo/empty are what their names say; every other repository can be read.
  // Ship's own app is let into none.
  const githubFetch = (url) => (url.startsWith('https://api.github.com/') ? Response.json({}, { status: 404 }) : url.includes('/octo/private.git') ? hiddenRepo() : url.includes('/octo/empty.git') ? emptyRepo() : url.startsWith('https://codeload.github.com/octo/pages/') ? tarRepo({ 'index.html': '<h1>My page</h1>' }) : publicRepo());
  const env = { ASSETS, DB: fakeD1(), SESSION_SECRET: 'x'.repeat(40), SECRETS_KEY: 'k'.repeat(40), FLISK_SEARCH: 'on', LOGIN_PUBLIC_KEY: publicKey, ...keyEnv, ...more };
  const startJob = async (payload) => { new DeployJob({}, env).run(payload.project, payload.deploymentId, payload.login, { githubFetch }).catch((e) => console.error('the deploy job broke', e)); };
  // A test can make the list of projects wait.
  let held = null;
  // A README with deploy buttons, on another site: /?to=<address> has a link to it, and &jump goes there without a press.
  const page = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch(req) {
    const q = new URL(req.url).searchParams;
    const to = Bun.escapeHTML(q.get('to') ?? '');
    return new Response(`<title>README</title><a href="${to}">Deploy to Flisk Ship</a>${q.has('jump') ? `<script>location.href = document.querySelector('a').href</script>` : ''}`, { headers: { 'content-type': 'text/html' } });
  } });
  const readme = { origin: `http://127.0.0.1:${page.port}`, with: (to, more = '') => `http://127.0.0.1:${page.port}/?to=${encodeURIComponent(to)}${more}` };
  const server = Bun.serve({
    port: 0, hostname: '127.0.0.1',
    async fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === '/start') {
        asked.push(Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'return')));
        const back = new URL(url.searchParams.get('return'));
        back.searchParams.set('flisk_token', await loginToken(back.origin, person));
        return Response.redirect(back.href, 302);
      }
      if (url.pathname.startsWith('/v1/')) return fleet(req, url.pathname);
      if (url.pathname.startsWith('/_ship/') && existsSync(DIST + url.pathname)) return ASSETS.fetch(req);
      if (url.pathname === '/api/projects' && req.method === 'GET') await held;
      return handle(req, env, { startJob, githubFetch, buttonPages: [readme.origin] });
    },
  });
  const origin = `http://127.0.0.1:${server.port}`;
  Object.assign(env, { PUBLIC_ORIGIN: origin, LOGIN_ORIGIN: origin, FLEET_URL: origin });
  const deploys = () => env.DB.raw.query('SELECT status, url, log FROM deployments').all();
  return { origin, person, asked, db: env.DB.raw, pods, written, connections, deploys, readme, hold: (until) => { held = until; }, stop: () => { page.stop(true); server.stop(true); } };
}

export const says = (text) => `document.body.innerText.includes(${JSON.stringify(text)})`;
export const fits = 'document.documentElement.scrollWidth <= innerWidth';
