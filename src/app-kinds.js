// What kind of app a cloned repo is, and how each kind gets built and started on a pod.
// Every kind has one interface: run(ctx) builds and starts the app and answers either
//   { startup }  the command that serves the app on PORT (deploy() waits for it, shares the port and keeps it
//                as the pod's wake-up command), or
//   { url }      the deploy is finished and live somewhere else (the pod is already stopped).
// ctx: { pod (src/pod.js), log, project, deploymentId, upload, polls: { build, upload } }.
// Kinds and their order are in KINDS; detectKind picks one from a single command on the pod.
import { APP_DIR, ENV_FILE, LOAD_ENV, PATH_EXPORT, PORT, fail, jobStartCommand, jobStatusCommand } from './pod.js';
import { linkCheckCommand } from './link-check.js';
import { uploadScript } from './static-site.js';
import { domainOf } from './domain.js';

// ---- flisk: nothing with a package.json to start or build. `flisk up` (needs Docker and Tilt, see ADR 0001).
export const startupCommand = () => `${PATH_EXPORT}; ${LOAD_ENV}; cd "${APP_DIR}" && (nohup flisk up > /tmp/up.log 2>&1 &)`;
const flisk = {
  name: 'none',
  async run({ pod, log }) {
    // A pod has no Flisk, so say what is missing instead of waiting for a port that never opens.
    if ((await pod.read(`${PATH_EXPORT}; command -v flisk >/dev/null || echo missing`)) === 'missing') {
      throw fail('nothing to run: ship starts a repo with a package.json start script, or builds one with a build script and an index.html, and this repo has neither');
    }
    await log('flisk up');
    await pod.step(startupCommand(), 'flisk up');
    return { startup: startupCommand() };
  },
};

