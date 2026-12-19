// deploy(project): start pod -> clone -> flisk up in the background -> wait for health -> share the port -> url.
// Every step lands in the deployment row. On any failure the pod is stopped and the error is recorded.
import { parseRepo } from './validate.js';
import { linkCheckCommand } from './link-check.js';
import { envFile } from './secrets.js';
import { domainOf } from './domain.js';
import { uploadScript } from './static-site.js';

export const PORT = 3000;
const DIR = '$HOME/app';
const PATH_EXPORT = 'export PATH=$HOME/.local/bin:$HOME/.bun/bin:$PATH';

// Re-validated here, so no caller can reach the shell with an unchecked name. The single quotes cannot be closed by a valid name.
export const cloneCommand = (owner, repo) => `git clone --depth 1 -- 'https://github.com/${owner}/${repo}.git' "${DIR}"`;
// App secrets live in this file on the pod (mode 600), not in the startup command, which fleet keeps.
export const ENV_FILE = '$HOME/.ship.env';
// Also what the pod runs again when it wakes up. The env file is read first when it exists, so secrets survive a wake-up.
export const startupCommand = () => `${PATH_EXPORT}; if [ -f "${ENV_FILE}" ]; then set -a; . "${ENV_FILE}"; set +a; fi; cd "${DIR}" && (nohup flisk up > /tmp/up.log 2>&1 &)`;
// Written as base64, so no value can break out of the command.
export const writeEnvCommand = (secrets) => `umask 077; echo ${btoa(unescape(encodeURIComponent(envFile(secrets))))} | base64 -d > "${ENV_FILE}"`;
// An app that reads GITHUB_TOKEN and lets GITHUB_API_URL move its API base can use ship's GitHub read proxy.
export const githubCheckCommand = () => `cd "${DIR}" && if grep -rqs --exclude-dir=.git --exclude-dir=node_modules GITHUB_API_URL . && grep -rqs --exclude-dir=.git --exclude-dir=node_modules GITHUB_TOKEN .; then echo yes; else echo no; fi`;
export const healthCommand = (port) => `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:${port}/ || true`;

// Static sites (Jekyll): the pod has no Ruby by default, so it installs it, builds the site with the base path
// cleared (the site is served from the root, so /agentic-comparison/... links would 404), and serves _site.
// node: a package.json with a start script and no Flisk project. The pod has Node and sudo but no Docker or Tilt,
// so `flisk up` cannot run there; ship installs, migrates, builds and starts the app itself.
export const siteKindCommand = () => `cd "${DIR}" && if [ -f _config.yml ]; then echo jekyll; elif [ ! -f .flisk/project.json ] && [ -f package.json ] && node -e "process.exit(require('./package.json').scripts?.start ? 0 : 1)" 2>/dev/null; then echo node; else echo none; fi`;
export const jekyllBuildCommand = () => `cd "${DIR}" && (command -v bundle >/dev/null || (sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ruby-full ruby-bundler build-essential zlib1g-dev)) && bundle config set --local path vendor/bundle && bundle install && bundle exec jekyll build --baseurl ""`;
// Fleet answers one call in under about 100 seconds (Cloudflare cuts longer ones, HTTP 524), and a first build is slower.
// So the build runs in the background on the pod, and short calls poll it. The script goes in as base64, so quoting cannot break it.
const bgStart = (name, script) => {
  const b64 = btoa(`${script}\n`);
  return `rm -f /tmp/${name}.exit; echo ${b64} | base64 -d > /tmp/${name}.sh && (nohup sh -c 'sh /tmp/${name}.sh > /tmp/${name}.log 2>&1; echo $? > /tmp/${name}.exit' > /dev/null 2>&1 &)`;
};
// Prints DONE:<exit code> when the job has finished, RUNNING while it has not, then the end of its log.
const bgStatus = (name) => `if [ -f /tmp/${name}.exit ]; then echo DONE:$(cat /tmp/${name}.exit); else echo RUNNING; fi; tail -c 300 /tmp/${name}.log 2>/dev/null`;
export const startBuildCommand = () => bgStart('build', jekyllBuildCommand());

