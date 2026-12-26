import { expect, test } from 'bun:test';
import { fakeD1 } from './d1.js';
import { handle } from '../src/index.js';

const get = (address, method = 'GET') => handle(new Request(address, { method }), { DB: fakeD1() });

test('the sitemap lists the start page and robots.txt names the sitemap', async () => {
  const map = await get('https://ship.flisk.si/sitemap.xml');
  expect([map.status, map.headers.get('content-type')]).toEqual([200, 'application/xml; charset=utf-8']);
  expect(Array.from((await map.text()).matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1])).toEqual(['https://ship.flisk.si/']);
  expect(await (await get('https://ship.flisk.si/robots.txt')).text()).toContain('\nSitemap: https://ship.flisk.si/sitemap.xml\n');
  expect(await (await get('https://ship.flisk.si/sitemap.xml', 'HEAD')).text()).toBe('');
});

test("a deployed app's address never gets Ship's sitemap", async () => {
  const answer = await get('https://nobody-has-this.flisk.sh/sitemap.xml');
  expect(answer.status).toBe(404);
  expect(await answer.text()).not.toContain('ship.flisk.si');
});
