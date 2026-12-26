// Apps that are not Node: Python and Go servers, and whatever a Dockerfile builds (ADR 0044). Same interface as the kinds in
// src/app-kinds.js: run(ctx) builds and starts the app. How a server starts is found by src/find-server.js and checked again here,
// because it is made of names from the repo and goes into a command.
import { APP_DIR, ENV_FILE, LOAD_ENV, PATH_EXPORT, PORT, UP_LOG, fail, logCommand } from './pod.js';
import { domainOf } from './domain.js';
import { HAS_POSTGRES, MONGO_NAMES, RANDOM, WITH_DATABASES, addEnv, appEnv, asWord, codeHas, mongo, postgres } from './pod-services.js';

const SAFE = /^[A-Za-z0-9_.-][A-Za-z0-9_./:-]*$/;
const checked = (text) => {
  if (!SAFE.test(text) || text.includes('..')) throw fail('the app has a file or folder name that Ship cannot use');
  return text;
};
const folder = (dir) => (dir ? `${APP_DIR}/${checked(dir)}` : APP_DIR);
// Most pods are Debian or Ubuntu; Vercel's own image is Amazon Linux, which has dnf.
const install = (apt, dnf) => `if command -v apt-get >/dev/null; then sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ${apt} >/dev/null; else sudo dnf install -y -q ${dnf} >/dev/null; fi`;

// ---- python. uv installs every kind of dependency file, and the Python version the project asks for.
const UV = 'uv==0.14.0';
const HAVE_UV = `command -v uv >/dev/null || { echo "install uv"; python3 -c 'import ensurepip, venv' 2>/dev/null || { ${install('python3-venv', 'python3-pip')}; }; python3 -m venv "$HOME/.ship-uv"; "$HOME/.ship-uv/bin/pip" install -q ${UV}; }`;
// psycopg2 comes as source only and is compiled; psycopg2-binary is not.
const PG_HEADERS = `if ! command -v pg_config >/dev/null && grep -qsE 'psycopg2([^a-z_-]|$)' requirements.txt pyproject.toml; then echo "install the postgres headers"; ${install('build-essential python3-dev libpq-dev', 'gcc python3-devel libpq-devel')}; fi`;
const PG_DRIVER = `ls .venv/lib/python*/site-packages | grep -qE '^(psycopg|asyncpg|pg8000)'`;
// SQLAlchemy 2.1 takes psycopg 3 for a postgresql:// address, also in an app that lists psycopg2 and never named a version of SQLAlchemy.
const PG_BOTH = `if ls -d .venv/lib/python*/site-packages/psycopg2 .venv/lib/python*/site-packages/sqlalchemy >/dev/null 2>&1; then uv pip install -q 'psycopg[binary]'; fi`;
// SQLAlchemy refuses postgres://, which some hosts still hand out.
const PG_SCHEME = 'case "$DATABASE_URL" in postgres://*) export DATABASE_URL="postgresql://${DATABASE_URL#postgres://}" ;; esac';
const PYTHON_PATH = `export PATH="$PWD/.venv/bin:$HOME/.ship-uv/bin:$PATH" PYTHONPATH="$PWD:$PWD/src" PYTHONUNBUFFERED=1`;
// Django answers only the host names in ALLOWED_HOSTS and takes a form only from its own origin. The name of a pod differs per provider
// and visitors come through Ship's address, so these settings are added on top of the project's own.
const DJANGO_FILE = 'ship_settings.py';
const DJANGO = `import importlib, os
globals().update({k: v for k, v in vars(importlib.import_module(os.environ["SHIP_SETTINGS"])).items() if k.isupper()})
ALLOWED_HOSTS = ["*"]
CSRF_TRUSTED_ORIGINS = [*globals().get("CSRF_TRUSTED_ORIGINS", []), *filter(None, [os.environ.get("SHIP_URL")])]
`;
const parse = (how) => { const [kind, sub, target, name] = checked(how).split(':'); return { kind, sub, target, name }; };
const djangoEnv = (settings, appUrl) => `export SHIP_SETTINGS="\${DJANGO_SETTINGS_MODULE:-${settings}}" SHIP_URL="${appUrl || ''}" DJANGO_SETTINGS_MODULE=ship_settings`;
const settingsOf = ({ kind, target }) => ((kind === 'django' || kind === 'procfile') && target !== '-' ? target : null);
const PROCFILE = (name) => `sh -c "$(sed -n 's/^${name}: *//p' Procfile | head -n 1)"`;
const PYTHON_START = {
  procfile: () => PROCFILE('web'),
  // --insecure lets Django serve its own style sheets when DEBUG is off; the flag exists only with its staticfiles app.
  django: () => `python manage.py runserver 0.0.0.0:${PORT} --noreload $(python manage.py help runserver 2>/dev/null | grep -o -m1 -e --insecure | head -n 1)`,
  asgi: ({ target, name }) => `uvicorn ${target}:${name} --host 0.0.0.0 --port ${PORT}`,
  asgifactory: ({ target, name }) => `uvicorn ${target}:${name} --factory --host 0.0.0.0 --port ${PORT}`,
  // One worker: an app that keeps something in memory would answer differently from each.
  wsgi: ({ target, name }) => `gunicorn --bind 0.0.0.0:${PORT} --threads 8 ${target}:${name}`,
  wsgifactory: ({ target, name }) => `gunicorn --bind 0.0.0.0:${PORT} --threads 8 "${target}:${name}()"`,
  // Its own origin check compares the visitor's address with the pod's, and Ship's address is neither.
  streamlit: ({ target }) => `streamlit run ${target} --server.port ${PORT} --server.address 0.0.0.0 --server.headless true --server.enableCORS false --server.enableXsrfProtection false`,
  script: ({ target }) => `python ${target}`,
};
const SERVER_OF = { asgi: 'uvicorn[standard]', asgifactory: 'uvicorn[standard]', wsgi: 'gunicorn', wsgifactory: 'gunicorn' };

