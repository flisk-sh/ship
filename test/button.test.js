import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { BUTTON_SVG, isButtonPress } from '../src/button.js';
import { fakeD1 } from './d1.js';

describe('Deploy to Flisk Ship button', () => {
  test('/button.svg is a cacheable SVG with its label for screen readers', async () => {
    const res = await handle(new Request('https://ship.flisk.si/button.svg'), { DB: fakeD1() });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/svg+xml');
    expect(res.headers.get('cache-control')).toContain('max-age=');
    const svg = await res.text();
    expect(svg).toBe(BUTTON_SVG);
    expect(svg).toContain('aria-label="Deploy to Flisk Ship"');
    expect(svg).toContain('height="32"');
    expect(svg).not.toMatch(/<script|href=/i);
  });

  const from = (referer, more = {}) => new Request('https://ship.flisk.si/deploy?url=https://github.com/octo/shop', { headers: { 'sec-fetch-user': '?1', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', referer, ...more } });

  test('a press on GitHub or a Flisk page counts', () => {
    for (const page of ['https://github.com/', 'https://flisk.sh/', 'https://flisk.si/', 'https://platform.flisk.si/']) expect(isButtonPress(from(page))).toBe(true);
  });

  test('anything else does not: another site, a page of somebody at Flisk, a redirect, a frame, an old browser', () => {
    for (const page of ['https://evil.example/', 'https://github.com.evil.example/', 'https://pages.flisk.si/', 'https://shop.flisk.sh/', 'https://shop-octo.app.flisk.si/', 'http://github.com/', '']) expect(isButtonPress(from(page))).toBe(false);
    expect(isButtonPress(from('https://github.com/', { 'sec-fetch-user': '' }))).toBe(false);
    expect(isButtonPress(from('https://github.com/', { 'sec-fetch-dest': 'iframe' }))).toBe(false);
    expect(isButtonPress(new Request('https://ship.flisk.si/deploy', { headers: { referer: 'https://github.com/' } }))).toBe(false);
  });

  test('only /deploy tells its page about the press', async () => {
    const ASSETS = { fetch: async () => new Response('<html lang="en"><body></body></html>') };
    const page = async (path) => (await handle(new Request(`https://ship.flisk.si${path}`, { headers: from('https://github.com/').headers }), { DB: fakeD1(), ASSETS })).text();
    expect(await page('/deploy?url=https://github.com/octo/shop')).toContain('data-click="yes"');
    expect(await page('/?repo=octo/shop')).not.toContain('data-click');
  });
});
