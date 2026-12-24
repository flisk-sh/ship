// Ship's view of platform.flisk.si: "Pick one of your Flisk projects" (flisk-sh/connectors ADR 0151, docs/adr/0034).
// Every call is signed for one person and one action (a JWT, ADR 0129), and the person is found there by their GitHub id.
// Ship works the same without it. It asks only when the Worker has the PLATFORM binding and a key from flisk-sh/secrets, waits
// 2 seconds, keeps an answer for 60 seconds, and on any failure says "not available". A save never waits for the platform.
import { newestKey, signServiceJwt } from './service-jwt.js';

export const ORIGIN = 'https://platform.flisk.si';
export const WAIT_MS = 2000;
export const KEEP_MS = 60_000;
const MAX_KEPT = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isProjectId = (id) => typeof id === 'string' && UUID.test(id);

// By GitHub id: the answer of the last 60 seconds, or null for "did not answer". A failure is kept as long as a good answer, so a
// platform that is down is not asked again for every page.
const kept = new Map();
// The last good answer, whatever its age. A save looks only here: it never asks the platform and never waits for it.
const lastGood = new Map();
export const forgetPlatform = () => { kept.clear(); lastGood.clear(); };

// A project of the platform, as far as Ship uses it: its id, its name and its repository. Anything else is ignored.
const readProject = (p) => (isProjectId(p?.id) && typeof p.name === 'string' && typeof p.repo === 'string' ? { id: p.id, name: p.name, repo: p.repo } : null);

// who is { login, id }. Without the GitHub id, a binding or a key nothing is sent.
export function platformClient(env, who, { fetchImpl, now = Date.now, waitMs = WAIT_MS } = {}) {
  const key = newestKey(env);
  const send = fetchImpl ?? (env.PLATFORM ? (req) => env.PLATFORM.fetch(req) : null);
  const ready = Boolean(send && key && who?.id && who?.login);
  const call = async (action, body) => {
    const jwt = await signServiceJwt({ iss: 'ship', kid: key.kid, aud: ORIGIN, login: who.login, githubId: who.id, action, why: 'person' }, key.privateKey, now() / 1000);
    const req = new Request(`${ORIGIN}/service/projects`, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${jwt}`, 'content-type': 'application/json', 'user-agent': 'flisk-ship' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(waitMs),
    });
    // The signal ends the call itself; the race is for a fetch that does not look at it.
    const res = await Promise.race([send(req), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), waitMs))]);
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  return {
    ready,
    // The person's projects as [{ id, name, repo }], or null when the platform could not be asked or did not answer well.
    async list() {
      if (!ready) return null;
      const hit = kept.get(who.id);
      if (hit && now() - hit.at < KEEP_MS) return hit.projects;
      let projects = null;
      try {
        const { status, data } = await call('project_list');
        if (status === 200 && Array.isArray(data?.projects)) projects = data.projects.map(readProject).filter(Boolean);
      } catch {
        projects = null;
      }
      if (kept.size >= MAX_KEPT) { kept.clear(); lastGood.clear(); }
      kept.set(who.id, { at: now(), projects });
      if (projects) lastGood.set(who.id, projects);
      return projects;
    },
    // What the platform last said, or null. Nothing is sent.
    known: () => lastGood.get(who?.id) ?? null,
    // "Save to my projects": a repository the person pressed the button for. { project, added } or { error } in words.
    async add(repo) {
      const down = { error: 'Flisk Platform did not answer. Your project is not saved there. Try again later.' };
      if (!ready) return down;
      try {
        const { status, data } = await call('project_add', { repo });
        const project = status === 200 || status === 201 ? readProject(data?.project) : null;
        kept.delete(who.id);
        if (project) return { project, added: data.added === true };
        return status === 409 && typeof data?.error === 'string' ? { error: data.error } : down;
      } catch {
        return down;
      }
    },
  };
}
