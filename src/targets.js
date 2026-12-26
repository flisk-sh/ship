// Where a project runs. Each target answers the same four questions, so routes and the deploy job never ask
// "is this Sevalla?":
//   canUse(env, login, id)              -> null, or the error a person sees before a project or deploy is made
//   ready(env, project, login, opts)   -> null, or { error, status, needs } when a deploy the person asks for could only fail
//   admit(db, project, deploymentId, now) -> true when the queued deployment row was written (false: one is running)
//   run(env, { project, deploymentId, login, secrets }, opts)  the deploy itself, inside the Durable Object job
//   remove(env, project, login, opts)   -> null when what the project runs on is gone, or { error, status }
//   stop(env, project, login, opts)     -> the same, but the project stays: nothing of it keeps running
// 'fleet' (a Fleet pod, the default) and 'sevalla' (the owner's own Sevalla account) are the two targets.
import { deploy, retireOldPods } from './deploy.js';
import { connectedProviders, freeOrder } from './fleet-providers.js';
import { fleetClient } from './fleet.js';
import { STOPPED } from './pod.js';
import { hasUserKey, loadUserKey } from './secrets.js';
import { deleteSevallaApp, deploySevalla } from './sevalla.js';
import { uploadToken } from './static-site.js';
import { readPlainSite } from './plain-site.js';
import { privateSource } from './private-repo.js';
import { proxyBase, proxyKey } from './github-proxy.js';

const origin = (env) => env.PUBLIC_ORIGIN || 'https://ship.flisk.si';
// The check and the insert are one statement, so two requests cannot both pass it.
async function queueIfIdle(db, project, deploymentId, now) {
  const admitted = await db.prepare(`INSERT INTO deployments (id, project_id, status, log, created_at)
    SELECT ?, ?, 'queued', '', ? WHERE NOT EXISTS (SELECT 1 FROM deployments WHERE project_id = ? AND status IN ('queued', 'running'))`)
    .bind(deploymentId, project.id, now, project.id).run();
  return !!admitted?.meta?.changes;
}

const fleet = {
  name: 'fleet',
  canUse: async () => null,
  // The same choice run() makes, asked before a deploy is queued, so the person is told what to connect instead of
  // finding "no free provider" in the log of a failed deploy.
  async ready(env, project, login, opts = {}) {
    const connected = await connectedProviders(env, login, opts.fetchImpl).catch(() => null);
    if (!connected) return { error: 'could not read your providers from Fleet, try again', status: 502 };
    if (freeOrder(connected, project.provider || null).length) return null;
    const error = project.provider && freeOrder(connected).length
      ? 'the provider chosen for this project is not connected; connect it, or set the project back to Automatic in Details'
      : 'connect a free provider first; your app runs there';
    return { error, status: 409, needs: 'provider' };
  },
  // One deploy at a time: a second one would start a second pod that nothing may ever stop.
  admit: queueIfIdle,
  async run(env, { project, deploymentId, login, secrets }, opts = {}) {
    const upload = env.SESSION_SECRET ? { origin: origin(env), token: await uploadToken(env, deploymentId) } : null;
    const github = env.SECRETS_KEY ? { key: await proxyKey(env, project.id), base: proxyBase(origin(env), project.id) } : null;
    const client = fleetClient(env, login);
    // Only the person's own free providers. When Fleet cannot say which are connected, nothing is started.
    const order = freeOrder(await connectedProviders(env, login).catch(() => []), project.provider || null);
    await deploy(project, { db: env.DB, fleet: client, deploymentId, secrets, upload, github, order, plain: () => readPlainSite(project, opts.githubFetch), source: () => privateSource(env, project, login, { origin: origin(env), deploymentId, fetchImpl: opts.githubFetch }) });
    await retireOldPods(env.DB, client, project.id, deploymentId).catch(() => {});
  },
  // Every pod the project ever had; a pod that cannot be confirmed stopped keeps the project, so it can be retried.
  async remove(env, project, login, opts = {}) {
    const pods = await env.DB.prepare('SELECT DISTINCT pod_id FROM deployments WHERE project_id = ? AND pod_id IS NOT NULL').bind(project.id).all();
    const stop = opts.stopPod || ((podId) => fleetClient(env, login).stop(podId));
    for (const { pod_id: podId } of pods.results || []) {
      const res = await stop(podId).catch(() => ({ status: 0 }));
      if (!STOPPED.includes(res.status)) return { error: 'could not stop a pod; the project was kept, try again', status: 502 };
    }
    return null;
  },
  async stop(env, project, login, opts = {}) {
    const left = await fleet.remove(env, project, login, opts);
    if (left) return { error: 'could not stop a pod, try again', status: left.status };
    // A site stored on ship (static) needs no pod and stays live.
    await env.DB.prepare("UPDATE deployments SET status = 'stopped', log = log || ? WHERE project_id = ? AND status = 'live' AND static = 0")
      .bind('pod stopped by you\n', project.id).run();
    // Stopped by the owner: no visit may wake it (ADR 0014).
    await env.DB.prepare('UPDATE deployments SET slept = 0, woken = 0 WHERE project_id = ?').bind(project.id).run();
    return null;
  },
};

