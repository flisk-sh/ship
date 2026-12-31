// deploy(project): start pod -> clone -> app secrets -> the app kind builds and starts it -> health -> share -> url.
// Every step lands in the deployment row. On any failure the pod is stopped and the error is recorded.
// How each kind of app is built and started is in src/app-kinds.js; running commands on the pod is src/pod.js.
import { parseRepo } from './validate.js';
import { envFile } from './secrets.js';
import { APP_DIR, ENV_FILE, PORT, STOPPED, fail, podSession } from './pod.js';
import { downReason, whyDownCommand } from './why-down.js';
import { detectKind } from './app-kinds.js';
import { publishPlainSite } from './plain-site.js';
import { domainOf } from './domain.js';
import { databaseNames, podDatabasesCommand } from './own-database.js';

export { PORT, ENV_FILE };
export {
  buildStatusCommand, jekyllBuildCommand, nodeBuildScript, nodeStartCommand, serveSiteCommand, siteKindCommand,
  startBuildCommand, startNodeBuildCommand, startUploadCommand, startupCommand, uploadStatusCommand,
} from './app-kinds.js';

// Re-validated here, so no caller can reach the shell with an unchecked name. The single quotes cannot be closed by a valid name.
export const cloneCommand = (owner, repo) => `git clone --depth 1 -- 'https://github.com/${owner}/${repo}.git' "${APP_DIR}"`;
// A private repository is cloned through ship (ADR 0045). The key for it is in a git settings file, for that one address, and the file is
// deleted whether the clone works or not, before anything of the app runs. The clone then names GitHub as where it came from.
const CLONE_FILE = '$HOME/.ship-clone';
export const CLONE_PATH = CLONE_FILE.replace('$HOME', '~');
export const cloneSettings = ({ url, header }) => `[http "${url}"]\n\textraHeader = ${header}\n\tuserAgent = git/ship-clone\n`;
export const prepareCloneCommand = () => `umask 077; : > "${CLONE_FILE}" && chmod 600 "${CLONE_FILE}"`;
export const clonePrivateCommand = (owner, repo, { url }) => `GIT_CONFIG_GLOBAL="${CLONE_FILE}" git clone --depth 1 -- '${url}' "${APP_DIR}"; C=$?; rm -f "${CLONE_FILE}"; [ $C = 0 ] && git -C "${APP_DIR}" remote set-url origin 'https://github.com/${owner}/${repo}.git'`;
export const headCommand = () => `git -C "${APP_DIR}" rev-parse HEAD`;
// Secrets are never part of a command: Fleet keeps the start of every command in its usage log. They go as a file, of which
// Fleet keeps only the path. The empty file is made first, so it is never readable by others.
export const prepareEnvCommand = () => `umask 077; : > "${ENV_FILE}" && chmod 600 "${ENV_FILE}"`;
export const ENV_PATH = ENV_FILE.replace('$HOME', '~'); // the same file, as the file call spells it
// An app that reads GITHUB_TOKEN and lets GITHUB_API_URL move its API base can use ship's GitHub read proxy (ADR 0002).
export const githubCheckCommand = () => `cd "${APP_DIR}" && if grep -rqs --exclude-dir=.git --exclude-dir=node_modules GITHUB_API_URL . && grep -rqs --exclude-dir=.git --exclude-dir=node_modules GITHUB_TOKEN .; then echo yes; else echo no; fi`;
export const healthCommand = (port) => `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:${port}/ || true`;
// Any answer that is not a server error means the app runs: an API has nothing on `/`, and a closed app asks to sign in (ADR 0037).
const healthy = (stdout) => /^[234]\d\d$/.test(String(stdout ?? '').trim());

// Values shorter than this ("true", a port) are no secrets, and hiding them would garble the text.
const SECRET_LENGTH = 8;
// A value of several lines, such as a private key, is also hidden line by line: a log may hold only some of them.
const hideSecrets = (text, secrets) => Object.entries(secrets).flatMap(([name, value]) => [...new Set([String(value), ...String(value).split('\n')])].map((part) => [name, part]))
  .filter(([, value]) => value.length >= SECRET_LENGTH)
  .sort(([, a], [, b]) => b.length - a.length).reduce((out, [name, value]) => out.replaceAll(value, `[${name}]`), text);

// After a new deploy is live, the project's older pods are stopped: they would keep billing, and the public name
// already points at the newest live deploy. Their rows become 'replaced'.
export async function retireOldPods(db, fleet, projectId, keepId) {
  const { results = [] } = await db.prepare("SELECT id, pod_id FROM deployments WHERE project_id = ? AND id <> ? AND status = 'live' AND pod_id IS NOT NULL").bind(projectId, keepId).all();
  for (const r of results) {
    const s = await fleet.stop(r.pod_id).catch(() => ({ status: 0 }));
    if (STOPPED.includes(s.status)) await db.prepare("UPDATE deployments SET status = 'replaced', log = log || ? WHERE id = ?").bind(`replaced by ${keepId}, pod stopped\n`, r.id).run();
  }
  return results.length;
}

