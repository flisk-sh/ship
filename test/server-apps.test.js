import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import { detectKind, siteKindCommand } from '../src/app-kinds.js';
import { databaseNames, podDatabasesCommand } from '../src/own-database.js';
import { fail } from '../src/pod.js';
import { dockerBuildScript, dockerReadyScript, dockerUpScript, goBuildScript, goStartCommand, pythonBuildScript, pythonStartCommand } from '../src/server-apps.js';

function inHome(files, work) {
  const home = mkdtempSync(join(tmpdir(), 'ship-server-'));
  try {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(home, name)), { recursive: true });
      writeFileSync(join(home, name), text);
    }
    return work(home);
  } finally { rmSync(home, { recursive: true, force: true }); }
}
const find = (files) => inHome(Object.fromEntries(Object.entries(files).map(([n, t]) => [`app/${n}`, t])), (home) => execFileSync('sh', ['-c', siteKindCommand()], { env: { PATH: process.env.PATH, HOME: home }, encoding: 'utf8' }).trim());
const py = (files) => find({ 'requirements.txt': 'x', ...files });
const flask = 'from flask import Flask\napp = Flask(__name__)\n';
const main = 'package main\n\nfunc main() {}\n';
const manage = (q) => `import os\nos.environ.setdefault(${q}DJANGO_SETTINGS_MODULE${q}, ${q}shop.settings${q})\n`;

describe('how a Python app starts', () => {
  test.each([
    ['Flask', { 'app.py': flask }, 'python . wsgi:.:app:app'],
    ['FastAPI with a type, in app/', { 'app/main.py': 'import fastapi\napi: fastapi.FastAPI = fastapi.FastAPI(\n  title="x")' }, 'python . asgi:.:app.main:api'],
    ['a file in src/ is imported without src', { 'src/main.py': 'app = FastAPI()' }, 'python . asgi:.:main:app'],
    ['a factory in a package', { 'shop/__init__.py': 'from flask import Flask\ndef create_app(test=None):\n    app = Flask(__name__)' }, 'python . wsgifactory:.:shop:create_app'],
    ['an app a factory made', { 'blog.py': 'from app import create_app\napp = create_app()', 'app/__init__.py': 'def create_app(): return Flask(__name__)' }, 'python . wsgi:.:blog:app'],
    ['the same with FastAPI', { 'requirements.txt': 'fastapi==1', 'main.py': 'app = create_app()' }, 'python . asgi:.:main:app'],
    ['Dash', { 'app.py': 'app = Dash(__name__)\nserver = app.server\n' }, 'python . wsgi:.:app:server'],
    ['Django', { 'manage.py': manage("'") }, 'python . django:.:shop.settings'],
    ['Django in a folder', { 'site1/manage.py': manage('"'), 'app.py': flask }, 'python . django:site1:shop.settings'],
    ['Streamlit', { 'streamlit_app.py': 'import streamlit as st' }, 'python . streamlit:.:streamlit_app.py'],
    ['a Procfile wins', { Procfile: 'release: x\nweb: gunicorn a:b\n', 'app.py': flask }, 'python . procfile:.:-'],
    ['a Procfile for Django', { Procfile: 'web: gunicorn a:b\n', 'manage.py': manage("'") }, 'python . procfile:.:shop.settings'],
    ['a Procfile without a web line', { Procfile: 'worker: x\n', 'app.py': flask }, 'python . wsgi:.:app:app'],
    ['only a main.py', { 'main.py': 'print(1)' }, 'python . script:.:main.py'],
    ['Django in a folder with a Procfile', { Procfile: 'web: x\n', 'site1/manage.py': manage("'") }, 'python . procfile:site1:shop.settings'],
    ['of two apps the one that uses the other', { 'admin.py': 'admin = FastAPI()', 'service.py': 'from admin import admin\napp = FastAPI()' }, 'python . asgi:.:service:app'],
    ['of two unrelated apps the one called app', { 'a.py': 'x = FastAPI()', 'b.py': 'app = FastAPI()' }, 'python . asgi:.:b:app'],
    ['the Streamlit page, not its helper', { 'auth.py': 'import streamlit as st', 'streamlit_app.py': 'import auth\nimport streamlit' }, 'python . streamlit:.:streamlit_app.py'],
    ['src/ as a package', { 'src/__init__.py': 'def create_app(): return Flask(__name__)' }, 'python . wsgifactory:.:src:create_app'],
    ['src/ with relative imports', { 'src/main.py': 'from .db import x\napp = FastAPI()' }, 'python . asgi:.:src.main:app'],
    ['tests are no app', { 'test_app.py': flask }, 'noserver . python'],
    ['an indented app is no app', { 'util.py': '  app = Flask(__name__)' }, 'noserver . python'],
  ])('%s', (_, files, answer) => expect(py(files)).toBe(answer));

  test('pyproject.toml counts, code alone does not, and one usual folder is searched', () => {
    expect(find({ 'pyproject.toml': '', 'app.py': flask })).toBe('python . wsgi:.:app:app');
    expect(find({ 'app.py': flask })).toBe('none');
    expect(find({ 'backend/requirements.txt': '', 'backend/app.py': flask })).toBe('python backend wsgi:.:app:app');
  });
});

