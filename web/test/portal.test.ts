// The portal: the shared kit, the menu, and that the Worker knows every address (docs/adr/0046).
import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { DEFAULT_STOP_AFTER_MINUTES } from '../../src/overview.js';
import { whyNot } from '../../src/fleet-providers.js';
import { isPage } from '../../src/pages.js';
import { findScreen, menuPaths } from '../kit/config.ts';
import portal from '../portal.config.tsx';
import { fingerprint, stampOf } from '../scripts/kit.ts';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (f: string) => readFileSync(root + f, 'utf8');

test('the kit was not edited by hand', () => {
  // Change it in flisk-sh/portal-template, then run `bun run kit update` here.
  expect(stampOf(`${root}kit`)).toBe(fingerprint(`${root}kit`));
});

test('every menu item leads to a screen, and no address is used twice', () => {
  for (const to of menuPaths(portal.menu)) expect(findScreen(portal.screens, to)?.screen.path).toBe(to);
  expect(findScreen(portal.screens, portal.create!.to)).not.toBeNull();
  expect(new Set(portal.screens.map((s) => s.path)).size).toBe(portal.screens.length);
});

test('the Worker answers every screen, and nothing else, as a page', () => {
  for (const s of portal.screens) expect([s.path, isPage(s.path.replace(':id', '00000000000000a1'))]).toEqual([s.path, true]);
  for (const path of ['/nope', '/p/x', '/p/00000000000000a1/nope', '/api/me', '/_ship/x.js']) expect([path, isPage(path)]).toEqual([path, false]);
});

test('only the start page is open to visitors', () => {
  expect(portal.screens.filter((s) => !s.needsSignIn).map((s) => s.path)).toEqual(['/']);
});

test('there is no stylesheet except those of the kit', () => {
  const files = ['src', 'kit', 'public'].flatMap((d) => readdirSync(root + d, { recursive: true }).map((f) => `${d}/${f}`));
  expect(files.filter((f) => /\.(css|scss|less|html?)$/.test(f)).sort()).toEqual(['kit/flisk-sans.css', 'kit/flisk.css', 'kit/show.css']);
});

test('the words on the pages are true for the server', () => {
  expect(read('src/pages/Home.tsx')).toContain(`stops after ${DEFAULT_STOP_AFTER_MINUTES} minutes`);
  expect(read('src/ConnectProvider.tsx')).toContain("const FIRST = 'upstash'");
  expect(whyNot('upstash')).toBeNull();
});

test('the drawing of the first page is safe, small and still for a person who asked for less motion', () => {
  const svg = readFileSync(new URL('../src/opening.svg', import.meta.url), 'utf8');
  expect(svg).toStartWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 400">');
  expect(svg).not.toMatch(/<script|<image|href=|\son\w+=/);
  expect(svg.length).toBeLessThan(8000);
  expect((svg.split('prefers-reduced-motion: no-preference')[0] ?? '')).not.toContain('animation');
});

test('the row for approvers has a picture, like every other row of the menu', () => {
  const row = read('src/ship.tsx').match(/\{ label: 'Name requests'[^}]*\}/)?.[0];
  expect(row).toContain("picture: 'checks'");
});

test('the title names Flisk, and the page says what Ship does without JavaScript', () => {
  const html = readFileSync(`${root}index.html`, 'utf8');
  expect(html).toMatch(/<title>[^<]*Flisk/);
  const text = /<noscript>([\s\S]*)<\/noscript>/.exec(html)![1]!.replace(/<style>[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ');
  expect(text.trim().split(/\s+/).length).toBeGreaterThanOrEqual(50);
});
