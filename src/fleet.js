// ship's view of fleet.flisk.si, adapted from flisk-sh/chat src/fleet.js.
// Every call is signed for one person and one action (a JWT, docs/adr/0027-sign-calls-to-fleet.md). The login only ever comes from an
// authenticated person. Until flisk-sh/secrets has given ship a key, fleet features answer "not set up" and no call is made.
import { newestKey, signServiceJwt } from './service-jwt.js';

const ROUTES = {
  pod_create: ['POST', '/v1/pods'],
  pod_list: ['GET', '/v1/pods'],
  pod_run: ['POST', '/v1/pods/{id}/run'],
  pod_write_file: ['PUT', '/v1/pods/{id}/files'],
  // A 501 means the provider cannot give a port a public URL.
  pod_share: ['POST', '/v1/pods/{id}/public'],
  pod_stop: ['DELETE', '/v1/pods/{id}'],
  connections: ['GET', '/v1/connections'],
  connect_provider: ['PUT', '/v1/connections/{id}'],
  disconnect_provider: ['DELETE', '/v1/connections/{id}'],
};

const NOT_SET_UP = 'fleet is not set up on this copy of Ship yet';

async function proof(env, base, login, action, why) {
  const key = newestKey(env);
  if (!key) return null;
  const token = await signServiceJwt({ iss: 'ship', kid: key.kid, aud: new URL(base).origin, login, action, why }, key.privateKey, Date.now() / 1000);
  return { authorization: `Bearer ${token}` };
}

export function fleetClient(env, login, fetchImpl = fetch) {
  const base = (env.FLEET_URL || 'https://fleet.flisk.si').replace(/\/$/, '');
  const call = async (action, id, body, why = 'person') => {
    const [method, path] = ROUTES[action];
    const proven = await proof(env, base, login, action, why);
    if (!proven) return { status: 503, data: {}, error: NOT_SET_UP };
    const res = await fetchImpl(`${base}${path.replace('{id}', () => encodeURIComponent(id))}`, {
      method,
      headers: { ...proven, 'content-type': 'application/json', 'user-agent': 'flisk-ship' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data, error: res.status >= 400 ? data.error || `fleet answered ${res.status}` : null };
  };
  return {
    // project: the Flisk project the computer is for, so that the person's usage names it (flisk-sh/connectors ADR 0177).
    start: async (order = [], project = null) => call('pod_create', '', { cpu: 2, ram: 4, public: true, ...(order.length ? { order } : {}), ...(project ? { project } : {}) }),
    run: async (id, command, timeout = 60) => call('pod_run', id, { command, timeout }),
    write: async (id, path, content) => call('pod_write_file', id, { path, content }),
    share: async (id, port, startup) => call('pod_share', id, { port, startup }),
    // why: 'cleanup' when ship stops a pod by itself and no person asked.
    stop: async (id, why) => call('pod_stop', id, undefined, why),
    // This login's pods, with provider, size, list price, start and stop times.
    list: async () => call('pod_list'),
    // The login's provider keys, stored sealed by Fleet. It answers which are connected, never a key.
    connections: async () => call('connections'),
    connect: async (provider, fields) => call('connect_provider', provider, fields),
    disconnect: async (provider) => call('disconnect_provider', provider),
  };
}
