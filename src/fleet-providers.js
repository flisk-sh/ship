// The person's own pod providers. Keys are stored sealed by Fleet under their login and only pass through ship.
// Ship starts pods only on providers that are free to use and can give an app a public link (ADR 0010).
import { fleetClient } from './fleet.js';
import { FACTS } from './fleet-providers.generated.js';

// Free plans that renew go first, biggest allowance first; one-time credits after them.
const RENEWING = ['freestyle', 'upstash', 'vercel', 'tensorlake'];
const rank = (id) => {
  const i = RENEWING.indexOf(id);
  return i >= 0 ? i : FACTS[id].free === 'monthly' ? RENEWING.length : RENEWING.length + 1;
};

// Why ship will not start a pod on a provider, or null when it can.
export function whyNot(id) {
  const f = FACTS[id];
  if (!f) return 'ship does not know this provider';
  if (f.blocked) return 'cannot be used at the moment';
  if (!f.free) return 'has no free plan';
  if (f.card === true) return 'asks for a payment card';
  if (!f.link) return 'cannot give an app a public link yet';
  return null;
}

// The order Fleet tries: what this person connected and ship can use. A project's own choice is used alone.
export function freeOrder(connected, chosen = null) {
  const usable = connected.filter((id) => !whyNot(id)).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  if (!chosen) return usable;
  return usable.includes(chosen) ? [chosen] : [];
}

async function connections(env, login, fetchImpl) {
  const res = await fleetClient(env, login, fetchImpl).connections();
  if (res.error) throw new Error(res.error);
  return res.data?.connections || {};
}

export async function connectedProviders(env, login, fetchImpl) {
  return Object.keys(await connections(env, login, fetchImpl));
}

export async function providerList(env, login, fetchImpl) {
  const have = await connections(env, login, fetchImpl);
  const order = freeOrder(Object.keys(have));
  return {
    order,
    providers: Object.entries(FACTS)
      .filter(([id, f]) => have[id] || !f.blocked)
      .map(([id, f]) => ({ id, label: f.label, credit: f.credit, free: f.free, keyPage: f.keyPage, fields: f.fields, connected: !!have[id], hint: have[id]?.hint || null, whyNot: whyNot(id) }))
      .sort((a, b) => b.connected - a.connected || !!a.whyNot - !!b.whyNot || rank(a.id) - rank(b.id) || a.label.localeCompare(b.label)),
  };
}
