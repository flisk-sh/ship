// Where a project runs. Each target answers the same four questions, so routes and the deploy job never ask
// "is this Sevalla?":
//   canUse(env, login)                  -> null, or the error a person sees before a project or deploy is made
//   admit(db, project, deploymentId, now) -> true when the queued deployment row was written (false: one is running)
//   run(env, { project, deploymentId, login, secrets })  the deploy itself, inside the Durable Object job
//   remove(env, project, login, opts)   -> null when what the project runs on is gone, or { error, status }
// 'fleet' (a Fleet pod, the default) and 'sevalla' (the owner's own Sevalla account) are the two targets.
import { deploy, retireOldPods } from './deploy.js';
import { fleetClient } from './fleet.js';
import { STOPPED } from './pod.js';
import { hasUserKey, loadUserKey } from './secrets.js';
import { deleteSevallaApp, deploySevalla } from './sevalla.js';
import { uploadToken } from './static-site.js';
import { proxyBase, proxyKey } from './github-proxy.js';

const origin = (env) => env.PUBLIC_ORIGIN || 'https://ship.flisk.si';
const queue = (db, project, deploymentId, now) =>
  db.prepare("INSERT INTO deployments (id, project_id, status, log, created_at) VALUES (?, ?, 'queued', '', ?)").bind(deploymentId, project.id, now).run();

const fleet = {
  name: 'fleet',
  canUse: async () => null,
  admit: async (db, project, deploymentId, now) => { await queue(db, project, deploymentId, now); return true; },
  async run(env, { project, deploymentId, login, secrets }) {
    const upload = env.SESSION_SECRET ? { origin: origin(env), token: await uploadToken(env, deploymentId) } : null;
    const github = env.SECRETS_KEY ? { key: await proxyKey(env, project.id), base: proxyBase(origin(env), project.id) } : null;
    const client = fleetClient(env, login);
    await deploy(project, { db: env.DB, fleet: client, deploymentId, secrets, upload, github });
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
};

const sevalla = {
  name: 'sevalla',
  canUse: async (env, login) => ((await hasUserKey(env.DB, login, 'sevalla')) ? null : 'save your Sevalla API key first'),
  // Two first deploys at once would make two Sevalla apps. The check and the insert are one statement, so two
  // requests cannot both pass it; the one that inserted nothing is refused.
  async admit(db, project, deploymentId, now) {
    const admitted = await db.prepare(`INSERT INTO deployments (id, project_id, status, log, created_at)
      SELECT ?, ?, 'queued', '', ? WHERE NOT EXISTS (SELECT 1 FROM deployments WHERE project_id = ? AND status IN ('queued', 'running'))`)
      .bind(deploymentId, project.id, now, project.id).run();
    return !!admitted?.meta?.changes;
  },
  async run(env, { project, deploymentId, login, secrets }) {
    // The person's own Sevalla key, opened here like the secrets. Without one deploySevalla records the error.
    const key = env.SECRETS_KEY ? await loadUserKey(env, login, 'sevalla').catch(() => null) : null;
    await deploySevalla(project, { db: env.DB, deploymentId, key, secrets });
  },
  // The app on the owner's Sevalla account goes too (it bills). Without the key it cannot, so the project is kept.
  async remove(env, project, login, opts = {}) {
    if (!project.sevalla_app_id) return null;
    const key = env.SECRETS_KEY ? await loadUserKey(env, login, 'sevalla').catch(() => null) : null;
    if (!key) return { error: 'save your Sevalla API key again so ship can delete the Sevalla app; the project was kept', status: 409 };
    const gone = await deleteSevallaApp(key, project.sevalla_app_id, opts.fetchImpl).then(() => true, () => false);
    return gone ? null : { error: 'could not delete the Sevalla app; the project was kept, try again', status: 502 };
  },
};

export const TARGETS = { fleet, sevalla };
export const TARGET_NAMES = Object.keys(TARGETS);
// A stored project without a target (rows from before the column existed) runs on Fleet.
export const targetOf = (project) => TARGETS[project?.target] || fleet;
