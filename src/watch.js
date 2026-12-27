// A push redeploys a running app by itself (ADR 0015). Ship asks GitHub for each live project's newest commit over
// the git protocol, which needs no token, no webhook and no API quota. A sleeping app needs none of this: waking it
// clones the newest code anyway.
import { targetOf } from './targets.js';
import { NOT_THEIRS } from './people.js';
import { readRepoFor } from './private-repo.js';
import { startJob } from './wake.js';

export const WATCH_EVERY_MS = 2 * 60 * 1000;
export const PUSHES_PER_DAY = 10;
// Free Workers allow 50 outgoing requests in one run; the longest unchecked projects go first.
const PER_RUN = 20;
// A private repository takes five (ADR 0045). The id fill on the same alarm needs some too.
const STOP_AT = 35;

// The watcher is one Durable Object with an alarm; waking it again while it runs changes nothing.
export async function startWatch(env) {
  if (!env.DEPLOY_JOB) return;
  await env.DEPLOY_JOB.get(env.DEPLOY_JOB.idFromName('watch')).fetch('https://job/watch', { method: 'POST' }).catch(() => {});
}

// Flisk Platform's starter page, under many people's names (flisk-sh/platform worker/starter.js). A push to that repository is about the
// platform and not about the page, and would deploy every copy again.
const IS_STARTER = "(lower(p.owner) = 'flisk-sh' AND lower(p.repo) = 'platform' AND COALESCE(p.folder, '') = 'starters/page')";

// Returns whether there is still anything to watch.
export async function checkPushes(env, opts = {}, now = Date.now()) {
  const { results: projects = [] } = await env.DB.prepare(`SELECT p.id, p.owner, p.repo, p.slug, p.target, p.sevalla_app_id, p.provider, p.folder, p.user_login, p.user_id FROM projects p
    WHERE COALESCE(p.target, 'fleet') = 'fleet' AND p.user_id IS NOT ${NOT_THEIRS} AND NOT ${IS_STARTER} AND EXISTS (SELECT 1 FROM deployments d WHERE d.project_id = p.id AND d.status IN ('live', 'queued', 'running'))
    ORDER BY COALESCE(p.checked_at, '') LIMIT ${PER_RUN}`).all();

  let requests = 0;
  const counted = (...a) => { requests++; return (opts.fetchImpl || fetch)(...a); };
  for (const { user_login: login, ...project } of projects) {
    if (requests >= STOP_AT) break;
    await env.DB.prepare('UPDATE projects SET checked_at = ? WHERE id = ?').bind(new Date(now).toISOString(), project.id).run();
    if (!(await env.DB.prepare("SELECT 1 AS up FROM deployments WHERE project_id = ? AND status = 'live' LIMIT 1").bind(project.id).first())) continue;
    const last = await env.DB.prepare('SELECT id, status, sha FROM deployments WHERE project_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').bind(project.id).first();
    if (last.status === 'queued' || last.status === 'running') continue;
    const { sha: head } = await readRepoFor(env, project, login, counted);
    if (!head || head === last.sha) continue;
    // A deploy from before ship recorded commits: remember where the repository is now.
    if (!last.sha) {
      await env.DB.prepare('UPDATE deployments SET sha = ? WHERE id = ?').bind(head, last.id).run();
      continue;
    }
    const { pushes } = await env.DB.prepare('SELECT COUNT(*) AS pushes FROM deployments WHERE project_id = ? AND pushed = 1 AND created_at > ?')
      .bind(project.id, new Date(now - 24 * 3600 * 1000).toISOString()).first();
    const target = targetOf(project);
    if (pushes >= PUSHES_PER_DAY || (await target.canUse(env, login, project.user_id))) continue;
    const deploymentId = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (!(await target.admit(env.DB, project, deploymentId, new Date(now).toISOString()))) continue;
    // The commit is recorded at once, so a deploy that fails is not repeated for the same push.
    await env.DB.prepare('UPDATE deployments SET pushed = 1, sha = ? WHERE id = ?').bind(head, deploymentId).run();
    await startJob(env, { project, deploymentId, login }, opts);
  }
  return projects.length > 0;
}
