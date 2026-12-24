// Problems of Ship go to Flisk Traces (flisk-sh/connectors ADR 0149). Problems of the apps people deployed do not.
import { expect, test } from 'bun:test';
import worker from '../src/index.js';
import { sessionCookie } from './session.js';

// Every question to the database fails, with a name in the message.
const visit = async (url, headers = {}) => {
  const rows = [], work = [];
  const env = {
    PUBLIC_ORIGIN: 'https://ship.flisk.si', SESSION_SECRET: 'test-only',
    DB: { prepare() { throw new Error('D1 is down for "acme/shop"'); } },
    TRACES: { report: async (r) => { rows.push(r); return { ok: true }; } },
  };
  const cookie = (await sessionCookie(env, { login: 'ana', id: 7 })).split(';')[0];
  const answer = await worker.fetch(new Request(url, { headers: { cookie, ...headers } }), env, { waitUntil: (p) => work.push(p) }).catch((e) => e);
  await Promise.all(work);
  return { answer, rows };
};

test('an error of Ship is one row, without the name in the message', async () => {
  const { rows } = await visit('https://ship.flisk.si/api/projects?repo=acme/shop', { 'x-flisk-account': '7' });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ route: '/api/projects', kind: 'error', why: 'Error: D1 is down for [text]' });
  expect(JSON.stringify(rows)).not.toContain('acme');
});

test('an error on the host of a deployed app is not sent', async () => {
  const { answer, rows } = await visit('https://shop.flisk.sh/orders/jane');
  expect(answer).toBeInstanceOf(Error); // it did fail
  expect(rows).toEqual([]);
});
