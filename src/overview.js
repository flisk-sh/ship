// What the signed-in person has, and what it costs: every project with its latest deploy and the pod behind it.
// Pod facts (provider, size, list price, start and stop times) come from Fleet, which records them per login.
import { deployError } from './deploy-steps.js';
import { owns } from './people.js';
import { fleetClient } from './fleet.js';
import { domainOf } from './domain.js';
import { shortDomainOf } from './short-name.js';
import { databaseNames } from './own-database.js';
import { SHORT_OF_P } from './short-requests.js';

export const DEFAULT_STOP_AFTER_MINUTES = 30;
// Minutes a pod may run before ship stops it; 0 turns the automatic stop off.
export const stopAfterMinutes = (env) => {
  const n = Number(env.PODS_STOP_AFTER_MINUTES ?? DEFAULT_STOP_AFTER_MINUTES);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_STOP_AFTER_MINUTES;
};

// The setting "Show in Flisk Search" is on the pages only when Search listens to Ship (ADR 0057).
export const isSearchOn = (env) => env.FLISK_SEARCH === 'on';

// The most a pod can have cost: list price for all the time it was up. Providers that bill only while the CPU
// works (Upstash) charge less, and a free tier charges nothing.
export function maxCost(pod, now) {
  if (typeof pod.pricePerHour !== 'number') return null;
  // `gone`: the provider ended it by itself, and this is when Fleet noticed (ADR 0031).
  const ended = pod.stopped || pod.gone;
  const end = ended ? Date.parse(ended) : now;
  const hours = Math.max(0, end - Date.parse(pod.started)) / 3600000;
  return Number.isFinite(hours) ? hours * pod.pricePerHour : null;
}

export async function projectList(env, login, { id = null, fetchImpl, now = Date.now() } = {}) {
  const { results: projects = [] } = await env.DB.prepare(`SELECT p.id, p.owner, p.repo, p.slug, ${SHORT_OF_P} AS short, p.target, p.provider, p.folder, p.project_id, p.search FROM projects p WHERE p.user_login = ? AND ${owns('p.')} ORDER BY p.created_at DESC`).bind(login, id, id).all();
  const { results: rows = [] } = await env.DB.prepare(`SELECT d.id, d.project_id, d.pod_id, d.status, d.url, d.static, d.slept, d.pushed, d.pod_databases, d.created_at FROM deployments d
    JOIN projects p ON p.id = d.project_id WHERE p.user_login = ? AND ${owns('p.')} ORDER BY d.created_at DESC, d.rowid DESC`).bind(login, id, id).all();
  // Fleet being away must not hide the projects; their pods then show as unknown.
  const listed = await fleetClient(env, login, fetchImpl).list().catch(() => ({ error: 'unreachable' }));
  const pods = new Map((listed.error ? [] : listed.data?.pods || []).map((p) => [p.id, p]));
  const after = stopAfterMinutes(env);

  return {
    stopAfterMinutes: after,
    podsKnown: !listed.error,
    hasSearch: isSearchOn(env),
    projects: projects.map((p) => {
      const mine = rows.filter((r) => r.project_id === p.id);
      // A push deploy that failed changed nothing: the one before it is still what runs.
      const last = mine.find((r) => !(r.pushed && r.status === 'failed')) || mine[0] || null;
      const live = mine.find((r) => r.status === 'live') || null;
      // Every pod of this project that is still up, not only the latest one: each of them costs.
      const ids = [...new Set(mine.map((r) => r.pod_id).filter(Boolean))];
      const running = ids.map((id) => pods.get(id)).filter((x) => x && x.status === 'running');
      const pod = running[0] || (last?.pod_id ? pods.get(last.pod_id) : null) || null;
      const isStatic = !!live?.static;
      let status = last?.status || null;
      if (status === 'live' && !isStatic && p.target !== 'sevalla' && pod && pod.status !== 'running') status = 'stopped';
      const sleeping = status === 'stopped' && !!last?.slept && p.target !== 'sevalla';
      // The links stay while a push is being deployed: the old pod still answers them.
      const linked = status === 'live' || sleeping || (live && (status === 'queued' || status === 'running'));
      return {
        id: p.id,
        sleeping,
        repo: `${p.owner}/${p.repo}`,
        target: p.target,
        provider: p.provider || null,
        folder: p.folder || null,
        // The Flisk project it is linked to, or null (flisk-sh/connectors ADR 0151).
        fliskProjectId: p.project_id || null,
        // "Show in Flisk Search" (ADR 0057). null: its person was not asked yet.
        search: p.search ?? null,
        deployId: last?.id || null,
        status,
        static: isStatic,
        // The addresses of databases that are lost with the pod (ADR 0042).
        podDatabases: linked && !isStatic ? databaseNames((live || last)?.pod_databases) : [],
        url: status === 'live' ? live?.url || null : null,
        domain: linked ? domainOf(p.slug) : null,
        shortDomain: linked ? shortDomainOf(p.short) : null,
        runningPods: running.length,
        maxCost: ids.reduce((sum, id) => sum + (pods.has(id) ? maxCost(pods.get(id), now) || 0 : 0), 0),
        pod: pod && {
          id: pod.id, provider: pod.provider, cpu: pod.cpu, ram: pod.ram, pricePerHour: pod.pricePerHour,
          started: pod.started, stopped: pod.stopped, status: pod.status, maxCost: maxCost(pod, now),
          stopsAt: pod.status === 'running' && after ? new Date(Date.parse(pod.started) + after * 60000).toISOString() : null,
        },
      };
    }),
  };
}

export const MOST_DEPLOYMENTS = 10;
// The last deploys of one project, newest first. Whose project it is was checked before. The log stays out: it is read one at a time.
export async function lastDeployments(db, projectId) {
  const { results = [] } = await db.prepare(`SELECT id, status, sha, pushed, woken, created_at, CASE WHEN status = 'failed' THEN log END AS log FROM deployments
    WHERE project_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ${MOST_DEPLOYMENTS}`).bind(projectId).all();
  // Only the newest live one is what runs. Sevalla and practice do not mark the ones before it.
  const live = results.find((d) => d.status === 'live');
  const statusOf = (d) => (d.status === 'live' && d !== live ? 'replaced' : d.status);
  // `pushed`: Ship started it by itself after a push. `woken`: after a visit to a sleeping app; a stop forgets that.
  return results.map((d) => ({ id: d.id, status: statusOf(d), startedAt: d.created_at, pushed: !!d.pushed, woken: !!d.woken, commit: d.sha || null, reason: d.status === 'failed' ? deployError(d.log) : null }));
}