// ---- node: a package.json with a start script, Flisk project or not. Built and started natively (ADR 0001).
// The package manager the lockfile names: bun, pnpm and yarn through their own tools, npm otherwise.
const PM = `if [ -f bun.lock ] || [ -f bun.lockb ]; then PM=bun; elif [ -f pnpm-lock.yaml ]; then PM="corepack pnpm"; elif [ -f yarn.lock ]; then PM="corepack yarn"; else PM=npm; fi`;
const hasScript = (name) => `node -e "process.exit(require('./package.json').scripts?.['${name}'] ? 0 : 1)"`;
const codeHas = (pattern) => `grep -rqsE --exclude-dir=node_modules --exclude-dir=.git '${pattern}' .`;
const addEnv = (line) => `umask 077; echo "${line}" >> "${ENV_FILE}"`;
// The major version package.json asks for. A newer one than the pod's Node is installed with `n`.
const NODE_VERSION = [
  `NEED=$(node -p "parseInt((String(require('./package.json').engines?.node || '').match(/[0-9]+/) || [0])[0])")`,
  `if [ "$NEED" -gt "$(node -p 'parseInt(process.versions.node)')" ]; then echo "install node $NEED"; sudo npm i -g n@10 >/dev/null; sudo n "$NEED" >/dev/null; hash -r; fi`,
];
// Debian has no MongoDB package, so the server comes as MongoDB's own tarball. Data stays on the pod.
const MONGO = 'mongodb-linux-$(uname -m)-ubuntu2404-8.0.13';
const START_MONGO = `if [ -x /opt/mongodb/bin/mongod ]; then mkdir -p $HOME/mongo; /opt/mongodb/bin/mongod --dbpath $HOME/mongo --bind_ip 127.0.0.1 --port 27017 --fork --logpath $HOME/mongo.log --wiredTigerCacheSizeGB 0.5 >/dev/null 2>&1 || true; fi`;
const mongo = ['MONGODB_URI', 'MONGO_URI', 'MONGO_URL'].flatMap((v) => [
  `if [ -z "$${v}" ] && ${codeHas(`process[.]env[.]${v}`)}; then`,
  '  echo "start a local mongodb"',
  `  [ -x /opt/mongodb/bin/mongod ] || (curl -fsSL "https://fastdl.mongodb.org/linux/${MONGO}.tgz" -o /tmp/mongo.tgz && sudo mkdir -p /opt/mongodb && sudo tar xzf /tmp/mongo.tgz -C /opt/mongodb --strip-components=1)`,
  `  ${START_MONGO}`,
  `  ${addEnv(`${v}=mongodb://127.0.0.1:27017/app`)}`,
  'fi',
]);
// Values an app needs to run at its public address. A project's own secret always wins.
const appEnv = (appUrl) => [
  ...(appUrl ? [`if [ -z "$BASE_URL" ] && ${codeHas('process[.]env[.]BASE_URL')}; then ${addEnv(`BASE_URL=${appUrl}`)}; fi`] : []),
  // Not the value from a repo's example file: that one is public, so sessions could be forged.
  `if [ -z "$SESSION_SECRET" ] && ${codeHas('process[.]env[.]SESSION_SECRET')}; then ${addEnv("SESSION_SECRET=$(head -c 32 /dev/urandom | od -An -tx1 | tr -dc 0-9a-f)")}; fi`,
];
// A local Postgres when the code asks for DATABASE_URL and no secret sets one, then install, migrate, build.
// The pod reports 64 CPUs but allows 512 processes, so Next.js (one build worker per CPU) fails with spawn EAGAIN;
// CIRCLE_NODE_TOTAL is the variable Next reads for its worker count.
// `dir` is where the app is inside the repo ('' for the root). With workspaces, install runs at the root; without, in `dir`.
const enter = (dir) => (dir ? [`cd "${APP_DIR}/${dir}"`] : []);
export const nodeBuildScript = (appUrl = null, dir = '') => [
  'set -e',
  PATH_EXPORT,
  LOAD_ENV,
  `cd "${APP_DIR}"`,
  ...NODE_VERSION,
  ...mongo,
  ...appEnv(appUrl),
  `if [ -z "$DATABASE_URL" ] && grep -rqs --exclude-dir=node_modules --exclude-dir=.git DATABASE_URL .; then`,
  `  echo "start a local postgres"`,
  `  command -v pg_ctlcluster >/dev/null || (sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq postgresql >/dev/null)`,
  `  sudo service postgresql start`,
  `  PW=$(head -c 18 /dev/urandom | od -An -tx1 | tr -d ' \\n')`,
  `  sudo -u postgres psql -qc "CREATE USER app WITH PASSWORD '$PW'" && sudo -u postgres psql -qc "CREATE DATABASE app OWNER app"`,
  `  umask 077; echo "DATABASE_URL=postgres://app:$PW@127.0.0.1:5432/app" >> "${ENV_FILE}"`,
  `  export DATABASE_URL="postgres://app:$PW@127.0.0.1:5432/app"`,
  'fi',
  LOAD_ENV,
  ...(dir ? [`node -e "process.exit(require('./package.json').workspaces ? 0 : 1)" || cd "${dir}"`] : []),
  PM,
  'echo "install with $PM"',
  `if [ "$PM" = npm ] && [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else $PM install; fi`,
  ...enter(dir),
  `if ${hasScript('db:migrate')}; then echo "run db:migrate"; $PM run db:migrate; elif ${hasScript('migrate')}; then echo "run migrate"; $PM run migrate; elif [ -f prisma/schema.prisma ]; then echo "prisma migrate deploy"; npx prisma migrate deploy; fi`,
  `if ${hasScript('build')}; then echo "run build"; CIRCLE_NODE_TOTAL=4 $PM run build; fi`,
].join('\n');
// Also what the pod runs when it wakes up: Postgres first when this pod has one, then the app's start script on PORT.
export const nodeStartCommand = (dir = '') => `${PATH_EXPORT}; ${LOAD_ENV}; if command -v pg_ctlcluster >/dev/null; then sudo service postgresql start >/dev/null 2>&1; fi; ${START_MONGO}; cd "${APP_DIR}" && ${PM} && ${dir ? `cd "${dir}" && ` : ''}(PORT=${PORT} nohup $PM run start > /tmp/up.log 2>&1 &)`;
const node = {
  name: 'node',
  async run({ pod, log, project, polls, dir }) {
    if (dir) await log(`the app is in ${dir}`);
    await log('node app: install, migrate and build (the Node version it asks for, a local postgres or mongodb when it needs one)');
    await pod.job('build', nodeBuildScript(domainOf(project.slug), dir), 'build', polls.build);
    await log('start the app');
    await pod.step(nodeStartCommand(dir), 'start');
    return { startup: nodeStartCommand(dir) };
  },
};

