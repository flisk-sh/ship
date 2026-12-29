// What a person sees when something changes while a page is open, in real Chrome.
import { expect, test } from 'bun:test';
import { chromePath, openChrome } from './chrome.js';
import { fits, says } from './local-ship.js';
import { shipToLookAt } from './look.js';

const browserTest = chromePath || process.env.CI ? test.concurrent : test.skip;
const inChrome = (name, run) => browserTest(name, async () => {
  const ship = shipToLookAt();
  let chrome;
  try {
    chrome = await openChrome({ width: 390, height: 844, mobile: true });
    await run(ship, chrome);
    expect(await chrome.read(fits)).toBe(true);
  } finally {
    await chrome?.close();
    ship.stop();
  }
}, 60000);
const signedIn = (ship, { goto, until }, next) => goto(`${ship.origin}/auth/start?next=${encodeURIComponent(next)}`).then(() => until(`location.pathname === '${next}'`, next));

inChrome('a session that ends during a deploy is said, with a way back', async (ship, chrome) => {
  ship.db.run("UPDATE deployments SET status = 'running', log = 'clone octo/shop' WHERE project_id = ?", [ship.shop]);
  await signedIn(ship, chrome, `/p/${ship.shop}`);
  await chrome.until(says('Putting octo/shop online'), 'the deploy');
  await chrome.until(`!${says('No log yet')}`, 'the first look');
  await chrome.read("fetch('/auth/signout', { method: 'POST' }).then(() => true)");
  await chrome.until(says('Sign in again to see this deploy.'), 'the notice');
  await chrome.press('Sign in');
  await chrome.until(`location.pathname === '/p/${ship.shop}' && ${says('Putting octo/shop online')} && !${says('Sign in again')}`, 'the same page');
});

inChrome('a repo one person typed is not shown to the next', async (ship, chrome) => {
  await chrome.goto(`${ship.origin}/?repo=acme/secret-project`);
  await chrome.press('Sign in with GitHub');
  await chrome.until(says('Press Deploy to put acme/secret-project online.'), 'their repo');
  await chrome.read("fetch('/auth/signout', { method: 'POST' }).then(() => true)");
  Object.assign(ship.person, { login: 'ben', id: 8 });
  await signedIn(ship, chrome, '/new');
  await chrome.until(says('Where it runs'), 'the form');
  expect(await chrome.read("document.body.innerHTML.includes('secret-project')")).toBe(false);
});
