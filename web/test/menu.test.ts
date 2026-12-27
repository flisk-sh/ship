// The menu is a copy from flisk-sh/portal-template (kit/). These check, in this site, what its menu relies on.
import { expect, test } from 'bun:test';
import { FolderIcon } from '@heroicons/react/24/outline';
import { FAMILY, readFamily } from '../kit/family.ts';
import { defineThings } from '../kit/things.ts';

const site = { name: 'New', href: 'https://new.flisk.si/', picture: 'new-thing', about: 'A new portal' };

test('the header adds a site with one line', () => {
  expect(readFamily({ portals: [site], more: [site] })).toEqual({ portals: [site], more: [site] });
});

test('a part that is not whole, or leads away from https, keeps the list of the kit', () => {
  for (const bad of [undefined, null, 'x', { portals: [], more: [null] }, { portals: [{ ...site, href: 'javascript:alert(1)' }], more: [{ ...site, picture: '../x' }] }]) expect(readFamily(bad)).toEqual(FAMILY);
  expect(readFamily({ portals: [site] })).toEqual({ portals: [site], more: FAMILY.more });
});

test('the menu knows that a list is still being read, and shows each thing with its website', () => {
  const things = defineThings({ base: '/p', screens: [{ part: '', label: 'Overview', icon: FolderIcon }] });
  const words = { label: 'Your project', placeholder: 'Choose' };
  expect(things.live(null, '/', words).isLoading).toBe(true);
  const read = things.live([{ id: 'a', name: 'A', about: 'a.example.com' }], '/', words);
  expect([read.isLoading, read.scope?.options[0]?.about]).toEqual([false, 'a.example.com']);
});

test('a thing keeps its status dot in the list to choose from', () => {
  const things = defineThings({ base: '/p', screens: [{ part: '', label: 'Overview', icon: FolderIcon }] });
  const status = { variant: 'success' as const, label: 'Live' };
  expect(things.live([{ id: 'a', name: 'A', status }], '/p/a', { label: 'Your project', placeholder: 'Choose' }).scope?.options[0]?.status).toEqual(status);
});
