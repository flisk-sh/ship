import { expect, test } from 'bun:test';
import { costLine, deployButton, isWholeRepo, linkOf, money, repoName, since, stateOf, totalLine, withRun, type Project, type Run } from '../src/words.ts';

const project = (more: Partial<Project> = {}): Project => ({ id: 'p1', repo: 'octo/shop', target: 'fleet', provider: null, folder: null, fliskProjectId: null, deployId: 'd1', status: 'live', sleeping: false, static: false, podDatabases: [], url: null, domain: null, shortDomain: null, runningPods: 0, maxCost: 0, pod: null, search: 'on', ...more });
const run = (more: Partial<Run> = {}): Run => ({ id: 'd1', projectId: 'p1', target: 'fleet', status: 'live', url: 'https://pod', domain: 'https://long', shortDomain: null, log: 'x', static: false, podDatabases: ['DATABASE_URL'], startedAt: '2026-01-01', ...more });

test('a pasted GitHub address becomes owner/repo', () => {
  for (const v of ['octo/shop', ' octo/shop/ ', 'https://github.com/octo/shop', 'github.com/octo/shop.git', 'https://www.github.com/octo/shop/tree/main/docs?x=1#a']) expect(repoName(v)).toBe('octo/shop');
  // Anything else goes to the server as typed, which refuses it.
  expect(repoName('https://example.com/octo/shop')).toBe('https://example.com/octo/shop');
});

test('a page on GitHub Pages names its repo', () => {
  expect(repoName('https://octo.github.io/shop/')).toBe('octo/shop');
  expect(repoName('https://octo.github.io')).toBe('octo/octo.github.io');
});

test('only a repo itself is enough to deploy by one press', () => {
  for (const v of ['octo/shop', 'https://github.com/octo/shop', 'https://github.com/octo/shop/']) expect(isWholeRepo(v)).toBe(true);
  for (const v of ['https://github.com/octo/shop/tree/main/web', 'https://octo.github.io/shop', 'https://example.com', '']) expect(isWholeRepo(v)).toBe(false);
  expect(deployButton('octo/shop')).toBe('[![Deploy to Flisk Ship](https://ship.flisk.si/button.svg)](https://ship.flisk.si/deploy?url=https://github.com/octo/shop)');
});

test('a running deploy says how the project is, until the list knows how it ended', () => {
  expect(withRun(project({ status: 'running' }), run())).toMatchObject({ status: 'live', domain: 'https://long', podDatabases: ['DATABASE_URL'] });
  // The pod was stopped since: the deploy is still "live" in its own row, the project is not.
  expect(withRun(project({ status: 'stopped' }), run()).status).toBe('stopped');
  // What an older deploy said is not said of this one.
  expect(withRun(project({ status: 'queued', deployId: 'd2' }), run({ status: 'failed' })).status).toBe('queued');
});

test('the short link is shown first', () => {
  expect(linkOf(project({ url: 'u', domain: 'd', shortDomain: 's' }))).toBe('s');
  expect(linkOf(project({ url: 'u', domain: 'd' }))).toBe('d');
});

test('states and costs in words', () => {
  expect(stateOf(project({ status: 'running' }), 2).word).toBe('Building');
  expect(stateOf(project({ status: 'stopped', sleeping: true })).word).toBe('Asleep');
  expect([money(null), money(0), money(0.004), money(1.2)]).toEqual(['unknown', '$0.00', 'under $0.01', '$1.20']);
  expect(costLine(project({ static: true }))).toContain('free');
  const pod = { id: 'x', provider: 'upstash', cpu: 2, ram: 4, pricePerHour: 0.1, started: '2026-01-01T00:00:00Z', stopped: null, status: 'running', stopsAt: '2026-01-01T00:30:00Z' };
  expect(costLine(project({ pod, maxCost: 0.02 }), Date.parse('2026-01-01T00:10:00Z'))).toBe('Upstash Box $0.1/h, so far at most $0.02, stops in 20 min');
  expect(totalLine([project({ runningPods: 1, maxCost: 0.5 }), project()])).toBe('1 pod running, at most $0.50 so far');
  expect(since('2026-01-01T00:00:00Z', Date.parse('2026-01-01T00:01:05Z'))).toBe('1 min 5 s');
});