// The env file, read the same way in the build and at every start, so secrets and DATABASE_URL reach both.
const loadEnv = `if [ -f "${ENV_FILE}" ]; then set -a; . "${ENV_FILE}"; set +a; fi`;
// The package manager the lockfile names: bun, pnpm and yarn through their own tools, npm otherwise.
const PM = `if [ -f bun.lock ] || [ -f bun.lockb ]; then PM=bun; elif [ -f pnpm-lock.yaml ]; then PM="corepack pnpm"; elif [ -f yarn.lock ]; then PM="corepack yarn"; else PM=npm; fi`;
const hasScript = (name) => `node -e "process.exit(require('./package.json').scripts?.['${name}'] ? 0 : 1)"`;
// A Node app: a local Postgres when the code asks for DATABASE_URL and no secret sets one, then install, migrate, build.
// The pod reports 64 CPUs but allows 512 processes, so Next.js (one build worker per CPU) fails with spawn EAGAIN;
// CIRCLE_NODE_TOTAL is the variable Next reads for its worker count.
export const nodeBuildScript = () => [
  'set -e',
  PATH_EXPORT,
  loadEnv,
  `cd "${DIR}"`,
  `if [ -z "$DATABASE_URL" ] && grep -rqs --exclude-dir=node_modules --exclude-dir=.git DATABASE_URL .; then`,
  `  echo "start a local postgres"`,
  `  command -v pg_ctlcluster >/dev/null || (sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq postgresql >/dev/null)`,
  `  sudo service postgresql start`,
  `  PW=$(head -c 18 /dev/urandom | od -An -tx1 | tr -d ' \\n')`,
  `  sudo -u postgres psql -qc "CREATE USER app WITH PASSWORD '$PW'" && sudo -u postgres psql -qc "CREATE DATABASE app OWNER app"`,
  `  umask 077; echo "DATABASE_URL=postgres://app:$PW@127.0.0.1:5432/app" >> "${ENV_FILE}"`,
  `  export DATABASE_URL="postgres://app:$PW@127.0.0.1:5432/app"`,
  'fi',
  PM,
  'echo "install with $PM"',
  `if [ "$PM" = npm ] && [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else $PM install; fi`,
  `if ${hasScript('db:migrate')}; then echo "run db:migrate"; $PM run db:migrate; elif ${hasScript('migrate')}; then echo "run migrate"; $PM run migrate; elif [ -f prisma/schema.prisma ]; then echo "prisma migrate deploy"; npx prisma migrate deploy; fi`,
  `if ${hasScript('build')}; then echo "run build"; CIRCLE_NODE_TOTAL=4 $PM run build; fi`,
].join('\n');
export const startNodeBuildCommand = () => bgStart('build', nodeBuildScript());
// Also what the pod runs when it wakes up: Postgres first when this pod has one, then the app's start script on 3000.
export const nodeStartCommand = () => `${PATH_EXPORT}; ${loadEnv}; if command -v pg_ctlcluster >/dev/null; then sudo service postgresql start >/dev/null 2>&1; fi; cd "${DIR}" && ${PM} && (PORT=${PORT} nohup $PM run start > /tmp/up.log 2>&1 &)`;
export const buildStatusCommand = () => bgStatus('build');
export const startUploadCommand = (up) => bgStart('upload', uploadScript({ ...up, dir: `${DIR}/_site` }));
export const uploadStatusCommand = () => bgStatus('upload');
export const serveSiteCommand = () => `cd "${DIR}/_site" && (nohup python3 -m http.server ${PORT} --bind 0.0.0.0 > /tmp/http.log 2>&1 &)`;