export const pythonBuildScript = (appUrl, dir, how) => {
  const at = parse(how);
  const server = SERVER_OF[at.kind];
  const settings = settingsOf(at);
  return [
    'set -e', PATH_EXPORT, LOAD_ENV, `cd "${folder(dir)}"`,
    ...mongo(asWord), ...appEnv(appUrl, true),
    HAVE_UV, PYTHON_PATH, PG_HEADERS,
    'echo "install with uv"',
    'if [ -f uv.lock ]; then uv sync -q --frozen --no-dev; else uv venv -q --allow-existing .venv; if [ -f requirements.txt ]; then uv pip install -q -r requirements.txt; else uv pip install -q -r pyproject.toml; fi; fi',
    ...(server ? [`[ -x .venv/bin/${server.split('[')[0]} ] || uv pip install -q '${server}'`] : []),
    // Now it shows whether the app has a driver.
    PG_BOTH,
    ...postgres('postgresql', PG_DRIVER), LOAD_ENV, PG_SCHEME,
    ...(settings ? [
      `cd "${at.sub}"`,
      `echo ${btoa(DJANGO)} | base64 -d > ${DJANGO_FILE}`, djangoEnv(settings, appUrl),
      'echo "run migrate"; python manage.py migrate --noinput',
      `if ${codeHas('STATIC_ROOT')}; then python manage.py collectstatic --noinput >/dev/null || echo "collectstatic failed, going on"; fi`,
      `cd "${folder(dir)}"`,
    ] : ['if [ -f alembic.ini ] && command -v alembic >/dev/null; then echo "run alembic upgrade"; alembic upgrade head; fi']),
    // Flask-Migrate keeps its alembic.ini in migrations/ and needs the app.
    ...(at.kind.startsWith('wsgi') ? [`if [ -f migrations/alembic.ini ]; then echo "run flask db upgrade"; flask --app ${at.target}:${at.name} db upgrade; fi`] : []),
    ...(at.kind === 'procfile' ? [`if grep -q '^release:' Procfile; then echo "run release"; ${PROCFILE('release')}; fi`] : []),
  ].join('\n');
};
export const pythonStartCommand = (appUrl, dir, how) => {
  const at = parse(how);
  const settings = settingsOf(at);
  return `${WITH_DATABASES}; cd "${folder(dir)}" && ${PYTHON_PATH}; ${PG_SCHEME}; ${settings ? `export PYTHONPATH="$PWD/${at.sub}:$PYTHONPATH"; ${djangoEnv(settings, appUrl)}; ` : ''}${at.kind === 'django' ? `cd "${at.sub}"; ` : ''}(PORT=${PORT} HOST=0.0.0.0 GRADIO_SERVER_NAME=0.0.0.0 GRADIO_SERVER_PORT=${PORT} nohup ${PYTHON_START[at.kind](at)} > ${UP_LOG} 2>&1 &)`;
};
export const pythonApp = {
  name: 'python',
  async run({ pod, log, project, polls, dir, api: how }) {
    if (!Object.hasOwn(PYTHON_START, parse(how).kind)) throw fail('Ship cannot tell how this Python app starts');
    if (dir) await log(`the app is in ${dir}`);
    const url = domainOf(project.slug);
    await log(`python app: install and migrate, then start it as ${how.replace(/:[.]:/, ' ').replaceAll(':', ' ').replace(/ -$/, '')}`);
    await pod.job('build', pythonBuildScript(url, dir, how), 'build', polls.build);
    await log('start the app');
    const startup = pythonStartCommand(url, dir, how);
    await pod.step(startup, 'start');
    return { startup };
  },
};

