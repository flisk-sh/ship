import { beforeAll, describe, expect, test } from 'bun:test';
import { fleetClient } from '../src/fleet.js';
import { verifyServiceToken } from '../src/service-token.js';

const KID = '202612210923';
const FLEET = 'https://fleet.flisk.si';
let priv, pub;
beforeAll(async () => {
  const p = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const text = async (format, key) => Buffer.from(await crypto.subtle.exportKey(format, key)).toString('base64url');
  [priv, pub] = await Promise.all([text('pkcs8', p.privateKey), text('raw', p.publicKey)]);
});
const recorder = () => {
  const sent = [];
  return { sent, fetchImpl: async (url, init) => (sent.push({ url, ...init }), Response.json({})) };
};
const ACTIONS = ['pod_create', 'pod_list', 'pod_run', 'pod_write_file', 'pod_share', 'pod_stop', 'connections', 'connect_provider', 'disconnect_provider'];
const claims = ({ headers }, action) =>
  verifyServiceToken(headers.authorization.replace('Service ', ''), { callers: { ship: { keys: { [KID]: pub }, actions: ACTIONS, why: ['person', 'cleanup'] } }, aud: FLEET, action, now: Date.now() / 1000 });

describe('calls to fleet', () => {
  test('each one is signed for its own action and person, and carries no shared secret', async () => {
    const { sent, fetchImpl } = recorder();
    const c = fleetClient({ [`FS1_KEY_${KID}`]: priv, FLEET_SERVICE_SECRET: 'shared', FLEET_URL: `${FLEET}/` }, 'octo', fetchImpl);
    const calls = [
      [() => c.start(['e2b']), 'pod_create', 'POST', '/v1/pods'],
      [() => c.list(), 'pod_list', 'GET', '/v1/pods'],
      [() => c.run('a/b', 'ls'), 'pod_run', 'POST', '/v1/pods/a%2Fb/run'],
      [() => c.write('p', 'f', 'x'), 'pod_write_file', 'PUT', '/v1/pods/p/files'],
      [() => c.share('p', 3000), 'pod_share', 'POST', '/v1/pods/p/public'],
      [() => c.stop('p'), 'pod_stop', 'DELETE', '/v1/pods/p'],
      [() => c.connections(), 'connections', 'GET', '/v1/connections'],
      [() => c.connect('e2b', { key: 'k' }), 'connect_provider', 'PUT', '/v1/connections/e2b'],
      [() => c.disconnect('e2b'), 'disconnect_provider', 'DELETE', '/v1/connections/e2b'],
    ];
    expect(calls.map((x) => x[1]).sort()).toEqual([...ACTIONS].sort());
    for (const [go, action, method, path] of calls) {
      await go();
      const req = sent.at(-1);
      expect([req.method, req.url]).toEqual([method, FLEET + path]);
      expect(await claims(req, action)).toMatchObject({ iss: 'ship', login: 'octo', why: 'person' });
      expect(req.headers['x-on-behalf-of']).toBeUndefined();
      expect(JSON.stringify(req)).not.toContain('shared');
    }
    expect(new Set(sent.map((r) => r.headers.authorization)).size).toBe(sent.length);
  });

  test('a stop nobody asked for says cleanup', async () => {
    const { sent, fetchImpl } = recorder();
    await fleetClient({ [`FS1_KEY_${KID}`]: priv }, 'octo', fetchImpl).stop('p', 'cleanup');
    expect((await claims(sent[0], 'pod_stop')).why).toBe('cleanup');
  });

  test('without a key it uses the shared secret', async () => {
    const { sent, fetchImpl } = recorder();
    await fleetClient({ FLEET_SERVICE_SECRET: 'shared' }, 'octo', fetchImpl).list();
    expect(sent[0].headers).toMatchObject({ authorization: 'Bearer shared', 'x-on-behalf-of': 'octo' });
  });
});
