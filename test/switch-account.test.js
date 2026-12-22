// Switching accounts (flisk-sh/connectors ADR 0133): a page belongs to the account it was opened with.
import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { sessionCookie } from '../src/session.js';
import { chromePath, openChrome } from './chrome.js';
import { fakeD1 } from './d1.js';
import { fits, newShip, says } from './local-ship.js';

describe('the server', () => {
  const env = () => ({ DB: fakeD1(), SESSION_SECRET: 'x'.repeat(40), LOGIN_PUBLIC_KEY: 'AAAA' });
  const ask = async (e, method, path, page) => handle(new Request(`https://ship.test${path}`, {
    method, headers: { cookie: (await sessionCookie(e, { login: 'ben', id: 8 })).split(';')[0], ...(page && { 'x-flisk-account': page }) },
    ...(method === 'POST' && { body: JSON.stringify({ repo: 'o/r' }) }),
  }), e);
  test('a page of another account can read and change nothing', async () => {
    const e = env();
    for (const [method, path] of [['GET', '/api/projects'], ['POST', '/api/projects'], ['GET', '/api/me'], ['DELETE', '/api/projects/00000000000000a1'], ['PUT', '/api/providers/upstash']]) {
      const res = await ask(e, method, path, '7');
      expect([path, res.status]).toEqual([path, 409]);
      expect(await res.json()).toEqual({ error: 'You switched to ben in another tab. Reload this page to go on.', needs: 'reload' });
    }
    expect(e.DB.raw.query('SELECT count(*) AS n FROM projects').get().n).toBe(0);
  });
  test('a page that names no account may look, not change', async () => {
    expect((await ask(env(), 'GET', '/api/me')).status).toBe(200);
    expect((await ask(env(), 'POST', '/api/projects')).status).toBe(409);
    expect((await ask(env(), 'POST', '/api/projects', '8')).status).toBe(201);
  });
  test('only a switch asks login for the picker, and only a GitHub name is suggested', async () => {
    const sent = async (q) => Object.fromEntries([...new URL((await handle(new Request(`https://ship.test/auth/start${q}`), env())).headers.get('location')).searchParams].filter(([k]) => k !== 'return'));
    expect(await sent('')).toEqual({});
    expect(await sent('?switch=1')).toEqual({ prompt: 'select_account' });
    expect(await sent('?switch=1&as=ben')).toEqual({ prompt: 'select_account', login_hint: 'ben' });
    expect(await sent('?as=a%26b')).toEqual({});
  });
});

const browserTest = chromePath || process.env.CI ? test.concurrent : test.skip;
browserTest('switch account, an old tab, and a link from the platform', async () => {
  const ship = newShip();
  let chrome;
  try {
    chrome = await openChrome({ width: 375, height: 812, mobile: true });
    const { until, click, read, goto } = chrome;
    const ben = { login: 'ben', id: 8 };
    await goto(`${ship.origin}/auth/start`);
    await until("document.querySelector('#who')?.textContent === 'newcomer'", 'the first account');
    await read("localStorage.setItem('ship.projects', JSON.stringify({ account: '7', projects: [{ id: 'a1', repo: 'secret/of-newcomer', status: 'live' }] }))");

    // Another tab switches; this page still shows the first account and tries to deploy.
    Object.assign(ship.person, ben);
    await read("fetch('/auth/start?switch=1').then((r) => r.text()).then(() => true)");
    await read("post('/api/projects', { repo: 'octo/shop' }).then(() => true)");
    await until(says('You switched to ben in another tab.'), 'the notice');
    expect(await read("getComputedStyle(document.querySelector('.main')).display")).toBe('none');
    expect(ship.db.query('SELECT count(*) AS n FROM projects').get().n).toBe(0);
    await click('#noticego');
    await until("document.querySelector('#who')?.textContent === 'ben'", 'the second account');
    expect(await read('document.documentElement.outerHTML')).not.toContain('of-newcomer');

    // The menu switches back, through the picker.
    Object.assign(ship.person, { login: 'newcomer', id: 7 });
    await click('#acct summary');
    expect(await read(fits)).toBe(true);
    await click('#acct a');
    await until("document.querySelector('#who')?.textContent === 'newcomer'", 'the way back');
    expect(ship.asked.at(-1)).toEqual({ prompt: 'select_account' });

    // The platform was used as ben. Ship asks, and switches only on a press; the repo stays.
    await goto(`${ship.origin}/?repo=octo/shop#account=ben`);
    await until(says('You came here as ben. Ship is signed in as newcomer.'), 'the question');
    expect(await read(fits)).toBe(true);
    expect(await read('location.href')).toBe(`${ship.origin}/`);
    Object.assign(ship.person, ben);
    await click('#noticego');
    await until(says('Signed in as ben. Press Deploy to put octo/shop online.'), 'the repo after the switch');
    expect(ship.asked.at(-1)).toEqual({ prompt: 'select_account', login_hint: 'ben' });
    expect(await read("document.querySelector('#notice').hidden")).toBe(true);

    // The same account, in other letters, is not a question.
    await goto(`${ship.origin}/?again#account=Ben`);
    await until("location.hash === '' && document.querySelector('#who')?.textContent === 'ben'", 'the page');
    expect(await read("document.querySelector('#notice').hidden")).toBe(true);
    expect(chrome.errors).toEqual([]);
  } finally {
    await chrome?.close();
    ship.stop();
  }
}, 60000);
