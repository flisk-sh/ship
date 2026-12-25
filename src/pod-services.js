// What an app finds next to it on its pod: a local Postgres or MongoDB, and the few values it needs at its public address (ADR 0001,
// 0008). Each is made only when the code names it and nothing sets it, so a project's own secret always wins. They go to ENV_FILE as a
// bare NAME=, which is how src/own-database.js knows a database of Ship's from one of the person's own.
import { ENV_FILE, LOAD_ENV, PATH_EXPORT } from './pod.js';

// Not the files Flisk writes beside the code: their docs and templates name DATABASE_URL, and no app reads them.
const NOT_CODE = ['node_modules', '.venv', 'vendor', '.git', '.agents', '.claude', '.flisk', 'shared-platform-engineering'].map((d) => `--exclude-dir=${d}`).join(' ');
export const codeHas = (pattern) => `grep -rqsE ${NOT_CODE} '${pattern}' .`;
export const addEnv = (line) => `umask 077; echo "${line}" >> "${ENV_FILE}"`;
export const RANDOM = '$(head -c 32 /dev/urandom | od -An -tx1 | tr -dc 0-9a-f)';
// How code names a variable: Node through process.env, any other language as a word of its own.
const inNode = (name) => `process[.]env[.]${name}`;
export const asWord = (name) => `\\b${name}\\b`;
// Only a read of the environment without a default: BASE_URL is often the address of another service, with that as the default.
const inServer = (name) => `(environ|getenv|Getenv|env)([.]get)?[[(].${name}.[])]|${inNode(name)}`;
// A database the code can talk to. Without one, DATABASE_URL would break an app that has SQLite to fall back on.
export const HAS_POSTGRES = codeHas('[Pp]ostgres|psycopg|asyncpg|lib/pq|/pgx|"pg"');

// Debian has no MongoDB package, so the server comes as MongoDB's own tarball. Data stays on the pod.
const MONGO = 'mongodb-linux-$(uname -m)-ubuntu2404-8.0.13';
const START_MONGO = `if [ -x /opt/mongodb/bin/mongod ]; then mkdir -p $HOME/mongo; /opt/mongodb/bin/mongod --dbpath $HOME/mongo --bind_ip 127.0.0.1 --port 27017 --fork --logpath $HOME/mongo.log --wiredTigerCacheSizeGB 0.5 >/dev/null 2>&1 || true; fi`;
export const MONGO_NAMES = ['MONGODB_URI', 'MONGO_URI', 'MONGO_URL'];
export const mongo = (reads = inNode) => MONGO_NAMES.flatMap((v) => [
  `if [ -z "$${v}" ] && ${codeHas(reads(v))}; then`,
  '  echo "start a local mongodb"',
  `  [ -x /opt/mongodb/bin/mongod ] || (curl -fsSL "https://fastdl.mongodb.org/linux/${MONGO}.tgz" -o /tmp/mongo.tgz && sudo mkdir -p /opt/mongodb && sudo tar xzf /tmp/mongo.tgz -C /opt/mongodb --strip-components=1)`,
  `  ${START_MONGO}`,
  `  ${addEnv(`${v}=mongodb://127.0.0.1:27017/app`)}`,
  'fi',
]);

// Values an app needs to run at its public address.
const SERVER_SECRETS = ['SECRET_KEY', 'DJANGO_SECRET_KEY', 'SESSION_SECRET'];
export const appEnv = (appUrl, servers = false) => [
  ...(appUrl ? [`if [ -z "$BASE_URL" ] && ${codeHas((servers ? inServer : inNode)('BASE_URL'))}; then ${addEnv(`BASE_URL=${appUrl}`)}; fi`] : []),
  // Not the value from a repo's example file: that one is public, so sessions could be forged.
  ...(servers ? SERVER_SECRETS : ['SESSION_SECRET']).map((name) => `if [ -z "$${name}" ] && ${codeHas((servers ? asWord : inNode)(name))}; then ${addEnv(`${name}=${RANDOM}`)}; fi`),
];

// Python's SQLAlchemy refuses the short scheme postgres://.
export const postgres = (scheme = 'postgres', driver = null) => [
  `if [ -z "$DATABASE_URL" ] && ${driver ? `${driver} && ` : ''}${codeHas('DATABASE_URL')}; then`,
  `  echo "start a local postgres"`,
  `  command -v pg_ctlcluster >/dev/null || (sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq postgresql >/dev/null)`,
  `  sudo service postgresql start`,
  `  PW=$(head -c 18 /dev/urandom | od -An -tx1 | tr -d ' \\n')`,
  `  sudo -u postgres psql -qc "CREATE USER app WITH PASSWORD '$PW'" && sudo -u postgres psql -qc "CREATE DATABASE app OWNER app"`,
  `  umask 077; echo "DATABASE_URL=${scheme}://app:$PW@127.0.0.1:5432/app" >> "${ENV_FILE}"`,
  `  export DATABASE_URL="${scheme}://app:$PW@127.0.0.1:5432/app"`,
  'fi',
];
// Before the app starts, also when the pod wakes up: the databases this pod has.
export const WITH_DATABASES = `${PATH_EXPORT}; ${LOAD_ENV}; if command -v pg_ctlcluster >/dev/null; then sudo service postgresql start >/dev/null 2>&1; fi; ${START_MONGO}`;