describe('Go, Dockerfile and what goes first', () => {
  test('the main package at the top, the only one, or the one with a server name', () => {
    expect(find({ 'go.mod': '', 'main.go': main })).toBe('go . .');
    expect(find({ 'go.mod': '', 'x.go': 'package x', 'cmd/shop/main.go': main })).toBe('go . cmd/shop');
    expect(find({ 'go.mod': '', 'cmd/migrate/main.go': main, 'cmd/server/main.go': main })).toBe('go . cmd/server');
    expect(find({ 'go.mod': '', 'cmd/a/main.go': main, 'cmd/b/main.go': main })).toBe('noserver . go');
    expect(find({ 'go.mod': '', 'gen.go': `//go:build ignore\n\n${main}`, 'a_test.go': main })).toBe('noserver . go');
  });

  test('a known start goes before a Dockerfile, a Dockerfile before a guess and before a refusal', () => {
    expect(py({ Dockerfile: '', 'app.py': flask })).toBe('python . wsgi:.:app:app');
    expect(py({ Dockerfile: '', 'main.py': 'print(1)' })).toBe('dockerfile .');
    expect(find({ Dockerfile: '', 'Cargo.toml': '' })).toBe('dockerfile .');
    const site = { 'frontend/package.json': '{"scripts":{"build":"x"}}', 'frontend/index.html': '' };
    expect(find({ ...site, 'backend/requirements.txt': '', 'backend/app.py': flask })).toBe('several frontend,backend');
    expect(find({ ...site, 'backend/requirements.txt': '', 'backend/app.py': flask, Dockerfile: '' })).toBe('dockerfile .');
    expect(find({ Dockerfile: '', 'requirements.txt': '', 'app.py': flask, 'package.json': '{"scripts":{"start":"x"}}' })).toBe('node .');
  });

  test('names the shell could read are not used', () => {
    expect(py({ 'a$(id).py': flask })).toBe('noserver . python');
    expect(py({ 'a$(id)/manage.py': manage("'") })).toBe('noserver . python');
    expect(find({ 'go.mod': '', 'cmd/a$(id)/main.go': main })).toBe('noserver . go');
    for (const how of ['wsgi:.:app:$(id)', 'wsgi:.:app:a;b', 'django:../x:y']) expect(() => pythonStartCommand(null, '', how)).toThrow('cannot use');
    expect(() => goBuildScript(null, '', '$(id)')).toThrow('cannot use');
    expect(() => goStartCommand('a b')).toThrow('cannot use');
  });
});

