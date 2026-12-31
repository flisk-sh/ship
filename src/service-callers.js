// Which Flisk services may call ship for a person with a signed token, and for what (docs/adr/0028, 0030, 0043, 0052 and 0057, flisk-sh/connectors ADR 0132).
// A change here changes who can put apps online and spend a person's money: keep each list to what the caller uses.
// The public keys are Worker secrets that flisk-sh/secrets sets (FS1_PUB_<CALLER>_<time>). A caller without one is refused.
import { CALLERS as PERSON_CALLERS } from './person-data.js';
import { callersWithKeys, ServiceJwtError, serviceJwtOf, verifyServiceJwt } from './service-jwt.js';

export const CALLERS = {
  // The platform. Every change comes from a button the person pressed there. It cannot delete, or touch settings and keys.
  platform: {
    actions: ['project_list', 'project_create', 'project_deploy', 'project_stop', 'deployment_read', 'deployment_list'],
    why: ['person'],
    // A practice session of the platform (ADR 0151): the same six, on rows of its own, with nothing started (src/practice.js).
    practice: ['project_list', 'project_create', 'project_deploy', 'project_stop', 'deployment_read', 'deployment_list'],
  },
  // The connectors gateway, for agents and the Flisk CLI. A read, or a deploy or a stop the person approved there: one yes covers
  // adding the project and deploying it. Ship cannot check that yes, it believes the gateway (docs/adr/0060).
  connectors: { actions: ['project_list', 'project_create', 'project_deploy', 'project_stop', 'project_look', 'deployment_read'], why: ['approved'] },
  // Flisk Search, once a day: the addresses of the apps whose owner included them (flisk-sh/connectors ADR 0171). It asks as itself.
  search: { actions: ['app_list'], why: ['cleanup'], logins: ['flisk-search'] },
};

const ROUTES = [
  ['GET', /^\/api\/projects$/, 'project_list'],
  ['POST', /^\/api\/projects$/, 'project_create'],
  ['POST', /^\/api\/projects\/[^/]+\/deploy$/, 'project_deploy'],
  ['POST', /^\/api\/projects\/[^/]+\/stop$/, 'project_stop'],
  ['GET', /^\/api\/projects\/[^/]+\/look$/, 'project_look'],
  ['GET', /^\/api\/deployments\/[^/]+$/, 'deployment_read'],
  ['GET', /^\/api\/projects\/[^/]+\/deployments$/, 'deployment_list'],
  ['GET', /^\/service\/apps$/, 'app_list'],
];
// The action a route runs, or null: every other route has none, so no service token opens it.
export const actionOf = (method, path) => ROUTES.find(([m, re]) => m === method && re.test(path))?.[2] ?? null;

const audience = (env) => env.PUBLIC_ORIGIN || 'https://ship.flisk.si';
const seconds = () => Math.floor(Date.now() / 1000);
const refusal = (err) => {
  if (err instanceof ServiceJwtError) return { refused: err.reason };
  throw err;
};

// GET /fs1/check, where flisk-sh/secrets tests a new key before the caller gets it. True when the key is good.
export async function checkKey(env, request, now = seconds()) {
  const testers = Object.fromEntries(Object.entries(callersWithKeys({ ...CALLERS, ...PERSON_CALLERS }, env)).map(([iss, { keys }]) => [iss, { keys, actions: ['check'], why: ['cleanup'] }]));
  try {
    const jwt = serviceJwtOf(request);
    return !!jwt && !!(await verifyServiceJwt(jwt, { callers: testers, aud: audience(env), action: 'check', now }));
  } catch (err) {
    return !refusal(err);
  }
}

// Anything that is not a read runs once per token, so a copied token cannot start a second deploy.
export async function firstUse(db, { jti, exp }, now) {
  await db.prepare('DELETE FROM service_tokens WHERE exp <= ?').bind(now).run();
  const res = await db.prepare('INSERT OR IGNORE INTO service_tokens (jti, exp) VALUES (?, ?)').bind(jti, exp).run();
  return res.meta.changes === 1;
}

// null when the request carries no service token. Else {practice: true, owner, action} for a practice token, else {login, id}, the person it is for (id is their GitHub id, or null when the
// caller did not send it), or {refused: reason}.
export async function serviceCall(env, request, path, now = seconds()) {
  try {
    const jwt = serviceJwtOf(request);
    if (!jwt) return null;
    const got = await verifyServiceJwt(jwt, { callers: callersWithKeys(CALLERS, env), aud: audience(env), action: actionOf(request.method, path), now });
    if (request.method !== 'GET' && !(await firstUse(env.DB, got, now))) return { refused: 'used' };
    // A practice token is never a person: it reaches practice.js and nothing else, under the owner the token names.
    if (got.mode === 'practice') {
      console.log(JSON.stringify({ service: got.iss, action: got.action, why: got.why, jti: got.jti, mode: 'practice' }));
      return { practice: true, owner: got.owner, action: got.action };
    }
    console.log(JSON.stringify({ service: got.iss, login: got.login, action: got.action, why: got.why, jti: got.jti }));
    return { login: got.login, id: got.githubId ?? null };
  } catch (err) {
    return refusal(err);
  }
}