// ---- go. Debian's Go fetches the version that go.mod asks for. The pod reports 64 CPUs but allows 512 processes, so fewer at once.
const GO_APP = '$HOME/.ship-app';
const GO_PATH = 'export PATH=$PATH:/usr/local/go/bin GOTOOLCHAIN=auto GOFLAGS="-p=4 -buildvcs=false"';
export const goBuildScript = (appUrl, dir, main) => [
  'set -e', PATH_EXPORT, LOAD_ENV, `cd "${folder(dir)}"`,
  ...mongo(asWord), ...appEnv(appUrl, true), ...postgres('postgres', HAS_POSTGRES), LOAD_ENV,
  GO_PATH,
  `command -v go >/dev/null || { echo "install go"; ${install('golang-go', 'golang')}; }`,
  'echo "go build"',
  `go build -o "${GO_APP}" "./${checked(main)}"`,
].join('\n');
// From the app's own folder, where its templates and static files are.
export const goStartCommand = (dir) => `${WITH_DATABASES}; cd "${folder(dir)}" && (PORT=${PORT} HOST=0.0.0.0 nohup "${GO_APP}" > ${UP_LOG} 2>&1 &)`;
export const goApp = {
  name: 'go',
  async run({ pod, log, project, polls, dir, api: main }) {
    if (dir) await log(`the app is in ${dir}`);
    await log(`go app: build ${main === '.' ? 'the main package' : main}`);
    await pod.job('build', goBuildScript(domainOf(project.slug), dir, main), 'build', polls.build);
    await log('start the app');
    const startup = goStartCommand(dir);
    await pod.step(startup, 'start');
    return { startup };
  },
};