// Every command must be one the pod's shell can read.
test('the scripts are valid shell', () => {
  const hows = ['procfile:.:-', 'procfile:.:a.settings', 'django:site1:a.settings', 'asgi:.:a:b', 'asgifactory:.:a:b', 'wsgi:.:a:b', 'wsgifactory:.:a:b', 'streamlit:.:a.py', 'script:.:a.py'];
  const url = 'https://shop-octo.app.flisk.si';
  const scripts = [...hows.flatMap((how) => [pythonBuildScript(url, 'api', how), pythonStartCommand(url, 'api', how)]), goBuildScript(url, '', 'cmd/server'), goStartCommand(''), dockerBuildScript(url), dockerUpScript(), dockerUpScript("svc"), dockerReadyScript()];
  for (const script of scripts) expect(spawnSync('sh', ['-n'], { input: script, encoding: 'utf8' }).stderr).toBe('');
});

test('Django gets every host name and only the project\'s own address for forms', () => {
  const script = pythonBuildScript('https://shop-octo.app.flisk.si', '', 'django:.:base');
  const line = script.split('\n').find((l) => l.endsWith('> ship_settings.py'));
  const seen = inHome({ 'base.py': "DEBUG = False\nALLOWED_HOSTS = ['a.test']\nCSRF_TRUSTED_ORIGINS = ['https://a.test']\nhelper = 1\n" }, (home) => {
    execFileSync('sh', ['-c', line], { cwd: home });
    return execFileSync('python3', ['-c', 'import ship_settings as s; print(s.DEBUG, s.ALLOWED_HOSTS, s.CSRF_TRUSTED_ORIGINS, hasattr(s, "helper"))'], { cwd: home, env: { PATH: process.env.PATH, SHIP_SETTINGS: 'base', SHIP_URL: 'https://shop-octo.app.flisk.si' }, encoding: 'utf8' }).trim();
  });
  expect(seen).toBe("False ['*'] ['https://a.test', 'https://shop-octo.app.flisk.si'] False");
});

test('BASE_URL is set only for code that has no address of its own for it', () => {
  const line = goBuildScript('https://shop-octo.app.flisk.si', '', '.').split('\n').find((l) => l.includes('$BASE_URL'));
  const set = (code) => inHome({ 'a.py': code }, (home) => { execFileSync('sh', ['-c', line], { cwd: home, env: { PATH: process.env.PATH, HOME: home } }); try { return readFileSync(join(home, '.ship.env'), 'utf8').trim(); } catch { return ''; } });
  for (const code of ["os.environ['BASE_URL']", "os.environ.get('BASE_URL')", 'os.Getenv("BASE_URL")', 'os.getenv("BASE_URL")']) expect(set(code)).toBe('BASE_URL=https://shop-octo.app.flisk.si');
  for (const code of ["BASE_URL = os.getenv('BASE_URL', 'https://api.example.com')", "BASE_URL = 'https://api.example.com'"]) expect(set(code)).toBe('');
});

