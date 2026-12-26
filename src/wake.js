// A stopped app wakes when somebody opens it, so nobody has to press Start (ADR 0014). Ship stops a pod after
// PODS_STOP_AFTER_MINUTES and marks that deploy 'slept'; the next page visit to its name deploys it again.
import { NOT_THEIRS } from './people.js';
import { targetOf } from './targets.js';

export const WAKES_PER_DAY = 8;
const RETRY_AFTER_MS = 10 * 60 * 1000;

export const NOT_STARTED = 'Ship could not start this deploy. The problem is in Ship, not in your app. Try again later';
// True when the job has the deploy. When it could not take it (its storage has a daily limit), nothing would ever end the deployment:
// a queued one blocks the next deploy, stop and delete of its project. So it ends here.
export async function startJob(env, payload, opts = {}) {
  const start = opts.startJob || (() => env.DEPLOY_JOB.get(env.DEPLOY_JOB.idFromName(payload.deploymentId)).fetch('https://job/start', { method: 'POST', body: JSON.stringify(payload) }));
  try {
    const res = await start(payload);
    if (!res || res.ok !== false) return true;
    console.error(`deploy job answered ${res.status}`);
  } catch (err) {
    console.error(`deploy job did not start: ${err?.message}`);
  }
  await env.DB.prepare("UPDATE deployments SET status = 'failed', log = log || ? WHERE id = ? AND status = 'queued'").bind(`error: ${NOT_STARTED}\n`, payload.deploymentId).run();
  return false;
}

const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const wait = (title, text, refresh) => new Response(
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><script src="https://flisk.si/assets/bar.js" defer></script><script src="https://flisk.si/assets/footer.js" defer></script>`
  + (refresh ? '<meta http-equiv="refresh" content="8">' : '')
  + `<title>${escape(title)}</title><link rel="stylesheet" href="https://flisk.si/assets/fonts/flisk-sans.css?v=1"><body style="font:400 16px/1.5 'Flisk Sans',system-ui,sans-serif;max-width:32em;margin:20vh auto;padding:0 1em"><h1 style="font-weight:450;letter-spacing:-.016em">${escape(title)}</h1><p>${escape(text)}</p>`,
  { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': refresh ? '8' : '3600' } },
);

// null means "not mine": the site is live, or it is not one that wakes.
export async function wakeOnVisit(env, request, slug, opts = {}, now = Date.now()) {
  // Only a person opening a page: not their assets, not curl, not link previews.
  if (request.method !== 'GET' || request.headers.get('sec-fetch-mode') !== 'navigate') return null;
  const project = await env.DB.prepare('SELECT id, owner, repo, slug, target, sevalla_app_id, provider, folder, user_login, user_id FROM projects WHERE slug = ? LIMIT 1').bind(slug).first();
  if (!project || project.user_id === NOT_THEIRS) return null;
  if (await env.DB.prepare("SELECT 1 AS up FROM deployments WHERE project_id = ? AND status = 'live' LIMIT 1").bind(project.id).first()) return null;
  const last = await env.DB.prepare("SELECT status, slept, woken, created_at FROM deployments WHERE project_id = ? AND NOT (pushed = 1 AND status = 'failed') ORDER BY created_at DESC, rowid DESC LIMIT 1").bind(project.id).first();
  if (!last) return null;

  const name = `${project.owner}/${project.repo}`;
  const waking = () => wait(`Waking ${name}`, 'It was asleep so that it costs nothing. It takes a few minutes; this page reloads by itself.', true);
  if (last.status === 'queued' || last.status === 'running') return waking();
  const retry = last.status === 'failed' && last.woken && now - Date.parse(last.created_at) > RETRY_AFTER_MS;
  if (!(last.status === 'stopped' && last.slept) && !retry) return null;

  const { woke } = await env.DB.prepare('SELECT COUNT(*) AS woke FROM deployments WHERE project_id = ? AND woken = 1 AND created_at > ?')
    .bind(project.id, new Date(now - 24 * 3600 * 1000).toISOString()).first();
  if (woke >= WAKES_PER_DAY) return wait(`${name} is asleep`, 'It has been woken as often as it may be in one day. Try again tomorrow.', false);

  const { user_login: login, ...rest } = project;
  const target = targetOf(rest);
  if (await target.canUse(env, login, rest.user_id)) return null;
  const deploymentId = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  // Two visits at once: only one is admitted, the other sees the deploy that is running.
  if (await target.admit(env.DB, rest, deploymentId, new Date(now).toISOString())) {
    await env.DB.prepare('UPDATE deployments SET woken = 1 WHERE id = ?').bind(deploymentId).run();
    await startJob(env, { project: rest, deploymentId, login }, opts);
  }
  return waking();
}
