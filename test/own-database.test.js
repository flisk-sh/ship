// Data after sleep (ADR 0042): Ship says when a database is lost with the pod, and takes the address of the person's own.
import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromePath, openChrome } from './chrome.js';
import { fits, newShip, says } from './local-ship.js';
import { databaseNames, podDatabasesCommand } from '../src/own-database.js';
import { projectList } from '../src/overview.js';
import { envFile } from '../src/secrets.js';
import { PAGE } from '../src/page.js';
import { fakeD1 } from './d1.js';
import { keyEnv } from './fleet-key.js';

test('only the addresses Ship made up count, not a secret, and only their names are read', () => {
  const home = mkdtempSync(join(tmpdir(), 'ship-db-'));
  const names = () => databaseNames(execFileSync('sh', ['-c', podDatabasesCommand()], { env: { ...process.env, HOME: home } }).toString());
  expect(names()).toEqual([]);
  writeFileSync(join(home, '.ship.env'), envFile({ DATABASE_URL: 'postgres://me:pw@db.example/x' }));
  expect(names()).toEqual([]);
  writeFileSync(join(home, '.ship.env'), `${envFile({ DATABASE_URL: 'postgres://me:pw@db.example/x' })}MONGO_URL=mongodb://127.0.0.1:27017/app\nMONGODB_URI=mongodb://127.0.0.1:27017/app\nBASE_URL=https://x\n`);
  expect(names()).toEqual(['MONGODB_URI', 'MONGO_URL']);
  rmSync(home, { recursive: true });
});

test('the list says it for a live and a sleeping app, not for a stopped one or a stored site', async () => {
  const list = async (status, slept, isStatic = 0) => {
    const d = fakeD1();
    d.raw.run("INSERT INTO projects (id, owner, repo, user_login, slug, created_at, target) VALUES ('p1', 'o', 'r', 'octo', 'r-o', 'now', 'fleet')");
    d.raw.run("INSERT INTO deployments (id, project_id, status, slept, static, pod_databases, created_at) VALUES ('d1', 'p1', ?, ?, ?, 'DATABASE_URL', 'now')", [status, slept, isStatic]);
    return (await projectList({ DB: d, ...keyEnv }, 'octo', { fetchImpl: async () => Response.json({ pods: [] }) })).projects[0].podDatabases;
  };
  expect(await list('live', 0)).toEqual(['DATABASE_URL']);
  expect(await list('stopped', 1)).toEqual(['DATABASE_URL']);
  expect(await list('stopped', 0)).toEqual([]);
  expect(await list('live', 0, 1)).toEqual([]);
});

test('the address is found in what people paste, and one that cannot work is refused in words', () => {
  const src = PAGE.match(/const OWN_DATABASE = [^]*?\n\];\n/)[0] + PAGE.match(/function databaseAddress[^]*?\n}\n/)[0];
  const [postgres, mongo, of] = new Function(`${src} return [...OWN_DATABASE, databaseAddress];`)();
  const neon = 'postgresql://me:p%40w@ep-x.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
  expect(of(postgres, ` psql '${neon}' `)).toEqual({ address: neon });
  expect(of(mongo, 'mongodb+srv://me:pw@c0.ab1.mongodb.net/?appName=C0')).toEqual({ address: 'mongodb+srv://me:pw@c0.ab1.mongodb.net/?appName=C0' });
  expect(of(mongo, 'mongodb+srv://me:<db_password>@c0.ab1.mongodb.net/').error).toContain('password');
  expect(of(postgres, 'mongodb://a.example/x').error).toContain('postgresql://');
  for (const host of ['localhost:5432', '127.0.0.1', '[::1]:5432']) expect(of(postgres, `postgres://me:pw@${host}/x`).error).toContain('own computer');
  expect(of(postgres, 'postgres://localhost:pw@db.example/x').address).toBeTruthy();
});

const browserTest = chromePath || process.env.CI ? test.concurrent : test.skip;
const ADDRESS = 'postgresql://me:only_for_this_test@db.example.test/app';

browserTest('a person is told that data is lost, connects their own database, and is told no more, on a phone', async () => {
  const ship = newShip({ database: 'DATABASE_URL' });
  ship.connections.upstash = { hint: 'test' };
  let chrome;
  try {
    chrome = await openChrome({ width: 375, height: 812, mobile: true });
    const { until, click, type, read } = chrome;
    await chrome.goto(`${ship.origin}/?repo=octo/shop`);
    await until(says('Sign in with GitHub'), 'the sign-in button');
    await click('#go');
    await until(says('Press Deploy to put octo/shop online.'), 'the way back from sign-in');
    await click('#go');
    await until(says("This app's data is lost when it sleeps"), 'the warning', 30000);
    expect(await read(fits)).toBe(true);
    expect(ship.deploys()[0].log).toContain('the database for DATABASE_URL is on this pod');

    await click('.keep summary');
    expect(await read("document.querySelector('.keep').innerText")).toContain('Neon');
    expect(await read(fits)).toBe(true);
    await type('.keep input', 'postgres://localhost/app');
    await click('.keep form button');
    await until(says('That database is on your own computer.'), 'the reason it was refused');
    expect(ship.deploys()).toHaveLength(1);

    await read("document.querySelector('.keep input').value = ''");
    await type('.keep input', ADDRESS);
    await click('.keep form button');
    await until(says('Putting octo/shop online'), 'the second deploy');
    await until(says('octo/shop is live'), 'the live screen', 30000);
    expect(await read("!document.querySelector('.keep')")).toBe(true);
    expect(ship.deploys()).toHaveLength(2);
    expect(ship.written.at(-1)).toBe(`export DATABASE_URL='${ADDRESS}'\n`);
    // The address is nowhere in the page, the browser's storage or the logs.
    expect(await read('document.documentElement.outerHTML + JSON.stringify(localStorage)')).not.toContain('only_for_this_test');
    expect(JSON.stringify(ship.deploys())).not.toContain('only_for_this_test');
    expect(chrome.errors).toEqual([]);
  } finally {
    await chrome?.close();
    ship.stop();
  }
}, 90000);