// The start script of a Dockerfile app, with a `docker` that writes down what it is asked.
describe('running an image', () => {
  const start = (exposed, env, secrets = '', file = '') => inHome({
    'bin/sudo': '#!/bin/sh\nwhile [ "$1" = -E ]; do shift; done\nexec "$@"\n',
    'bin/docker': `#!/bin/sh\ncase "$*" in *ExposedPorts*) printf '${exposed}' ;; *Config.Env*) printf '${env}' ;; "inspect "*) exit 1 ;; "run "*) echo "$*" > "$HOME/run.txt" ;; esac\n`,
    'app/Dockerfile': file, '.ship.env': secrets,
  }, (home) => {
    execFileSync('sh', ['-c', `chmod +x "$HOME"/bin/*`], { env: { PATH: process.env.PATH, HOME: home } });
    execFileSync('sh', ['-c', dockerUpScript()], { env: { PATH: `${home}/bin:${process.env.PATH}`, HOME: home } });
    for (let i = 0; i < 50; i++) { try { return readFileSync(join(home, 'run.txt'), 'utf8').trim(); } catch { Bun.sleepSync(100); } }
  });

  test('port 3000 leads to EXPOSE, then to the PORT of the image, then to 3000', () => {
    expect(start('8080/tcp\\n', 'PATH=/bin\\n')).toContain('-p 3000:8080 -e PORT=8080 ship-app');
    expect(start('2019/tcp\\n443/tcp\\n443/udp\\n80/tcp\\n', '')).toContain('-p 3000:80 ');
    expect(start('443/tcp\\n80/tcp\\n9000/tcp\\n', '', '', 'FROM a\nEXPOSE 80\nFROM b\nexpose 9000 9001\n')).toContain('-p 3000:9000 ');
    expect(start('7001/tcp\\n', '')).toContain('-p 3000:7001 ');
    expect(start('80/tcp\\n8000/tcp\\n', 'PORT=8000\\n')).toContain('-p 3000:8000 ');
    expect(start('', 'PORT=5000\\n')).toContain('-p 3000:5000 ');
    expect(start('', '')).toContain('-p 3000:3000 ');
  });

  test('secrets are passed on by name, never by value', () => {
    const run = start('', '', "export STRIPE_KEY='sk_only_here'\nDATABASE_URL=postgresql://x\n");
    expect(run).toContain('-e STRIPE_KEY -e DATABASE_URL -e PORT=3000');
    expect(run).not.toContain('sk_only_here');
  });

  test('its databases are known as lost with the pod', () => {
    const add = dockerBuildScript(null).split('\n').find((l) => l.includes('echo "DATABASE_URL='));
    const names = inHome({ '.ship.env': '' }, (home) => execFileSync('sh', ['-c', `PW=x; ${add}; ${podDatabasesCommand()}`], { env: { PATH: process.env.PATH, HOME: home }, encoding: 'utf8' }));
    expect(databaseNames(names)).toEqual(['DATABASE_URL']);
  });
});

describe('what a person reads when it cannot run', () => {
  const pod = (reads, failJob = null) => ({
    read: async (cmd) => Object.entries(reads).find(([k]) => cmd.includes(k))?.[1] ?? '',
    step: async () => {},
    job: async (name, _, what) => { if (name === failJob) throw fail(`${what} failed: boom`); return ''; },
  });
  const run = async (p) => (await detectKind(p)).run({ pod: p, log: async () => {}, project: { slug: 'a-b' }, polls: { build: 1 } });

  test('a provider without Docker is named as the reason', async () => {
    await expect(run(pod({ _config: 'dockerfile .', unshare: 'no' }))).rejects.toThrow('this provider cannot run it. Freestyle and Vercel can');
    expect((await run(pod({ _config: 'dockerfile .', unshare: 'yes' }))).startup).toContain('.ship-docker.sh');
    await expect(run(pod({ _config: 'dockerfile .', unshare: 'yes' }, 'ready'))).rejects.toThrow('start failed: boom');
  });

  test('code without a start says what Ship looks for', async () => {
    await expect(run(pod({ _config: 'noserver api python' }))).rejects.toThrow('found Python code in api, but not how it starts');
    await expect(run(pod({ _config: 'noserver . go' }))).rejects.toThrow('found Go code, but not one program to start');
    await expect(run(pod({ _config: 'python . nonsense:.:x' }))).rejects.toThrow('cannot tell how this Python app starts');
  });

  test('python and go answer their start command for wake-ups', async () => {
    expect(await run(pod({ _config: 'python api wsgi:.:app:app' }))).toEqual({ startup: pythonStartCommand('https://a-b.app.flisk.si', 'api', 'wsgi:.:app:app') });
    expect(await run(pod({ _config: 'go . cmd/server' }))).toEqual({ startup: goStartCommand('') });
  });
});
