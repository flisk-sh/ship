// A brand-new person's first deploy, in a real browser: signed out, no provider, one repo. Ship's own code runs as it is,
// from sign-in to the deploy itself. Only login.flisk.si and Fleet are played, by the local server here.
import { expect, test } from 'bun:test';
import { DeployJob } from '../src/deploy-job.js';
import { handle } from '../src/index.js';
import { chromePath, openChrome } from './chrome.js';
import { fakeD1 } from './d1.js';
import { keyEnv, privateKey, publicKey } from './fleet-key.js';

const GOOD_KEY = 'box_only_for_this_test';

async function loginToken(aud) {
  const payload = Buffer.from(JSON.stringify({ aud, login: 'newcomer', id: 7, exp: Math.floor(Date.now() / 1000) + 60 })).toString('base64url');
  const key = await crypto.subtle.importKey('pkcs8', Buffer.from(privateKey, 'base64url'), 'Ed25519', false, ['sign']);
  return `${payload}.${Buffer.from(await crypto.subtle.sign('Ed25519', key, new TextEncoder().encode(payload))).toString('base64url')}`;
}

function newShip() {
  const connections = {};
  const pods = [];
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
    const cmd = body.command || '';
    const stdout = /_config\.yml/.test(cmd) ? 'node' : /build\.exit/.test(cmd) && /DONE/.test(cmd) ? 'DONE:0' : /http_code/.test(cmd) ? '200' : '';
    return Response.json({ stdout, stderr: '', exitCode: 0 });
  };
  const env = { DB: fakeD1(), SESSION_SECRET: 'x'.repeat(40), LOGIN_PUBLIC_KEY: publicKey, ...keyEnv };
  const startJob = async (payload) => { new DeployJob({}, env).run(payload.project, payload.deploymentId, payload.login); };
  const server = Bun.serve({
    port: 0, hostname: '127.0.0.1',
    async fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === '/login/start') {
        const back = new URL(url.searchParams.get('return'));
        back.searchParams.set('flisk_token', await loginToken(back.origin));
        return Response.redirect(back.href, 302);
      }
      if (url.pathname.startsWith('/v1/')) return fleet(req, url.pathname);
      return handle(req, env, { startJob });
    },
  });
  const origin = `http://127.0.0.1:${server.port}`;
  Object.assign(env, { PUBLIC_ORIGIN: origin, LOGIN_ORIGIN: `${origin}/login`, FLEET_URL: origin });
  const deploys = () => env.DB.raw.query('SELECT status, url, log FROM deployments').all();
  return { origin, pods, deploys, stop: () => server.stop(true) };
}

const says = (text) => `document.body.innerText.includes(${JSON.stringify(text)})`;
const fits = 'document.documentElement.scrollWidth <= innerWidth';

async function firstDeploy(screen, arrive) {
  const ship = newShip();
  let chrome;
  try {
    chrome = await openChrome(screen);
    const { until, click, type, read } = chrome;
    await arrive(chrome, ship.origin);

    // Signing in keeps the repo.
    await until(says('Sign in with GitHub'), 'the sign-in button');
    expect(await read(fits)).toBe(true);
    await click('#go');
    await until(says('Signed in as newcomer. Press Deploy to put octo/shop online.'), 'the way back from sign-in');

    // Deploy asks for a provider first. Nothing was started, and nothing failed.
    await click('#go');
    await until(says('Connect a free provider'), 'the question for a provider');
    expect(await read(fits)).toBe(true);
    expect(await read("document.querySelector('.prov.first').innerText")).toContain('Upstash');
    expect(await read("document.querySelector('.prov.first ol a').href")).toStartWith('https://');
    expect(ship.deploys()).toEqual([]);
    expect(ship.pods).toEqual([]);

    // A wrong key says so and can be tried again.
    await type('.prov.first input', 'wrong');
    await click('.prov.first button');
    await until(says('upstash did not accept this key.'), 'the reason the key was refused');
    expect(ship.pods).toEqual([]);

    // The right one goes on with the deploy, without pressing Deploy again.
    await type('.prov.first input', GOOD_KEY);
    expect(await read("document.querySelector('.prov.first button').textContent")).toBe('Connect and deploy');
    await click('.prov.first button');
    await until(says('Putting octo/shop online'), 'the steps');
    expect(await read(fits)).toBe(true);
    await until(says('octo/shop is live'), 'the live screen', 30000);
    expect(await read("document.querySelector('.visit').href")).toBe('https://shop-octo.app.flisk.si/');
    expect(await read(fits)).toBe(true);

    expect(ship.deploys()).toHaveLength(1);
    expect(ship.deploys()[0]).toMatchObject({ status: 'live', url: 'https://pod1.example.test' });
    expect(ship.pods.map((p) => p.order)).toEqual([['upstash']]);
    // The key is nowhere in the page, the browser's storage or the log.
    expect(await read('document.documentElement.outerHTML + JSON.stringify(localStorage) + JSON.stringify(sessionStorage)')).not.toContain(GOOD_KEY);
    expect(ship.deploys()[0].log).not.toContain(GOOD_KEY);
    expect(chrome.errors).toEqual([]);
  } finally {
    await chrome?.close();
    ship.stop();
  }
}

// Without Chrome these are skipped on a person's computer. CI has it, and must not skip them unnoticed.
const browserTest = chromePath || process.env.CI ? test.concurrent : test.skip;

browserTest('a new person types a repo on the start page and gets a live link', () => firstDeploy({ width: 1280, height: 800 }, async (chrome, origin) => {
  await chrome.goto(origin);
  await chrome.type('#repo', 'https://github.com/octo/shop');
}), 60000);

browserTest('a new person comes from a deploy button, on a phone', () => firstDeploy({ width: 375, height: 812, mobile: true }, async (chrome, origin) => {
  await chrome.goto(`${origin}/?repo=octo/shop`);
}), 60000);
