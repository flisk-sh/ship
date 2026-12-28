import { expect, test } from 'bun:test';
import { menuAlert, menuFace, menuSignals, type Project } from '../src/words.ts';

const p = (more: Partial<Project>): Project => ({ id: '1', repo: 'octo/shop', target: 'static', provider: null, folder: null, fliskProjectId: null, deployId: null, status: 'live', sleeping: false, static: true, podDatabases: [], url: 'https://shop-octo.app.flisk.si', domain: null, shortDomain: null, runningPods: 0, maxCost: 0, pod: null, search: null, ...more });

test('the project list says the state and where it answers', () => {
  expect(menuFace(p({}))).toEqual({ id: '1', name: 'octo/shop', about: 'Live at shop-octo.app.flisk.si', status: { variant: 'success', label: 'Live' } });
  expect(menuFace(p({ status: 'failed' })).about).toBe('Failed');
});
test('each screen says its answer only when Ship knows it', () => {
  expect(menuSignals(p({}))).toEqual({ deploy: { text: 'Live', tone: 'good' }, cost: { text: 'Free', tone: 'quiet' } });
  expect(menuSignals(p({ static: false, runningPods: 1, maxCost: 0.24 })).cost?.text).toBe('$0.24 so far');
  expect(menuSignals(p({ static: false })).cost).toBeUndefined();
});
test('a failed deploy is what needs the person', () => {
  expect(menuAlert([p({})])).toBeUndefined();
  expect(menuAlert([p({}), p({ id: '2', repo: 'octo/api', status: 'failed' })])).toEqual({ id: '2', title: 'octo/api did not deploy', detail: undefined, action: 'See why' });
});