// ---- jekyll: a static site. The pod has no Ruby by default, so it installs it and builds with the base path cleared
// (the site is served from the root, so /agentic-comparison/... links would 404). With upload set up and a site name,
// the files go to ship (D1) and the pod is stopped: the site needs no pod and does not expire. Otherwise _site is served.
export const jekyllBuildCommand = () => `cd "${APP_DIR}" && (command -v bundle >/dev/null || (sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ruby-full ruby-bundler build-essential zlib1g-dev)) && bundle config set --local path vendor/bundle && bundle install && bundle exec jekyll build --baseurl ""`;
export const serveSiteCommand = (out = '_site') => `cd "${APP_DIR}/${out}" && (nohup python3 -m http.server ${PORT} --bind 0.0.0.0 > /tmp/http.log 2>&1 &)`;
export const uploadJobScript = (up, out = '_site') => uploadScript({ ...up, dir: `${APP_DIR}/${out}` });
const jekyll = {
  name: 'jekyll',
  async run({ pod, log, project, deploymentId, upload, polls }) {
    await log('build jekyll site (first run installs ruby, a few minutes)');
    await pod.job('build', jekyllBuildCommand(), 'jekyll build', polls.build);
    return publishSite({ pod, log, project, deploymentId, upload, polls }, '_site');
  },
};

// The built files in `out` go to ship, or are served from the pod when they cannot.
async function publishSite({ pod, log, project, deploymentId, upload, polls }, out) {
  // Report only: a missing file is shown in the log, the site still goes live.
  const missing = await pod.read(linkCheckCommand(`${APP_DIR}/${out}`));
  await log(missing ? `links to missing files (visitors see 404):\n${missing}` : 'every local link has a file');
  if (upload && project.slug) {
    await log('upload site to ship (kept there, no pod needed)');
    const tail = await pod.job('upload', uploadJobScript({ origin: upload.origin, deploymentId, token: upload.token }, out), 'upload', polls.upload);
    if (tail) await log(tail);
    return { url: domainOf(project.slug) };
  }
  await log(`kept on a pod, not stored on ship: ${!upload ? 'upload is not set up on this copy of ship' : 'this project has no site name yet'}`);
  await log(`serve ${out}`);
  await pod.step(serveSiteCommand(out), 'serve');
  return { startup: serveSiteCommand(out) };
}

// ---- static: a package.json that builds a page but has nothing to start (a Vite app, for one). ADR 0016.
export const siteOutputCommand = (dir = '') => `cd "${APP_DIR}/${dir}" && for d in dist build out; do if [ -f $d/index.html ]; then echo $d; break; fi; done`;
const staticSite = {
  name: 'static',
  async run(ctx) {
    const { pod, log, project, polls, dir } = ctx;
    if (dir) await log(`the app is in ${dir}`);
    await log('static site: install and build');
    await pod.job('build', nodeBuildScript(domainOf(project.slug), dir), 'build', polls.build);
    const out = await pod.read(siteOutputCommand(dir));
    if (!['dist', 'build', 'out'].includes(out)) throw fail('build made no dist, build or out folder with an index.html');
    return publishSite(ctx, dir ? `${dir}/${out}` : out);
  },
};

export const KINDS = { jekyll, node, static: staticSite, none: flisk };
// One command answers the kind's name; anything unknown is a Flisk project for `flisk up`.
// Looks at the root package.json and, under a root one, at services/*/* (where a Flisk project keeps its apps).
// An app to start wins over a page to build. Answers "<kind> <folder>". No single quotes: it is wrapped in them.
export const FIND_APP = `const fs = require("fs");
const pkg = (d) => { try { return JSON.parse(fs.readFileSync(d + "/package.json", "utf8")); } catch { return null; } };
const ls = (d) => { try { return fs.readdirSync(d).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map((n) => d + "/" + n); } catch { return []; } };
const dirs = pkg(".") ? [".", ...ls("services").flatMap(ls).filter((d) => /^[A-Za-z0-9._/-]+$/.test(d))] : [];
const start = dirs.find((d) => pkg(d)?.scripts?.start);
const page = dirs.find((d) => pkg(d)?.scripts?.build && fs.existsSync(d + "/index.html"));
console.log(start ? "node " + start : page ? "static " + page : "none");`;
export const siteKindCommand = () => `cd "${APP_DIR}" && if [ -f _config.yml ]; then echo jekyll; else node -e '${FIND_APP}' 2>/dev/null || echo none; fi`;
export const detectKind = async (pod) => {
  const [name, at = '.'] = (await pod.read(siteKindCommand())).split(' ');
  const kind = KINDS[name] || flisk;
  const dir = at === '.' ? '' : at;
  return { name: kind.name, run: (ctx) => kind.run({ ...ctx, dir }) };
};

// The background job commands, named as the tests and the pod see them.
export const startBuildCommand = () => jobStartCommand('build', jekyllBuildCommand());
export const startNodeBuildCommand = (appUrl) => jobStartCommand('build', nodeBuildScript(appUrl));
export const buildStatusCommand = () => jobStatusCommand('build');
export const startUploadCommand = (up) => jobStartCommand('upload', uploadJobScript(up));
export const uploadStatusCommand = () => jobStatusCommand('upload');
