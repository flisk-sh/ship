// A deploy whose job cannot start ends at once, so its project is not blocked for good.
import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { fakeD1 } from './d1.js';
import { keyEnv } from './fleet-key.js';
import { publicRepo } from './github-fake.js';
import { sessionCookie } from './session.js';

const ID = 'a'.repeat(16);
const opts = { githubFetch: async () => publicRepo(), fetchImpl: async () => Response.json({ pods: [], connections: { upstash: { hint: 'x' } } }) };
const jobs = (start) => ({ idFromName: (n) => n, get: () => ({ fetch: async (url) => (url.endsWith('/start') ? start() : new Response(null, { status: 204 })) }) });

test.each([
  ['throws', () => { throw new Error('Exceeded allowed rows read in Durable Objects free tier.'); }],
  ['answers 500', () => new Response('', { status: 500 })],
])('a job that %s fails the deploy, and the next one may start', async (_, start) => {
  const env = { ...keyEnv, DB: fakeD1(), SESSION_SECRET: 'x'.repeat(40), DEPLOY_JOB: jobs(start) };
  env.DB.raw.run(`INSERT INTO projects (id, owner, repo, user_login, user_id, slug, created_at) VALUES ('${ID}', 'o', 'r', 'octo', 7, 'r-o', 'now')`);
  const headers = { cookie: (await sessionCookie(env, { login: 'octo', id: 7 })).split(';')[0], 'x-flisk-account': '7' };
  const call = async (method, path) => { const res = await handle(new Request(`https://ship.test${path}`, { method, headers }), env, opts); return { status: res.status, body: res.status === 204 ? null : await res.json() }; };

  expect(await call('POST', `/api/projects/${ID}/deploy`)).toEqual({ status: 503, body: { error: expect.stringContaining('The problem is in Ship') } });
  const { id } = env.DB.raw.query('SELECT id FROM deployments').get();
  expect((await call('GET', `/api/deployments/${id}`)).body).toMatchObject({ status: 'failed', reason: expect.stringContaining('could not start this deploy') });

  env.DEPLOY_JOB = jobs(() => new Response(null, { status: 202 }));
  const next = await call('POST', `/api/projects/${ID}/deploy`);
  expect(next.status).toBe(202);
  env.DB.raw.run("UPDATE deployments SET status = 'failed'");
  expect((await call('DELETE', `/api/projects/${ID}`)).status).toBe(204);
});