// ---- dockerfile. A real Docker on the pod, where the provider allows one: some have it, some take it from apt, and a pod that is itself a
// container cannot run it. The app gets PORT, and port 3000 of the pod leads to the port the image names (EXPOSE, then its own PORT).
const D = 'sudo -E docker';
const DOCKER_FILE = '$HOME/.ship-docker.sh';
const READY = '$HOME/.ship-ready';
export const canDockerCommand = () => `if ${D} info >/dev/null 2>&1 || sudo unshare -m true 2>/dev/null; then echo yes; else echo no; fi`;
const DOCKER_UP = [
  `if ! ${D} info >/dev/null 2>&1; then`,
  '  (sudo sh -c "nohup dockerd > /tmp/dockerd.log 2>&1 &")',
  `  for i in $(seq 1 30); do ${D} info >/dev/null 2>&1 && break; sleep 1; done`,
  'fi',
  `${D} info >/dev/null 2>&1 || { echo "error: Docker did not start on this machine"; tail -n 5 /tmp/dockerd.log; exit 1; }`,
];
// Databases are containers beside the app, reached by their name: 127.0.0.1 inside a container is the container itself.
const dockerServices = (appUrl) => [
  ...appEnv(appUrl, true),
  `${D} network create ship >/dev/null 2>&1 || true`,
  `if [ -z "$DATABASE_URL" ] && ${HAS_POSTGRES} && ${codeHas('DATABASE_URL')}; then`,
  '  echo "start a local postgres"',
  `  PW=${RANDOM}`,
  `  ${D} run -q -d --name ship-postgres --network ship -e POSTGRES_USER=app -e POSTGRES_DB=app -e POSTGRES_PASSWORD="$PW" postgres:17-alpine >/dev/null`,
  `  ${addEnv('DATABASE_URL=postgresql://app:$PW@ship-postgres:5432/app?sslmode=disable')}`,
  'fi',
  ...MONGO_NAMES.flatMap((v) => [
    `if [ -z "$${v}" ] && ${codeHas(asWord(v))}; then`,
    '  echo "start a local mongodb"',
    `  ${D} inspect ship-mongo >/dev/null 2>&1 || ${D} run -q -d --name ship-mongo --network ship mongo:8 >/dev/null`,
    `  ${addEnv(`${v}=mongodb://ship-mongo:27017/app`)}`,
    'fi',
  ]),
];
// Also what the pod runs when it wakes up. -e NAME without a value passes the variable on, so no value is part of a command.
export const dockerUpScript = (dir = '') => [
  PATH_EXPORT, LOAD_ENV, ...DOCKER_UP,
  `for db in ship-postgres ship-mongo; do ${D} start $db >/dev/null 2>&1 || true; done`,
  `if ${D} inspect ship-postgres >/dev/null 2>&1; then for i in $(seq 1 30); do ${D} exec ship-postgres pg_isready -q -h 127.0.0.1 -U app && break; sleep 1; done; fi`,
  `EXPOSED=$(${D} image inspect -f '{{range $p, $x := .Config.ExposedPorts}}{{println $p}}{{end}}' ship-app | sed -n 's/^\\([0-9]*\\)\\/tcp$/\\1/p')`,
  `OWN=$(${D} image inspect -f '{{range .Config.Env}}{{println .}}{{end}}' ship-app | sed -n 's/^PORT=\\([0-9][0-9]*\\)$/\\1/p')`,
  'P=$OWN',
  'if [ -n "$EXPOSED" ] && ! echo "$EXPOSED" | grep -qx "$OWN"; then',
  // A base image can expose more than the app uses (Caddy: 80, 443 and its admin port), so what the repo itself says goes first.
  `  P=; for p in $(sed -nE 's/^[[:space:]]*EXPOSE[[:space:]]+([0-9]+).*/\\1/Ip' "${folder(dir)}/Dockerfile" | tail -n 1) 80 8080 8000 3000 5000 $EXPOSED; do if echo "$EXPOSED" | grep -qx "$p"; then P=$p; break; fi; done`,
  'fi',
  `P=\${P:-${PORT}}; echo "$P" > "$HOME/.ship-port"`,
  `NAMES=$(sed -nE 's/^(export )?([A-Za-z_][A-Za-z0-9_]*)=.*/-e \\2/p' "${ENV_FILE}" 2>/dev/null || true)`,
  `rm -f /tmp/up.exit "${READY}"; ${D} rm -f ship-app >/dev/null 2>&1 || true`,
  // The shell around it stays in the app's folder while the container runs, so src/why-down.js sees that the app is up.
  `cd "${folder(dir)}"; export D_RUN="run --rm --name ship-app --network ship -p ${PORT}:$P $NAMES -e PORT=$P ship-app"`,
  `(nohup sh -c '${D} $D_RUN; C=$?; echo "the container stopped with exit code $C"; echo $C > /tmp/up.exit' > ${UP_LOG} 2>&1 &)`,
].join('\n');
export const dockerBuildScript = (appUrl, dir = '') => [
  'set -e', PATH_EXPORT, LOAD_ENV, `cd "${folder(dir)}"`,
  `command -v dockerd >/dev/null || ${D} info >/dev/null 2>&1 || { echo "install docker"; { ${install('docker.io docker-buildx', 'docker')}; } || { ${install('docker.io', 'docker')}; }; }`,
  ...DOCKER_UP,
  'echo "docker build"',
  `${D} build -t ship-app .`,
  ...dockerServices(appUrl),
  `echo ${btoa(dockerUpScript(dir))} | base64 -d > "${DOCKER_FILE}"`,
].join('\n');
export const dockerStartCommand = () => `sh "${DOCKER_FILE}"`;
// Docker holds port 3000 as soon as the container is there, so a wrong port looks like silence from outside. This looks inside: which
// ports are open there, and whether only for the container itself.
export const dockerReadyScript = () => [
  'P=$(cat "$HOME/.ship-port")',
  'for i in $(seq 1 60); do',
  `  if [ "$(curl -s -o /dev/null -m 10 -w '%{http_code}' http://127.0.0.1:${PORT}/)" != 000 ]; then exit 0; fi`,
  '  if [ -f /tmp/up.exit ]; then break; fi',
  '  sleep 2',
  'done',
  `if [ ! -f /tmp/up.exit ]; then`,
  `  PID=$(${D} inspect -f '{{.State.Pid}}' ship-app)`,
  // Address and port in hex; 0B00007F is Docker's own name server.
  `  OPEN=$(sudo cat /proc/$PID/net/tcp /proc/$PID/net/tcp6 2>/dev/null | awk '$4 == "0A" { print $2 }' | grep -v '^0B00007F' || true)`,
  `  PUBLIC=$(for a in $(echo "$OPEN" | grep -vE '^(0100007F|0{24}01000000):' || true); do printf '%d\\n' "0x\${a##*:}"; done | sort -un | paste -sd ' ')`,
  '  if [ -n "$OPEN" ] && [ -z "$PUBLIC" ]; then echo "error: the app in the container listens only on localhost, where nothing outside the container reaches it. Let it listen on 0.0.0.0"; ',
  '  elif [ -n "$PUBLIC" ] && ! echo " $PUBLIC " | grep -q " $P "; then echo "error: the app in the container listens on port $PUBLIC, but Ship expects $P. Put EXPOSE with the right port in the Dockerfile, or read the port from PORT"; ',
  '  else echo "error: the app in the container did not answer on port $P in time"; fi',
  'fi',
  logCommand(UP_LOG),
  'exit 1',
].join('\n');
export const dockerfile = {
  name: 'dockerfile',
  async run({ pod, log, project, polls, dir }) {
    if (dir) await log(`the app is in ${dir}`);
    await log('dockerfile: build the image and run it with Docker on the pod');
    if ((await pod.read(canDockerCommand())) === 'no') {
      throw fail('this repo needs Docker for its Dockerfile, and this provider cannot run it. Freestyle and Vercel can: connect one in Providers, choose it for this project in Details, and deploy again');
    }
    await pod.job('build', dockerBuildScript(domainOf(project.slug), dir), 'build', polls.build);
    await log('start the app');
    await pod.step(dockerStartCommand(), 'start');
    await pod.job('ready', dockerReadyScript(), 'start', polls.build);
    return { startup: dockerStartCommand() };
  },
};

// ---- noserver: Python or Go code, and nothing in it says how it is started.
export const noServer = {
  name: 'noserver',
  async run({ dir, api: language }) {
    const where = dir ? ` in ${dir}` : '';
    throw fail(language === 'go'
      ? `found Go code${where}, but not one program to start: Ship needs a main package at the top or in cmd/server, or a Dockerfile`
      : `found Python code${where}, but not how it starts: Ship looks for Django, a Flask or FastAPI app, Streamlit, a main.py or a Procfile with a web line, or a Dockerfile`);
  },
};
