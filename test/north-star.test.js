import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { lastWeek, northStar } from '../src/north-star.js';
import { fakeD1 } from './d1.js';

const NOW = Date.parse('2026-12-30T12:00:00Z'); // a Wednesday
const IN = '2026-12-23T10:00:00.000Z';
let n = 0;
function add(db, { project = {}, ...deploy } = {}) {
  const id = `p${++n}`;
  const p = { owner: 'ana', repo: 'shop', user_login: 'ana', target: 'fleet', ...project };
  db.raw.run('INSERT INTO projects (id, owner, repo, user_login, target, created_at) VALUES (?, ?, ?, ?, ?, ?)', [id, p.owner, p.repo, p.user_login, p.target, IN]);
  more(db, id, deploy);
  return id;
}
function more(db, id, { status = 'live', created_at = IN, woken = 0, pushed = 0 } = {}) {
  db.raw.run('INSERT INTO deployments (id, project_id, status, created_at, woken, pushed) VALUES (?, ?, ?, ?, ?, ?)', [`d${++n}`, id, status, created_at, woken, pushed]);
}

test('the last whole week is Monday to Monday, also on a Monday and a Sunday', () => {
  const week = { from: '2026-12-21T00:00:00.000Z', to: '2026-12-28T00:00:00.000Z' };
  expect(lastWeek(NOW)).toEqual(week);
  expect(lastWeek(Date.parse('2026-12-28T00:00:00Z'))).toEqual(week);
  expect(lastWeek(Date.parse('2027-01-03T23:59:59Z'))).toEqual(week);
});

test('an app counts once a week when a person or a push put it online', async () => {
  const db = fakeD1();
  const id = add(db);
  more(db, id, { pushed: 1 });
  add(db, { status: 'replaced', pushed: 1 });
  add(db, { status: 'stopped' });
  expect((await northStar({ DB: db }, NOW)).apps).toBe(3);
});

test('what does not count: failed, woken by a visit, practice, other weeks, and our own', async () => {
  const db = fakeD1();
  for (const status of ['failed', 'queued', 'running']) add(db, { status });
  add(db, { woken: 1 });
  add(db, { created_at: '2026-12-20T23:59:59.999Z' });
  add(db, { created_at: '2026-12-28T00:00:00.000Z' });
  add(db, { project: { target: 'practice', user_login: 'practice:abc' } });
  add(db, { project: { user_login: 'Odykyi' } });
  add(db, { project: { owner: 'Flisk-sh', repo: 'platform' } }); // the starter page, under Ana's name
  expect((await northStar({ DB: db }, NOW)).apps).toBe(0);
});

test('anyone can read the number, and it says nothing else', async () => {
  const env = { DB: fakeD1() };
  add(env.DB);
  const ask = async (now) => { const res = await handle(new Request('https://ship.flisk.si/api/north-star'), env, { now }); return [res.status, await res.json()]; };
  const answer = { from: '2026-12-21T00:00:00.000Z', to: '2026-12-28T00:00:00.000Z', apps: 1 };
  expect(await ask(NOW)).toEqual([200, answer]);
  // One look at the table an hour.
  add(env.DB);
  expect((await ask(NOW + 3599_000))[1].apps).toBe(1);
  expect((await ask(NOW + 3600_000))[1].apps).toBe(2);
});
