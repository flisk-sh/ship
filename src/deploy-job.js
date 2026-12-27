// A deploy runs in a Durable Object, not in the request. A deploy takes minutes and Cloudflare stops a request's
// background work soon after the response, so the job lives on its own object instead.
// An alarm checks 15 minutes later: if the deploy is still open, the pod is stopped and the row marked failed.
// The same alarm then stops a live pod after PODS_STOP_AFTER_MINUTES, so none keeps costing unnoticed (ADR 0009).
// A Sevalla deploy gives up on its own after about 13 minutes of waiting, before the alarm, and deletes a new app itself.
import { fleetClient } from './fleet.js';
import { fillIds } from './people.js';
import { loadSecrets } from './secrets.js';
import { targetOf } from './targets.js';
import { STOPPED } from './pod.js';
import { stopAfterMinutes } from './overview.js';
import { readPlainSite } from './plain-site.js';
import { appLive, askAgain } from './search.js';
import { WATCH_EVERY_MS, checkPushes } from './watch.js';

const CHECK_AFTER_MS = 15 * 60 * 1000;
const RETRY_STOP_MS = 5 * 60 * 1000;

const isPlain = async (project, fetchImpl) => Boolean(await readPlainSite(project, fetchImpl));
// The same question, from a request.
export async function asksNoMachine(env, { owner, repo, folder }, fetchImpl) {
  if (!env.DEPLOY_JOB) return isPlain({ owner, repo, folder }, fetchImpl);
  const job = env.DEPLOY_JOB.get(env.DEPLOY_JOB.idFromName(`plain:${owner}/${repo}`.toLowerCase()));
  return job.fetch('https://job/plain', { method: 'POST', body: JSON.stringify({ owner, repo, folder }) }).then((r) => r.json(), () => false);
}

export class DeployJob {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request) {
    // Is this repository only pages? Asked here, because a request of its own has too little time to unpack an archive (ADR 0047).
    if (new URL(request.url).pathname === '/plain') return Response.json(await isPlain(await request.json()));
    // The one object named 'watch' looks for pushes (ADR 0015).
    if (new URL(request.url).pathname === '/watch') {
      await this.state.storage.put('watch', true);
      if (!(await this.state.storage.getAlarm())) await this.state.storage.setAlarm(Date.now() + WATCH_EVERY_MS);
      return new Response(null, { status: 204 });
    }
    const { project, deploymentId, login } = await request.json();
    await this.state.storage.put('job', { project, deploymentId, login, at: Date.now() });
    await this.state.storage.setAlarm(Date.now() + CHECK_AFTER_MS);
    this.state.waitUntil(this.run(project, deploymentId, login));
    return new Response(null, { status: 202 });
  }

  async run(project, deploymentId, login, opts) {
    try {
      // Opened here, inside the job, so secret values never sit in the job's stored payload.
      const secrets = this.env.SECRETS_KEY ? await loadSecrets(this.env, project.id) : {};
      await targetOf(project).run(this.env, { project, deploymentId, login, secrets }, opts);
    } catch {
      // deploy() already wrote the error into the deployment row
      return;
    }
    // The deploy is over: whatever Search says changes nothing about it.
    await appLive(this.env, project.id, opts).catch(() => {});
  }

  async alarm() {
    const job = await this.state.storage.get('job');
    if (!job) {
      if (!(await this.state.storage.get('watch'))) return;
      // A check that fails must not end the watching.
      const more = await checkPushes(this.env).catch(() => true);
      // The one-time fill of GitHub ids for old rows rides on the same alarm (ADR 0032): no cron, a few logins a turn.
      const unfilled = await fillIds(this.env).catch(() => true);
      const untold = await askAgain(this.env).catch(() => true);
      if (more || unfilled || untold) await this.state.storage.setAlarm(Date.now() + WATCH_EVERY_MS);
      return;
    }
    const row = await this.env.DB.prepare('SELECT status, pod_id, static FROM deployments WHERE id = ?').bind(job.deploymentId).first();
    const after = stopAfterMinutes(this.env) * 60 * 1000;
    if (row && row.status === 'live' && row.pod_id && !row.static && after) {
      const due = (job.at || 0) + after;
      if (Date.now() < due) return this.state.storage.setAlarm(due);
      const res = await fleetClient(this.env, job.login).stop(row.pod_id, 'cleanup').catch(() => ({ status: 0 }));
      // Not confirmed stopped: try again rather than leave it running.
      if (!STOPPED.includes(res.status)) return this.state.storage.setAlarm(Date.now() + RETRY_STOP_MS);
      await this.env.DB.prepare("UPDATE deployments SET status = 'stopped', slept = 1, log = log || ? WHERE id = ?")
        .bind(`pod stopped after ${stopAfterMinutes(this.env)} minutes so it stops costing; opening its link starts it again\n`, job.deploymentId).run();
    }
    if (row && (row.status === 'queued' || row.status === 'running')) {
      if (row.pod_id) await fleetClient(this.env, job.login).stop(row.pod_id, 'cleanup').catch(() => {});
      await this.env.DB.prepare("UPDATE deployments SET status = 'failed', log = log || ? WHERE id = ?")
        .bind('timed out, pod stop requested\n', job.deploymentId).run();
    }
    await this.state.storage.deleteAll();
  }
}