const healthy = (stdout) => /^[23]\d\d$/.test(String(stdout ?? '').trim());
const STOPPED = [200, 404, 410];
// Git and flisk write errors to stderr, so show both streams, newest lines last.
const output = (data) => [data?.stderr, data?.stdout].map((s) => String(s ?? '').trim()).filter(Boolean).join('\n').slice(-300);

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
  const { db, fleet, deploymentId, github = null, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), pollMs = 3000, maxPolls = 40, buildPollMs = 6000, buildPolls = 150, uploadPolls = 100, upload = null } = deps;
  let podId = null;
  const log = async (line) => db.prepare(`UPDATE deployments SET log = log || ? WHERE id = ?`).bind(`${line}\n`, deploymentId).run();
  const set = async (fields) => {
    const keys = Object.keys(fields);
    await db.prepare(`UPDATE deployments SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...keys.map((k) => fields[k]), deploymentId).run();
  };
  const fail = (msg) => Object.assign(new Error(msg), { step: true });
  // A background job on the pod: poll its status command until it prints DONE:<code>.
  const waitFor = async (statusCmd, polls) => {
    for (let i = 0; i < polls; i++) {
      await sleep(buildPollMs);
      const st = await fleet.run(podId, statusCmd);
      const m = /^DONE:(\d+)/m.exec(String(st.data?.stdout ?? ''));
      if (m) return { code: Number(m[1]), tail: String(st.data?.stdout ?? '').replace(/^DONE:\d+\n?/, '').trim() };
    }
    return null;
  };

  try {
    const parsed = parseRepo(`${project.owner}/${project.repo}`);
    if (!parsed) throw fail('invalid repo name');
    await set({ status: 'running' });

    await log('start pod');
    const made = await fleet.start();
    if (made.error || !made.data?.id) throw fail(`start pod failed: ${made.error || 'no pod id'}`);
    podId = made.data.id;
    await set({ pod_id: podId });
    await log(`pod ${podId} started`);

    await log(`clone ${parsed.owner}/${parsed.repo}`);
    const clone = await fleet.run(podId, cloneCommand(parsed.owner, parsed.repo), 120);
    if (clone.error || clone.data?.exitCode !== 0) throw fail(`clone failed: ${clone.error || output(clone.data)}`);

    let secrets = deps.secrets || {};
    // The project's own GITHUB_TOKEN wins. Without one, an app that can move its API base reads through ship.
    if (github && !secrets.GITHUB_TOKEN && !secrets.GITHUB_API_URL) {
      const gh = await fleet.run(podId, githubCheckCommand());
      if (String(gh.data?.stdout ?? '').trim() === 'yes') {
        secrets = { ...secrets, GITHUB_TOKEN: github.key, GITHUB_API_URL: github.base };
        await log(`github reads go through ship: GITHUB_API_URL=${github.base}`);
      }
    }
    const names = Object.keys(secrets);
    if (names.length) {
      // Names only: values never reach the log.
      await log(`write app secrets: ${names.sort().join(', ')}`);
      const wrote = await fleet.run(podId, writeEnvCommand(secrets));
      if (wrote.error || (wrote.data?.exitCode ?? 0) !== 0) throw fail(`writing app secrets failed: ${wrote.error || 'exit ' + wrote.data?.exitCode}`);
    }

    let startup = startupCommand();
    const kind = await fleet.run(podId, siteKindCommand());
    const kindName = String(kind.data?.stdout ?? '').trim();
    if (kindName === 'node') {
      await log('node app: install, migrate and build (a local postgres when the app needs DATABASE_URL)');
      const began = await fleet.run(podId, startNodeBuildCommand());
      if (began.error || (began.data?.exitCode ?? 0) !== 0) throw fail(`build failed to start: ${began.error || output(began.data)}`);
      const finished = await waitFor(buildStatusCommand(), buildPolls);
      if (!finished) throw fail('build did not finish in time');
      if (finished.code !== 0) throw fail(`build failed: ${finished.tail}`);
      startup = nodeStartCommand();
      await log('start the app');
      const started = await fleet.run(podId, startup);
      if (started.error || (started.data?.exitCode ?? 0) !== 0) throw fail(`start failed: ${started.error || output(started.data)}`);
    } else if (kindName === 'jekyll') {
      await log('build jekyll site (first run installs ruby, a few minutes)');
      const began = await fleet.run(podId, startBuildCommand());
      if (began.error || (began.data?.exitCode ?? 0) !== 0) throw fail(`jekyll build failed to start: ${began.error || output(began.data)}`);
      const finished = await waitFor(buildStatusCommand(), buildPolls);
      if (!finished) throw fail('jekyll build did not finish in time');
      if (finished.code !== 0) throw fail(`jekyll build failed: ${finished.tail}`);
      // Report only: a missing file is shown in the log, the site still goes live.
      const links = await fleet.run(podId, linkCheckCommand(`${DIR}/_site`));
      const missing = String(links.data?.stdout ?? '').trim();
      await log(missing ? `links to missing files (visitors see 404):\n${missing}` : 'every local link has a file');
      if (!upload || !project.slug) await log(`kept on a pod, not stored on ship: ${!upload ? 'upload is not set up on this copy of ship' : 'this project has no site name yet'}`);
      if (upload && project.slug) {
        // Permanent: the files go to ship (D1) and ship serves them, so the site needs no pod and does not expire.
        await log('upload site to ship (kept there, no pod needed)');
        const began2 = await fleet.run(podId, startUploadCommand({ origin: upload.origin, deploymentId, token: upload.token }));
        if (began2.error || (began2.data?.exitCode ?? 0) !== 0) throw fail(`upload failed to start: ${began2.error || output(began2.data)}`);
        const sent = await waitFor(uploadStatusCommand(), uploadPolls);
        if (!sent) throw fail('upload did not finish in time');
        if (sent.code !== 0) throw fail(`upload failed: ${sent.tail}`);
        if (sent.tail) await log(sent.tail);
        const domain = domainOf(project.slug);
        await set({ status: 'live', url: domain });
        await log(`live at ${domain}`);
        let s2 = { status: 0 };
        for (let i = 0; i < 2 && !STOPPED.includes(s2.status); i++) s2 = await fleet.stop(podId).catch(() => ({ status: 0 }));
        await log(`stop pod ${podId}: ${STOPPED.includes(s2.status) ? 'stopped' : `fleet answered ${s2.status}`}`);
        podId = null;
        return { url: domain, podId: null };
      }
      startup = serveSiteCommand();
      await log('serve _site');
      const served = await fleet.run(podId, startup);
      if (served.error || (served.data?.exitCode ?? 0) !== 0) throw fail(`serve failed: ${served.error || output(served.data)}`);
    } else {
      await log('flisk up');
      const up = await fleet.run(podId, startupCommand());
      if (up.error || (up.data?.exitCode ?? 0) !== 0) throw fail(`flisk up failed: ${up.error || output(up.data)}`);
    }

    await log(`wait for port ${PORT}`);
    let ok = false;
    for (let i = 0; i < maxPolls && !ok; i++) {
      const h = await fleet.run(podId, healthCommand(PORT));
      ok = !h.error && healthy(h.data?.stdout);
      if (!ok) await sleep(pollMs);
    }
    if (!ok) throw fail(`health check timed out after ${maxPolls} tries`);
    await log('app answers');

    await log('share port');
    const shared = await fleet.share(podId, PORT, startup);
    if (shared.status === 501) throw fail('this provider cannot give a public link');
    if (shared.error || !shared.data?.url) throw fail(`share failed: ${shared.error || 'no url'}`);

    await set({ status: 'live', url: shared.data.url });
    await log(`live at ${shared.data.url}`);
    return { url: shared.data.url, podId };
  } catch (e) {
    const msg = e?.message || String(e);
    if (podId) {
      // Try twice: a pod left running keeps billing.
      let s = { status: 0 };
      for (let i = 0; i < 2 && !STOPPED.includes(s.status); i++) s = await fleet.stop(podId).catch(() => ({ status: 0 }));
      await log(`stop pod ${podId}: ${STOPPED.includes(s.status) ? 'stopped' : `fleet answered ${s.status}`}`).catch(() => {});
    }
    await set({ status: 'failed' }).catch(() => {});
    await log(`error: ${msg}`).catch(() => {});
    throw e;
  }
}