const sevalla = {
  name: 'sevalla',
  canUse: async (env, login, id) => ((await hasUserKey(env.DB, login, 'sevalla', id)) ? null : 'save your Sevalla API key first'),
  ready: async () => null,
  // Two first deploys at once would make two Sevalla apps. The check and the insert are one statement, so two
  // requests cannot both pass it; the one that inserted nothing is refused.
  admit: queueIfIdle,
  stop: async () => ({ error: 'Sevalla apps are stopped in your Sevalla account; deleting the project here deletes the app', status: 400 }),
  async run(env, { project, deploymentId, login, secrets }) {
    // The person's own Sevalla key, opened here like the secrets. Without one deploySevalla records the error.
    const key = env.SECRETS_KEY ? await loadUserKey(env, login, 'sevalla', project.user_id).catch(() => null) : null;
    await deploySevalla(project, { db: env.DB, deploymentId, key, secrets });
  },
  // The app on the owner's Sevalla account goes too (it bills). Without the key it cannot, so the project is kept.
  async remove(env, project, login, opts = {}) {
    if (!project.sevalla_app_id) return null;
    const key = env.SECRETS_KEY ? await loadUserKey(env, login, 'sevalla', project.user_id).catch(() => null) : null;
    if (!key) return { error: 'save your Sevalla API key again so ship can delete the Sevalla app; the project was kept', status: 409 };
    const gone = await deleteSevallaApp(key, project.sevalla_app_id, opts.fetchImpl).then(() => true, () => false);
    return gone ? null : { error: 'could not delete the Sevalla app; the project was kept, try again', status: 502 };
  },
};

// A practice project (flisk-sh/connectors ADR 0151, lane B3). It shows the steps of a deploy and starts nothing: no Fleet call, no
// Sevalla, no GitHub write, no public route, no cost. It is not in TARGETS, so nobody can ask for it as an ordinary target.
const practice = {
  name: 'practice',
  canUse: async () => null,
  ready: async () => null,
  admit: queueIfIdle,
  // The steps are written as time goes by, when the deploy is read (src/practice.js). There is no job and nothing to stop.
  run: async () => {},
  remove: async () => null,
  async stop(env, project) {
    await env.DB.prepare("UPDATE deployments SET status = 'stopped', log = log || ? WHERE project_id = ? AND status = 'live'").bind('stopped by you (practice: nothing was running)\n', project.id).run();
    return null;
  },
};

export const TARGETS = { fleet, sevalla };
export const TARGET_NAMES = Object.keys(TARGETS);
// A stored project without a target (rows from before the column existed) runs on Fleet.
export const targetOf = (project) => (project?.target === 'practice' ? practice : TARGETS[project?.target] || fleet);
