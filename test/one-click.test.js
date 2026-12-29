// One press on a deploy button in a README, in real Chrome (ADR 0056).
import { expect, test } from 'bun:test';
import { chromePath, openChrome } from './chrome.js';
import { fits, GOOD_KEY, says } from './local-ship.js';
import { shipToLookAt } from './look.js';

const browserTest = chromePath || process.env.CI ? test.concurrent : test.skip;
const inChrome = (name, run) => browserTest(name, async () => {
  const ship = shipToLookAt();
  let chrome;
  try {
    chrome = await openChrome({ width: 390, height: 844, mobile: true });
    await run(ship, chrome, (url) => `${ship.origin}/deploy?url=${url}`);
    expect(await chrome.read(fits)).toBe(true);
    expect(chrome.errors).toEqual([]);
  } finally {
    await chrome?.close();
    ship.stop();
  }
}, 60000);
const count = (ship) => ship.deploys().length;

inChrome('one press signs in, deploys and shows the live app', async (ship, chrome, button) => {
  const before = count(ship);
  await chrome.goto(ship.readme.with(button('https://github.com/octo/fresh')));
  await chrome.press('Deploy to Flisk Ship');
  await chrome.until(says('octo/fresh is live'), 'the live app, with no other press', 30000);
  expect(count(ship)).toBe(before + 1);
  // A reload shows the app. It does not press again.
  await chrome.read('location.reload()');
  await chrome.until(says('octo/fresh is live'), 'the same app');
  expect(count(ship)).toBe(before + 1);
});

inChrome('a person without a provider is asked for one, and the deploy goes on by itself', async (ship, chrome, button) => {
  delete ship.connections.upstash;
  const before = count(ship);
  await chrome.goto(ship.readme.with(button('https://github.com/octo/fresh')));
  await chrome.press('Deploy to Flisk Ship');
  await chrome.until(says('Connect a free provider'), 'the question for a provider');
  expect(count(ship)).toBe(before);
  await chrome.fill('Upstash Box', GOOD_KEY);
  await chrome.press('Connect and deploy: Upstash Box');
  await chrome.until(says('octo/fresh is live'), 'the live app', 30000);
  expect(count(ship)).toBe(before + 1);
});

inChrome('an app the person has is opened, not deployed over', async (ship, chrome, button) => {
  const before = count(ship);
  await chrome.goto(ship.readme.with(button('https://github.com/Octo/shop')));
  await chrome.press('Deploy to Flisk Ship');
  await chrome.until(`location.pathname === '/p/${ship.shop}'`, 'their app');
  expect(count(ship)).toBe(before);
});

inChrome('without a press the repo is only filled in', async (ship, chrome, button) => {
  const before = count(ship);
  await chrome.goto(ship.readme.with(button('https://github.com/octo/fresh'), '&jump'));
  await chrome.until(says('Sign in with GitHub to deploy octo/fresh.'), 'the start page');
  await chrome.press('Sign in with GitHub');
  await chrome.until(says('Press Deploy to put octo/fresh online.'), 'the question');
  // The other clouds get the same repo.
  expect(await chrome.read("[...document.querySelectorAll('a')].find((a) => a.innerText.trim() === 'Netlify').href")).toBe('https://app.netlify.com/start/deploy?repository=https://github.com/octo/fresh');
  expect(count(ship)).toBe(before);
});

inChrome('an address inside a repo is filled in, and a website is asked for its repo', async (ship, chrome, button) => {
  const before = count(ship);
  await chrome.goto(ship.readme.with(button('https://github.com/octo/fresh/tree/main/apps/web')));
  await chrome.press('Deploy to Flisk Ship');
  await chrome.until(says('Sign in with GitHub to deploy octo/fresh.'), 'the start page');
  await chrome.goto(ship.readme.with(button('https://example.com')));
  await chrome.press('Deploy to Flisk Ship');
  await chrome.until(says('https://example.com does not say where that is.'), 'the question for the repo');
  expect(count(ship)).toBe(before);
});

inChrome('typing another repo takes the press back', async (ship, chrome, button) => {
  const before = count(ship);
  // The list of apps does not answer while the person types.
  let answer;
  ship.hold(new Promise((ok) => { answer = ok; }));
  await chrome.goto(ship.readme.with(button('https://github.com/octo/fresh')));
  await chrome.press('Deploy to Flisk Ship');
  await chrome.until(says('Putting octo/fresh online...'), 'the form');
  await chrome.fill('GitHub repository', 'octo/sh');
  answer();
  await chrome.until(says('Press Deploy to put octo/fresh online.'), 'the question');
  await Bun.sleep(500);
  expect(count(ship)).toBe(before);
});

inChrome('back from the sign-in, another repo on the start page waits for its own press', async (ship, chrome, button) => {
  const before = count(ship);
  await chrome.goto(ship.readme.with(button('https://github.com/octo/fresh')));
  await chrome.press('Deploy to Flisk Ship');
  await chrome.until(says('octo/fresh is live'), 'the live app', 30000);
  // Signed out again with a press that was not used: as after closing GitHub's sign-in.
  await chrome.read("fetch('/auth/signout', { method: 'POST' }).then(() => { sessionStorage.setItem('ship.pressed', String(Date.now())); return true; })");
  await chrome.goto(ship.origin);
  await chrome.fill('GitHub repository', 'octo/other');
  await chrome.press('Sign in with GitHub');
  await chrome.until(says('Press Deploy to put octo/other online.'), 'the question');
  expect(count(ship)).toBe(before + 1);
});
