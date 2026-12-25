// A brand-new person's first deploy, in a real browser: signed out, no provider, one repo.
import { expect, test } from 'bun:test';
import { chromePath, openChrome } from './chrome.js';
import { appEnv } from './private-github.js';
import { fits, GOOD_KEY, newShip, says } from './local-ship.js';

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
    // Upstash has keys for each of its products. The steps name the right one, and the link opens its page.
    expect(await read("document.querySelector('.prov.first').innerText")).toContain('Box API key');
    expect(await read("document.querySelector('.prov.first ol a').href")).toBe('https://console.upstash.com/box?tab=settings&section=api-keys');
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

async function unreadableRepo(screen) {
  const ship = newShip();
  let chrome;
  try {
    chrome = await openChrome(screen);
    const { until, click, type, read } = chrome;
    await chrome.goto(`${ship.origin}/?repo=octo/private`);
    await until("document.querySelector('#go').textContent === 'Sign in with GitHub'", 'the sign-in button');
    await click('#go');
    await until(says('Press Deploy to put octo/private online.'), 'the way back from sign-in');
    await click('#go');
    await until(says('Connect a free provider'), 'the question for a provider');
    await type('.prov.first input', GOOD_KEY);
    await click('.prov.first button');
    await until(says('GitHub does not show octo/private to the public.'), 'the reason');
    expect(await read(fits)).toBe(true);
    // No machine was started for it, and the person can type another name.
    expect(ship.pods).toEqual([]);
    expect(ship.deploys()).toEqual([]);
    expect(await read("document.querySelector('#go').disabled")).toBe(false);
    expect(chrome.errors).toEqual([]);
  } finally {
    await chrome?.close();
    ship.stop();
  }
}

// With Ship's GitHub app set up (ADR 0045), a private repo comes with the way to GitHub's page, and is still in the box afterwards.
async function pickRepo(screen) {
  const ship = newShip({ more: appEnv });
  ship.connections.upstash = { hint: 'test' };
  let chrome;
  try {
    chrome = await openChrome(screen);
    const { until, click, read } = chrome;
    await chrome.goto(`${ship.origin}/?repo=octo/private`);
    await until("document.querySelector('#go').textContent === 'Sign in with GitHub'", 'the sign-in button');
    expect(await read(says('You pick on GitHub which ones Ship may read.'))).toBe(true);
    await click('#go');
    await until(says('Press Deploy to put octo/private online.'), 'the way back from sign-in');
    await click('#go');
    await until("!!document.querySelector('#pick')", 'the link to GitHub');
    expect(await read(says('Ship cannot read octo/private. Check the name.'))).toBe(true);
    expect(await read("document.querySelector('#pick').href")).toBe('https://github.com/apps/flisk-ship/installations/new');
    expect(await read(fits)).toBe(true);
    expect(ship.pods).toEqual([]);
    // GitHub sends the person back to the start page, with words of its own in the address.
    await chrome.goto(`${ship.origin}/?installation_id=1&setup_action=install`);
    await until(says('Press Deploy to put octo/private online.'), 'the repo still in the box');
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

browserTest('a private repo is refused in words, before a machine starts, on a phone', () => unreadableRepo({ width: 375, height: 812, mobile: true }), 60000);

browserTest('a private repo comes with the way to let Ship read it, on a phone', () => pickRepo({ width: 375, height: 812, mobile: true }), 60000);
