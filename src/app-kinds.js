// What kind of app a cloned repo is, and how each kind gets built and started on a pod.
// Every kind has one interface: run(ctx) builds and starts the app and answers either
//   { startup }  the command that serves the app on PORT (deploy() waits for it, shares the port and keeps it
//                as the pod's wake-up command), or
//   { url }      the deploy is finished and live somewhere else (the pod is already stopped).
// ctx: { pod (src/pod.js), log, project, deploymentId, upload, polls: { build, upload } }.
// Kinds and their order are in KINDS; detectKind picks one from a single command on the pod.
import { APP_DIR, ENV_FILE, LOAD_ENV, PATH_EXPORT, PORT, jobStartCommand, jobStatusCommand } from './pod.js';
import { linkCheckCommand } from './link-check.js';
import { uploadScript } from './static-site.js';
import { domainOf } from './domain.js';

// ---- flisk: a Flisk project, or anything not recognised. `flisk up` (needs Docker and Tilt, see ADR 0001).
export const startupCommand = () => `${PATH_EXPORT}; ${LOAD_ENV}; cd "${APP_DIR}" && (nohup flisk up > /tmp/up.log 2>&1 &)`;
const flisk = {
  name: 'none',
  async run({ pod, log }) {
    await log('flisk up');
    await pod.step(startupCommand(), 'flisk up');
    return { startup: startupCommand() };
  },
};

// ---- node: a package.json with a start script and no Flisk project. Built and started natively (ADR 0001).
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
export const nodeBuildScript = (appUrl = null) => [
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
  PM,
  'echo "install with $PM"',
  `if [ "$PM" = npm ] && [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else $PM install; fi`,
  `if ${hasScript('db:migrate')}; then echo "run db:migrate"; $PM run db:migrate; elif ${hasScript('migrate')}; then echo "run migrate"; $PM run migrate; elif [ -f prisma/schema.prisma ]; then echo "prisma migrate deploy"; npx prisma migrate deploy; fi`,
  `if ${hasScript('build')}; then echo "run build"; CIRCLE_NODE_TOTAL=4 $PM run build; fi`,
].join('\n');
// Also what the pod runs when it wakes up: Postgres first when this pod has one, then the app's start script on PORT.
export const nodeStartCommand = () => `${PATH_EXPORT}; ${LOAD_ENV}; if command -v pg_ctlcluster >/dev/null; then sudo service postgresql start >/dev/null 2>&1; fi; ${START_MONGO}; cd "${APP_DIR}" && ${PM} && (PORT=${PORT} nohup $PM run start > /tmp/up.log 2>&1 &)`;
const node = {
  name: 'node',
  async run({ pod, log, project, polls }) {
    await log('node app: install, migrate and build (the Node version it asks for, a local postgres or mongodb when it needs one)');
    await pod.job('build', nodeBuildScript(domainOf(project.slug)), 'build', polls.build);
    await log('start the app');
    await pod.step(nodeStartCommand(), 'start');
    return { startup: nodeStartCommand() };
  },
};

// ---- jekyll: a static site. The pod has no Ruby by default, so it installs it and builds with the base path cleared
// (the site is served from the root, so /agentic-comparison/... links would 404). With upload set up and a site name,
// the files go to ship (D1) and the pod is stopped: the site needs no pod and does not expire. Otherwise _site is served.
export const jekyllBuildCommand = () => `cd "${APP_DIR}" && (command -v bundle >/dev/null || (sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ruby-full ruby-bundler build-essential zlib1g-dev)) && bundle config set --local path vendor/bundle && bundle install && bundle exec jekyll build --baseurl ""`;
export const serveSiteCommand = () => `cd "${APP_DIR}/_site" && (nohup python3 -m http.server ${PORT} --bind 0.0.0.0 > /tmp/http.log 2>&1 &)`;
export const uploadJobScript = (up) => uploadScript({ ...up, dir: `${APP_DIR}/_site` });
const jekyll = {
  name: 'jekyll',
  async run({ pod, log, project, deploymentId, upload, polls }) {
    await log('build jekyll site (first run installs ruby, a few minutes)');
    await pod.job('build', jekyllBuildCommand(), 'jekyll build', polls.build);
    // Report only: a missing file is shown in the log, the site still goes live.
    const missing = await pod.read(linkCheckCommand(`${APP_DIR}/_site`));
    await log(missing ? `links to missing files (visitors see 404):\n${missing}` : 'every local link has a file');
    if (upload && project.slug) {
      await log('upload site to ship (kept there, no pod needed)');
      const tail = await pod.job('upload', uploadJobScript({ origin: upload.origin, deploymentId, token: upload.token }), 'upload', polls.upload);
      if (tail) await log(tail);
      return { url: domainOf(project.slug) };
    }
    await log(`kept on a pod, not stored on ship: ${!upload ? 'upload is not set up on this copy of ship' : 'this project has no site name yet'}`);
    await log('serve _site');
    await pod.step(serveSiteCommand(), 'serve');
    return { startup: serveSiteCommand() };
  },
};

export const KINDS = { jekyll, node, none: flisk };
// One command answers the kind's name; anything unknown is a Flisk project for `flisk up`.
export const siteKindCommand = () => `cd "${APP_DIR}" && if [ -f _config.yml ]; then echo jekyll; elif [ ! -f .flisk/project.json ] && [ -f package.json ] && node -e "process.exit(require('./package.json').scripts?.start ? 0 : 1)" 2>/dev/null; then echo node; else echo none; fi`;
export const detectKind = async (pod) => KINDS[await pod.read(siteKindCommand())] || flisk;

// The background job commands, named as the tests and the pod see them.
export const startBuildCommand = () => jobStartCommand('build', jekyllBuildCommand());
export const startNodeBuildCommand = (appUrl) => jobStartCommand('build', nodeBuildScript(appUrl));
export const buildStatusCommand = () => jobStatusCommand('build');
export const startUploadCommand = (up) => jobStartCommand('upload', uploadJobScript(up));
export const uploadStatusCommand = () => jobStatusCommand('upload');