export async function deploy(project, deps) {
  const { db, fleet, deploymentId, github = null, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), pollMs = 3000, maxPolls = 40, buildPollMs = 6000, buildPolls = 150, uploadPolls = 100, upload = null, order = null, source = async () => null, plain = async () => null } = deps;
  let pod = null;
  let secrets = deps.secrets || {};
  const log = async (line) => db.prepare(`UPDATE deployments SET log = log || ? WHERE id = ?`).bind(`${line}\n`, deploymentId).run();
  const set = async (fields) => {
    const keys = Object.keys(fields);
    await db.prepare(`UPDATE deployments SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...keys.map((k) => fields[k]), deploymentId).run();
  };

  // A file with a secret in it: made empty and private first, then filled by Fleet's file call.
  const writeFile = async (prepare, path, text, what) => {
    const made = await fleet.run(pod.id, prepare);
    const wrote = made.error || (made.data?.exitCode ?? 0) !== 0 ? made : await fleet.write(pod.id, path, text);
    if (wrote.error || (wrote.data?.exitCode ?? 0) !== 0) throw fail(`${what} failed: ${wrote.error || 'exit ' + wrote.data?.exitCode}`);
  };

  try {
    const parsed = parseRepo(`${project.owner}/${project.repo}`);
    if (!parsed) throw fail('invalid repo name');
    await set({ status: 'running' });

    // Pages that need no build need no machine and no provider either (ADR 0047).
    const site = project.slug ? await plain() : null;
    if (site) {
      await log(`clone ${parsed.owner}/${parsed.repo}`);
      await publishPlainSite(db, { deploymentId, projectId: project.id, site, log });
      const url = domainOf(project.slug);
      await set({ status: 'live', url, sha: site.sha });
      await log(`live at ${url}`);
      return { url, podId: null };
    }

    // order: the providers this pod may start on. An empty one must not reach Fleet, which would then pick any.
    if (order && !order.length) throw fail('no free provider to run on: open Providers and connect one (or set this project back to Automatic)');
    // Asked before the pod, so none is started for a repository that ship may not read any more.
    const from = await source();
    // The Flisk project this repository is in, if it is in one: Fleet puts it on the person's usage numbers.
    const named = await db.prepare('SELECT project_id FROM projects WHERE id = ?').bind(project.id ?? null).first();
    await log('start pod');
    const made = await fleet.start(order || [], named?.project_id);
    if (made.error || !made.data?.id) throw fail(`start pod failed: ${made.error || 'no pod id'}`);
    pod = podSession({ fleet, id: made.data.id, sleep, jobPollMs: buildPollMs });
    await set({ pod_id: pod.id });
    await log(`pod ${pod.id} started`);

    await log(`clone ${parsed.owner}/${parsed.repo}`);
    // The clone also says which commit it got, so a later push is noticed (ADR 0015).
    if (from) await writeFile(prepareCloneCommand(), CLONE_PATH, cloneSettings(from), 'clone settings');
    const clone = from ? clonePrivateCommand(parsed.owner, parsed.repo, from) : cloneCommand(parsed.owner, parsed.repo);
    const cloned = await pod.step(`${clone} && ${headCommand()}`, 'clone', 120);
    const sha = String(cloned?.stdout ?? '').trim();
    if (/^[0-9a-f]{40}$/.test(sha)) await set({ sha });

    // The project's own GITHUB_TOKEN wins. Without one, an app that can move its API base reads through ship.
    if (github && !secrets.GITHUB_TOKEN && !secrets.GITHUB_API_URL && (await pod.read(githubCheckCommand())) === 'yes') {
      secrets = { ...secrets, GITHUB_TOKEN: github.key, GITHUB_API_URL: github.base };
      await log(`github reads go through ship: GITHUB_API_URL=${github.base}`);
    }
    const names = Object.keys(secrets);
    if (names.length) {
      // Names only: values never reach the log.
      await log(`write app secrets: ${names.sort((a, b) => a.localeCompare(b)).join(', ')}`);
      await writeFile(prepareEnvCommand(), ENV_PATH, envFile(secrets), 'writing app secrets');
    }

    const kind = await detectKind(pod, project.folder);
    const result = await kind.run({ pod, log, project, isPrivate: !!from, deploymentId, upload, polls: { build: buildPolls, upload: uploadPolls } });
    if (result.url) {
      // Live somewhere else (a site stored on ship): the pod is not needed any more.
      await set({ status: 'live', url: result.url });
      await log(`live at ${result.url}`);
      await log(await pod.stop());
      return { url: result.url, podId: null };
    }

    const databases = databaseNames(await pod.read(podDatabasesCommand()));
    if (databases.length) {
      await set({ pod_databases: databases.join(',') });
      await log(`the database for ${databases.join(', ')} is on this pod: its data is lost when the app sleeps or is deployed again`);
    }

    await log(`wait for port ${PORT}`);
    let ok = false, answer = '';
    for (let i = 0; i < maxPolls && !ok; i++) {
      const h = await fleet.run(pod.id, healthCommand(PORT));
      answer = h.error ? '' : String(h.data?.stdout ?? '').trim();
      ok = healthy(answer);
      if (!ok) await sleep(pollMs);
    }
    if (!ok) throw fail(downReason(answer, await pod.read(whyDownCommand())));
    await log('app answers');

    await log('share port');
    const shared = await fleet.share(pod.id, PORT, result.startup);
    if (shared.status === 501) throw fail('this provider cannot give a public link');
    if (shared.error || !shared.data?.url) throw fail(`share failed: ${shared.error || 'no url'}`);

    await set({ status: 'live', url: shared.data.url });
    await log(`live at ${shared.data.url}`);
    return { url: shared.data.url, podId: pod.id };
  } catch (e) {
    // The message can hold the app's own output, and an app that fails may print its settings.
    const msg = hideSecrets(e?.message || String(e), secrets);
    if (pod) await log(await pod.stop()).catch(() => {});
    await set({ status: 'failed' }).catch(() => {});
    await log(`error: ${msg}`).catch(() => {});
    throw e;
  }
}
