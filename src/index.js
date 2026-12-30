import { parseRepo } from './validate.js';
import { ICON_SVG } from './icon.js';
import { northStar } from './north-star.js';
import { domainOf, freeSlug, proxyToPod, slugOfHost } from './domain.js';
import { isFliskSite, shortDomainOf, shortNameOfHost } from './short-name.js';
import { SHORT_OF_P, approverList, askName, cancelRequest, decide, isApprover, removeName, resolveShort, shortInfo, waitingCount } from './short-requests.js';
import { previewRoute, servePreview } from './previews.js';
import { serveStatic, uploadRoute } from './static-site.js';
import { CRAWLER_FILES, isPage, pageHtml, sharedPage } from './pages.js';
import { OG_PNG } from './og.generated.js';
import { BUTTON_SVG, isButtonPress } from './button.js';
import { OWNS, claimRows, owns } from './people.js';
import { auth, readAccount, readSession, siteOf } from './session.js';
import { PROVIDERS, checkSecrets, checkUserKey, hasUserKey, keyHeldByAnother, saveSecrets, saveUserKey, secretNames } from './secrets.js';
import { lookAt, lookPath } from './look.js';
import { githubProxy } from './github-proxy.js';
import { appPath, sevallaClient } from './sevalla.js';

import { TARGET_NAMES, TARGETS, targetOf } from './targets.js';
import { lastDeployments, projectList } from './overview.js';
import { folderOf, foundFolders } from './app-folder.js';
import { databaseNames } from './own-database.js';
import { providerList, whyNot } from './fleet-providers.js';
import { FACTS } from './fleet-providers.generated.js';
import { deployError, deployStep } from './deploy-steps.js';
import { asksNoMachine } from './deploy-job.js';
import { NOT_STARTED, startJob, wakeOnVisit } from './wake.js';
import { startWatch } from './watch.js';
import { repoProblem, sourceRoute } from './private-repo.js';
import { fleetClient } from './fleet.js';
import { deleteProjectRows, personRoute } from './person.js';
import { practiceRoute } from './practice.js';
import { checkKey, serviceCall } from './service-callers.js';
import { traced } from './trace.js';
import { isProjectId, platformClient } from './platform.js';
import { appGone, appLive, beforeDelete, firstSetting, includedApps, putAll, startSetting } from './search.js';

const SECURITY_HEADERS = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-content-type-options': 'nosniff',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};
const API_CSP = "default-src 'none'; frame-ancestors 'none'";
const PAGE_CSP = "default-src 'none'; script-src 'self' https://flisk.si https://flisk.sh; style-src 'self' 'unsafe-inline' https://flisk.si; font-src https://raw.githubusercontent.com; img-src 'self' data: https://github.com https://avatars.githubusercontent.com https://flisk.si; connect-src 'self' https://analytics.flisk.si https://api.github.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json', 'content-security-policy': API_CSP, ...SECURITY_HEADERS },
});
const page = (html, status = 200) => new Response(html, {
  status,
  headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'content-security-policy': PAGE_CSP, ...SECURITY_HEADERS },
});
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
const ID = /^[0-9a-f]{16}$/;
const tail = (log, n = 30) => String(log || '').split('\n').filter(Boolean).slice(-n).join('\n');

const BAD_FOLDER = 'Write the folder as in the repo, such as apps/web. Letters, digits, dots, - and _ work.';

// Why a deploy the person asks for could only fail, or null: nothing to run it on, or a repository Ship cannot read. Said now, not by
// git in the log of a machine that was started for nothing. Without an answer from GitHub the deploy goes on.
async function deployProblem(env, project, login, opts) {
  const blocked = await targetOf(project).ready(env, project, login, opts);
  // Pages that need no build are the one thing that goes online without a provider (ADR 0047).
  if (blocked) return blocked.needs === 'provider' && (await asksNoMachine(env, project, opts.githubFetch)) ? null : blocked;
  const problem = await repoProblem(env, project, login, opts.githubFetch);
  return problem ? { ...problem, needs: 'repo', status: 400 } : null;
}

export async function handle(request, env, opts = {}) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  const origin = url.origin;

  // A request forwarded by Founder's Worker for <slug>.app.flisk.si: serve the site that name belongs to.
  // Or a visit to a short name, <name>.flisk.sh. A reserved name nobody holds is another Flisk site: the request goes on to it (ADR 0020).
  const short = shortNameOfHost(url.hostname);
  // The preview of a pull request, pr-<number>--<name>.flisk.sh (ADR 0050). Nobody can hold a short name with two hyphens in a row.
  if (short?.includes('--')) return servePreview(env, request, short);
  const found = short === null ? null : await resolveShort(env.DB, short);
  // A name that was changed goes on to the new one for a while (ADR 0026). 307, so no browser keeps it for good.
  if (found?.redirect) return new Response(null, { status: 307, headers: { location: found.redirect + path + url.search, 'cache-control': 'no-store' } });
  const siteSlug = short === null ? slugOfHost(url.hostname) : found?.slug;
  if (short !== null && !siteSlug && isFliskSite(short)) return (opts.fetchImpl || fetch)(request);
  if (short !== null && !siteSlug) return new Response('No site has this name.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  if (siteSlug) return (await serveStatic(env, siteSlug, request)) || (await wakeOnVisit(env, request, siteSlug, opts)) || proxyToPod(env, request, siteSlug, opts.fetchImpl);

  // A pod uploading the files of a site it just built (token per running deployment).
  if (path.startsWith('/api/upload/')) return (await uploadRoute(env, request, url)) || json({ error: 'not found' }, 404);

  // A GitHub job that sends or takes away the preview of a pull request (ADR 0050), with the token GitHub signs for it.
  if (path === '/api/previews') return previewRoute(env, request, opts.githubKeys);

  // A pod cloning a private repository (ADR 0045), with a token per running deployment too.
  if (path.startsWith('/api/source/')) return sourceRoute(env, request, url, opts.githubFetch);

  // Deployed apps read public GitHub through ship, with a key per project; the real token stays in this Worker.
  if (path.startsWith('/gh/')) return githubProxy(env, request, url, opts.fetchImpl);

  // One number about all of Ship, for anyone: how many apps people put online last week (ADR 0058).
  if (method === 'GET' && path === '/api/north-star') return json(await northStar(env, opts.now));

  // Another Flisk service calling for a person (ADR 0030). A token opens only the routes in service-callers.js; it is refused on
  // every other one, also when a cookie comes with it.
  if (method === 'GET' && path === '/fs1/check') return new Response(null, { status: (await checkKey(env, request)) ? 204 : 401 });
  // account.flisk.si, for a person who downloads or deletes their data (ADR 0033). It has a caller list of its own.
  const personAnswer = await personRoute(env, request, opts);
  if (personAnswer) return personAnswer;
  const service = await serviceCall(env, request, path);
  if (service?.refused) {
    console.log(JSON.stringify({ service_refused: service.refused, path }));
    return json({ error: 'this service token is not accepted here' }, 401);
  }
  // Flisk Search asks which apps to read. It asks as itself and for no person, so this ends here (flisk-sh/connectors ADR 0171).
  if (path === '/service/apps') return service ? json(await includedApps(env, url.searchParams.get('after'))) : json({ error: 'only Flisk Search can ask this' }, 401);
  // A practice token reaches the practice routes and nothing else: no Fleet, no Sevalla, no GitHub, no public address (ADR 0151).
  if (service?.practice) return practiceRoute(env, path, method, request, service);
  // A tab opened before the person switched accounts must not show or change the new account's things (flisk-sh/connectors
  // ADR 0133). So the page says which account it was opened with, and has to when it changes something.
  if (!service && path.startsWith('/api/')) {
    const opened = request.headers.get('x-flisk-account');
    const mine = opened || method !== 'GET' ? await readAccount(env, request) : null;
    if (mine && opened !== String(mine.id)) {
      return json({ error: opened ? `You switched to ${mine.login} in another tab. Reload this page to go on.` : 'This page is out of date. Reload it to go on.', needs: 'reload' }, 409);
    }
  }
  // The GitHub id of the signed-in person. A service call may come without it (ADR 0032): the id is then null, and rows are
  // matched by login.
  const account = service ? { login: service.login, id: service.id } : await readAccount(env, request);
  const myId = account?.id ?? null;
  const person = async () => account?.login ?? null;

  // The pages. Any other address shows the same page with "not found", at the end of this function.
  if (method === 'GET' && isPage(path)) {
    await startWatch(env);
    const html = await pageHtml(env, origin, { isClick: /^\/deploy\/?$/.test(path) && isButtonPress(request, opts.buttonPages) });
    return html ? page(html) : page('<p>Ship could not open its page. Reload to try again.</p>', 503);
  }
  if ((method === 'GET' || method === 'HEAD') && Object.hasOwn(CRAWLER_FILES, path)) {
    const [type, body] = CRAWLER_FILES[path];
    return new Response(method === 'HEAD' ? null : body, { headers: { 'content-type': type, 'cache-control': 'public, max-age=3600', ...SECURITY_HEADERS } });
  }
  if (method === 'GET' && sharedPage(path)) return new Response(null, { status: 301, headers: { location: sharedPage(path) } });

  if (method === 'GET' && path === '/og.png') return new Response(Uint8Array.from(atob(OG_PNG), (c) => c.charCodeAt(0)), {
    headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400', ...SECURITY_HEADERS },
  });

  // The README button: <a href="https://ship.flisk.si/?repo=owner/name"><img src="https://ship.flisk.si/button.svg"></a>
  if (method === 'GET' && path === '/button.svg') return new Response(BUTTON_SVG, {
    headers: { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'public, max-age=86400', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", ...SECURITY_HEADERS },
  });

  // Sign-in: identity comes from login.flisk.si (the same GitHub app as chat), through the shared file flisk-session.js.
  // ?next= is the page to come back to, on this site only. ?switch=1 opens GitHub's own picker, and ?as=<name> suggests the account in it (flisk-sh/connectors ADR 0133).
  if (method === 'GET' && path === '/auth/start') {
    if (!auth.ready(env)) return page('<p>Sign-in is not set up on this copy of Ship yet.</p>', 503);
    return auth.start(request, siteOf(env, request));
  }
  if (method === 'GET' && path === '/auth/done') {
    const { user: who, next } = auth.ready(env) ? await auth.done(request, siteOf(env, request)) : { user: null };
    if (!who) return page('<p>The sign-in link expired. <a href="/auth/start">Start again</a>.</p>', 400);
    await claimRows(env, who, opts);
    return auth.finish(siteOf(env, request), who, next);
  }
  if (method === 'POST' && (path === '/auth/signout' || path === '/auth/logout')) { // /auth/logout is the old address
    const headers = new Headers({ location: '/' });
    headers.append('set-cookie', auth.signOut(siteOf(env, request)));
    return new Response(null, { status: 303, headers });
  }
  if (method === 'GET' && path === '/api/me') {
    if (!account) return json({ error: 'not signed in' }, 401);
    const { login, id } = account;
    return isApprover(env, login) ? json({ login, id, approver: true, waiting: await waitingCount(env.DB) }) : json({ login, id });
  }

  let m;
  // The person's own providers: which exist, which are connected, and adding or removing a key. Ship keeps no copy.
  if (method === 'GET' && path === '/api/providers') {
    const login = await readSession(env, request);
    if (!login) return json({ error: 'sign in first' }, 401);
    const list = await providerList(env, login, opts.fetchImpl).catch(() => null);
    return list ? json(list) : json({ error: 'could not read your providers from Fleet, try again' }, 502);
  }
  m = /^\/api\/providers\/([a-z0-9]+)$/.exec(path);
  if (m && (method === 'PUT' || method === 'DELETE')) {
    const login = await readSession(env, request);
    if (!login) return json({ error: 'sign in first' }, 401);
    if (!Object.hasOwn(FACTS, m[1])) return json({ error: 'not found' }, 404);
    const client = fleetClient(env, login, opts.fetchImpl);
    let res;
    if (method === 'DELETE') res = await client.disconnect(m[1]);
    else {
      const body = await request.json().catch(() => ({}));
      const fields = Object.fromEntries(FACTS[m[1]].fields.map((f) => [f.id, String(body?.[f.id] ?? '').slice(0, 400)]));
      res = await client.connect(m[1], fields);
    }
    if (res.error) return json({ error: res.error }, res.status === 400 ? 400 : 502);
    return json({ ok: true });
  }

  // The person's own Flisk projects, from flisk.si's platform (ADR 0034). Only the ones with a repository. `available` is false whenever the
  // platform could not be asked, and then the page shows its ordinary field. "Save to my projects" is the only way ship adds one there.
  if (path === '/api/flisk-projects' && (method === 'GET' || method === 'POST')) {
    const login = await readSession(env, request);
    if (!login) return json({ error: 'sign in first' }, 401);
    const platform = platformClient(env, { login, id: myId }, { fetchImpl: opts.platformFetch });
    if (method === 'GET') {
      const list = await platform.list();
      return json({ available: list !== null, projects: (list ?? []).filter((p) => p.repo) });
    }
    const repo = parseRepo((await request.json().catch(() => ({})))?.repo);
    if (!repo) return json({ error: 'Enter a GitHub repository, like owner/repo.' }, 400);
    const saved = await platform.add(`${repo.owner}/${repo.repo}`);
    return saved.error ? json({ error: saved.error }, 502) : json(saved, saved.added ? 201 : 200);
  }

  // Link a project to the Flisk project it is, or unlink it: {"id": "<Flisk project id>"} or {"id": null}. It is a pointer and never a
  // right: who may touch the project is still decided here (flisk-sh/connectors ADR 0141).
  m = /^\/api\/projects\/([^/]+)\/flisk-project$/.exec(path);
  if (m && method === 'PUT') {
    const login = await readSession(env, request);
    if (!login) return json({ error: 'sign in first' }, 401);
    if (!ID.test(m[1])) return json({ error: 'not found' }, 404);
    const id = (await request.json().catch(() => ({})))?.id ?? null;
    if (id !== null && !isProjectId(id)) return json({ error: 'not a Flisk project' }, 400);
    if (id !== null && !(await platformClient(env, { login, id: myId }, { fetchImpl: opts.platformFetch }).list())?.some((p) => p.id === id)) {
      return json({ error: 'Flisk Platform does not show that project now. Try again later.' }, 409);
    }
    const res = await env.DB.prepare('UPDATE projects SET project_id = ? WHERE id = ? AND user_login = ? AND ' + OWNS).bind(id, m[1], login, myId, myId).run();
    return res?.meta?.changes ? json({ id }) : json({ error: 'not found' }, 404);
  }

  // Which provider one project runs on; null is Automatic.
  m = /^\/api\/projects\/([^/]+)\/provider$/.exec(path);
  if (m && method === 'PUT') {
    const login = await readSession(env, request);
    if (!login) return json({ error: 'sign in first' }, 401);
    if (!ID.test(m[1])) return json({ error: 'not found' }, 404);
    const provider = (await request.json().catch(() => ({})))?.provider || null;
    if (provider && whyNot(String(provider))) return json({ error: `ship cannot use it: it ${whyNot(String(provider))}` }, 400);
    const res = await env.DB.prepare('UPDATE projects SET provider = ? WHERE id = ? AND user_login = ? AND ' + OWNS).bind(provider, m[1], login, myId, myId).run();
    return res?.meta?.changes ? json({ provider }) : json({ error: 'not found' }, 404);
  }

  // The folder the app is in; null or '' lets Ship find it (ADR 0048). It counts from the next deploy.
  m = /^\/api\/projects\/([^/]+)\/folder$/.exec(path);
  if (m && method === 'PUT') {
    const login = await readSession(env, request);
    if (!login) return json({ error: 'sign in first' }, 401);
    if (!ID.test(m[1])) return json({ error: 'not found' }, 404);
    const folder = folderOf((await request.json().catch(() => ({})))?.folder);
    if (folder === null) return json({ error: BAD_FOLDER }, 400);
    const res = await env.DB.prepare("UPDATE projects SET folder = ? WHERE id = ? AND user_login = ? AND COALESCE(target, 'fleet') = 'fleet' AND " + OWNS).bind(folder || null, m[1], login, myId, myId).run();
    return res?.meta?.changes ? json({ folder: folder || null }) : json({ error: 'not found' }, 404);
  }

  // "Show in Flisk Search" for one app (ADR 0057): {on: true | false}.
  m = /^\/api\/projects\/([^/]+)\/search$/.exec(path);
  if (m && method === 'PUT') {
    const login = await readSession(env, request);
    if (!login) return json({ error: 'sign in first' }, 401);
    if (!ID.test(m[1])) return json({ error: 'not found' }, 404);
    const on = (await request.json().catch(() => null))?.on;
    if (typeof on !== 'boolean') return json({ error: 'on must be true or false' }, 400);
    const res = await env.DB.prepare('UPDATE projects SET search = ? WHERE id = ? AND user_login = ? AND ' + OWNS).bind(on ? 'on' : 'off', m[1], login, myId, myId).run();
    if (!res?.meta?.changes) return json({ error: 'not found' }, 404);
    await (on ? appLive : appGone)(env, m[1], opts);
    return json({ on });
  }

  // The apps from before that setting, all at once: {on: true} adds them, {on: false} keeps them out and ends the question.
  if (path === '/api/search' && method === 'PUT') {
    const login = await readSession(env, request);
    if (!login) return json({ error: 'sign in first' }, 401);
    const on = (await request.json().catch(() => null))?.on;
    if (typeof on !== 'boolean') return json({ error: 'on must be true or false' }, 400);
    return json({ changed: await putAll(env, { login, id: myId }, on, opts) });
  }

  if (method === 'GET' && path === '/api/projects') {
    const login = await person();
    if (!login) return json({ error: 'sign in first' }, 401);
    const list = await projectList(env, login, { id: myId, fetchImpl: opts.fetchImpl });
    // ?deploy=owner/name also asks whether a deploy of it could work now, so nobody is asked to approve one that cannot (ADR 0041).
    const asked = parseRepo(url.searchParams.get('deploy'));
    if (!asked) return json(list);
    const had = await env.DB.prepare("SELECT provider, folder, user_id FROM projects WHERE user_login = ? AND lower(owner) = lower(?) AND lower(repo) = lower(?) AND COALESCE(target, 'fleet') = 'fleet' AND " + OWNS + ' ORDER BY created_at DESC, rowid DESC LIMIT 1')
      .bind(login, asked.owner, asked.repo, myId, myId).first();
    const other = folderOf(url.searchParams.get('folder'));
    if (other === null) return json({ ...list, deploy: { error: BAD_FOLDER, needs: 'folder' } });
    const problem = await deployProblem(env, { ...asked, provider: had?.provider, folder: other || had?.folder, user_id: had?.user_id ?? myId }, login, opts);
    return json({ ...list, deploy: problem?.needs ? { error: problem.install ? `${problem.error} ${problem.install}` : problem.error, needs: problem.needs } : null });
  }

  // Stop what a project runs on and keep the project. Refused while a deploy is still running.
  m = /^\/api\/projects\/([^/]+)\/stop$/.exec(path);
  if (method === 'POST' && m) {
    const login = await person();
    if (!login) return json({ error: 'sign in first' }, 401);
    if (!ID.test(m[1])) return json({ error: 'not found' }, 404);
    const project = await env.DB.prepare('SELECT id, target, user_id, search FROM projects WHERE id = ? AND user_login = ? AND ' + OWNS).bind(m[1], login, myId, myId).first();
    if (!project) return json({ error: 'not found' }, 404);
    const busy = await env.DB.prepare("SELECT 1 AS busy FROM deployments WHERE project_id = ? AND status IN ('queued', 'running') LIMIT 1").bind(project.id).first();
    if (busy) return json({ error: 'a deploy is still running; stop it after it finishes' }, 409);
    const left = await targetOf(project).stop(env, project, login, opts);
    if (left) return json({ error: left.error }, left.status);
    // A site that Ship stores stays online after a stop.
    const isUp = await env.DB.prepare("SELECT 1 AS up FROM deployments WHERE project_id = ? AND status = 'live' LIMIT 1").bind(project.id).first();
    if (!isUp && project.search === 'on') await appGone(env, project.id, opts);
    return json({ stopped: true });
  }

  if (method === 'POST' && path === '/api/projects') {
    const body = await request.json().catch(() => ({}));
    if (typeof body?.repo !== 'string' || !body.repo.trim()) {
      return json({ error: 'Enter a GitHub repository, like owner/repo.' }, 400);
    }
    const parsed = parseRepo(body.repo);
    if (!parsed) {
      return json({ error: 'Repository must look like owner/repo or https://github.com/owner/repo.' }, 400);
    }
    const login = await person();
    if (!login) return json({ error: 'Sign in first.' }, 401);
    const target = body?.target ?? 'fleet';
    if (!TARGET_NAMES.includes(target)) return json({ error: `target must be one of: ${TARGET_NAMES.join(', ')}` }, 400);
    const cannot = await TARGETS[target].canUse(env, login, myId);
    if (cannot) return json({ error: cannot }, 400);
    // The same repo on the same target is one project: a second one would keep a second pod running.
    const had = await env.DB.prepare('SELECT id, owner, repo, target, search FROM projects WHERE user_login = ? AND lower(owner) = lower(?) AND lower(repo) = lower(?) AND target = ? AND ' + OWNS + ' ORDER BY created_at DESC, rowid DESC LIMIT 1')
      .bind(login, parsed.owner, parsed.repo, target, myId, myId).first();
    // A project picked from the person's Flisk projects points to it, if the list the page asked for when it opened has that project.
    // A save never asks the platform and never waits for it: no list, no pointer.
    const picked = isProjectId(body?.flisk_project_id) && platformClient(env, { login, id: myId }, { fetchImpl: opts.platformFetch }).known()?.some((p) => p.id === body.flisk_project_id) ? body.flisk_project_id : null;
    if (had) {
      // The form's switch, moved by the person for an app that is there already.
      if (typeof body?.search === 'boolean') {
        await env.DB.prepare('UPDATE projects SET search = ? WHERE id = ?').bind(startSetting(body.search), had.id).run();
        if (had.search === 'on' && !body.search) await appGone(env, had.id, opts);
      }
      if (picked) await env.DB.prepare('UPDATE projects SET project_id = ? WHERE id = ? AND project_id IS NULL').bind(picked, had.id).run();
      return json({ id: had.id, owner: had.owner, repo: had.repo, target: had.target }, 200);
    }
    const id = newId();
    const slug = await freeSlug(env.DB, parsed.owner, parsed.repo, login, () => newId().slice(0, 6));
    await env.DB.prepare('INSERT INTO projects (id, owner, repo, user_login, user_id, slug, created_at, target, project_id, search) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, parsed.owner, parsed.repo, login, myId, slug, new Date().toISOString(), target, picked, startSetting(body?.search)).run();
    return json({ id, ...parsed, target }, 201);
  }

  // The signed-in person's own API keys for deploy targets. GET says which are saved; the key itself is never sent back.
  if (method === 'GET' && path === '/api/keys') {
    const login = await readSession(env, request);
    if (!login) return json({ error: 'sign in first' }, 401);
    return json(Object.fromEntries(await Promise.all(PROVIDERS.map(async (p) => [p, await hasUserKey(env.DB, login, p, myId)]))));
  }
  m = /^\/api\/keys\/([a-z]+)$/.exec(path);
  if (m && (method === 'PUT' || method === 'DELETE')) {
    const login = await readSession(env, request);
    if (!login) return json({ error: 'sign in first' }, 401);
    if (!PROVIDERS.includes(m[1])) return json({ error: 'not found' }, 404);
    if (method === 'DELETE') {
      // Kept while a project still has an app there: ship needs the key to delete that app.
      const inUse = await env.DB.prepare('SELECT 1 AS used FROM projects WHERE user_login = ? AND ' + OWNS + ' AND sevalla_app_id IS NOT NULL LIMIT 1').bind(login, myId, myId).first();
      if (inUse) return json({ error: 'delete your Sevalla projects first; ship needs the key to delete their apps' }, 409);
      await env.DB.prepare('DELETE FROM user_keys WHERE user_login = ? AND provider = ? AND ' + OWNS).bind(login, m[1], myId, myId).run();
      return new Response(null, { status: 204 });
    }
    if (!env.SECRETS_KEY) return json({ error: 'secrets are not set up on this copy of Ship yet' }, 503);
    if (await keyHeldByAnother(env.DB, login, m[1], myId)) {
      return json({ error: 'Ship keeps a key saved by an earlier holder of your GitHub name and will not replace it. Ask Flisk to remove it.' }, 409);
    }
    const body = await request.json().catch(() => null);
    const bad = checkUserKey(body?.key);
    if (bad) return json({ error: bad }, 400);
    // A new key must reach every Sevalla app ship already made with the old one, or ship could no longer delete them
    // (they bill). A new key for the same account (rotation) passes; a key for another account is refused.
    const { results: apps = [] } = await env.DB.prepare('SELECT sevalla_app_id AS app FROM projects WHERE user_login = ? AND ' + OWNS + ' AND sevalla_app_id IS NOT NULL').bind(login, myId, myId).all();
    const sv = sevallaClient(body.key, opts.fetchImpl);
    for (const { app } of apps) {
      const err = await sv('GET', appPath(app)).then(() => null, (e) => e);
      if (!err) continue;
      if ([401, 403, 404].includes(err.status)) return json({ error: 'this key cannot reach your existing Sevalla apps; use a key for the same Sevalla account, or delete those projects first' }, 409);
      return json({ error: 'could not check the key with Sevalla; it was not saved, try again' }, 502);
    }
    if (!(await saveUserKey(env, login, m[1], body.key, { id: myId, verifiedApps: apps.map((a) => a.app) }))) {
      return json({ error: 'a Sevalla deploy is running or a new app was just made; try again when it finishes' }, 409);
    }
    return json({ [m[1]]: true });
  }

  m = /^\/api\/projects\/([^/]+)\/deploy$/.exec(path);
  if (method === 'POST' && m) {
    const login = await person();
    if (!login) return json({ error: 'sign in first' }, 401);
    if (!ID.test(m[1])) return json({ error: 'not found' }, 404);
    // Only the person who created the project may deploy it.
    const project = await env.DB.prepare('SELECT id, owner, repo, slug, target, sevalla_app_id, provider, folder, user_id, search FROM projects WHERE id = ? AND user_login = ? AND ' + OWNS).bind(m[1], login, myId, myId).first();
    if (!project) return json({ error: 'not found' }, 404);
    project.user_id ??= myId;
    // {folder} names the app's folder for this deploy and the next ones (ADR 0049). Without it the saved one counts.
    const other = folderOf((await request.json().catch(() => null))?.folder);
    if (other === null) return json({ error: BAD_FOLDER, needs: 'folder' }, 400);
    if (other && (project.target ?? 'fleet') !== 'fleet') return json({ error: 'a folder works only for apps that Ship runs itself', needs: 'folder' }, 400);
    const isNewFolder = !!other && other !== project.folder;
    if (other) project.folder = other;
    const deploymentId = newId();
    const now = new Date().toISOString();
    const target = targetOf(project);
    const cannot = await target.canUse(env, login, myId);
    if (cannot) return json({ error: cannot }, 400);
    const blocked = await deployProblem(env, project, login, opts);
    if (blocked) return json({ error: blocked.error, needs: blocked.needs, install: blocked.install }, blocked.status);
    // Before the deploy is queued: nothing that may take long stands between that and its job.
    if (project.search === 'new') await firstSetting(env, project, login, opts.githubFetch);
    if (!(await target.admit(env.DB, project, deploymentId, now))) return json({ error: 'a deploy is still running' }, 409);
    if (isNewFolder) await env.DB.prepare('UPDATE projects SET folder = ? WHERE id = ?').bind(other, project.id).run();
    if (!(await startJob(env, { project, deploymentId, login }, opts))) return json({ error: NOT_STARTED }, 503);
    await startWatch(env);
    return json({ id: deploymentId }, 202);
  }

  // Delete a project and everything it stored. Owner only. Refused while a deploy is still running (its pod would be
  // orphaned); if a pod cannot be confirmed stopped, the project is kept so it can be retried.
  m = /^\/api\/projects\/([^/]+)$/.exec(path);
  if (method === 'DELETE' && m) {
    const login = await readSession(env, request);
    if (!login) return json({ error: 'sign in first' }, 401);
    if (!ID.test(m[1])) return json({ error: 'not found' }, 404);
    const project = await env.DB.prepare('SELECT id, target, sevalla_app_id, user_id, search FROM projects WHERE id = ? AND user_login = ? AND ' + OWNS).bind(m[1], login, myId, myId).first();
    if (!project) return json({ error: 'not found' }, 404);
    const busy = await env.DB.prepare("SELECT 1 AS busy FROM deployments WHERE project_id = ? AND status IN ('queued', 'running') LIMIT 1").bind(project.id).first();
    if (busy) return json({ error: 'a deploy is still running; delete it after it finishes' }, 409);
    // What the project runs on goes first (pods, or the app on the owner's Sevalla account); if that fails, it is kept.
    const left = await targetOf(project).remove(env, project, login, opts);
    if (left) return json({ error: left.error }, left.status);
    await beforeDelete(env, project, opts);
    await deleteProjectRows(env.DB, project.id);
    if (project.search === 'on') await appGone(env, project.id, opts);
    return new Response(null, { status: 204 });
  }

  // App secrets: set with PUT {NAME: value | null}; GET lists names only. Values are never sent back.
  m = /^\/api\/projects\/([^/]+)\/secrets$/.exec(path);
  if (m && (method === 'GET' || method === 'PUT')) {
    const login = await readSession(env, request);
    if (!login) return json({ error: 'sign in first' }, 401);
    if (!ID.test(m[1])) return json({ error: 'not found' }, 404);
    const project = await env.DB.prepare('SELECT id FROM projects WHERE id = ? AND user_login = ? AND ' + OWNS).bind(m[1], login, myId, myId).first();
    if (!project) return json({ error: 'not found' }, 404);
    if (method === 'PUT') {
      if (!env.SECRETS_KEY) return json({ error: 'secrets are not set up on this copy of Ship yet' }, 503);
      const body = await request.json().catch(() => null);
      const bad = checkSecrets(body);
      if (bad) return json({ error: bad }, 400);
      await saveSecrets(env, project.id, body);
    }
    return json({ secrets: await secretNames(env.DB, project.id) });
  }

  // The project's short name (ADR 0022). GET tells it, the request and free suggestions; PUT {"name": "githolo"} asks for one,
  // {"name": null} removes the working one; DELETE takes back a request that waits.
  m = /^\/api\/projects\/([^/]+)\/short$/.exec(path);
  if (m && ['GET', 'PUT', 'DELETE'].includes(method)) {
    const login = await readSession(env, request);
    if (!login) return json({ error: 'sign in first' }, 401);
    if (!ID.test(m[1])) return json({ error: 'not found' }, 404);
    const project = await env.DB.prepare('SELECT id, owner, repo FROM projects WHERE id = ? AND user_login = ? AND ' + OWNS).bind(m[1], login, myId, myId).first();
    if (!project) return json({ error: 'not found' }, 404);
    if (method === 'DELETE') await cancelRequest(env.DB, project.id);
    if (method === 'PUT') {
      const body = await request.json().catch(() => null);
      if (body?.name === undefined) return json({ error: 'name must be a text, or null to remove it' }, 400);
      if (body.name === null) await removeName(env.DB, project.id);
      else {
        const asked = await askName(env, project, login, typeof body.name === 'string' ? body.name.trim().toLowerCase() : body.name, { ...opts, id: myId });
        if (asked.error) return json({ error: asked.error, suggestions: asked.suggestions }, asked.status);
      }
      // Search knows an app by its short name when it has one.
      await appLive(env, project.id, opts);
    }
    return json(await shortInfo(env.DB, project, login));
  }

  // The approver's page. Everyone else gets the same answer as for a path that does not exist.
  m = /^\/api\/requests(?:\/([0-9a-f]{16}))?$/.exec(path);
  if (m && (m[1] ? method === 'POST' : method === 'GET')) {
    const login = await readSession(env, request);
    if (!isApprover(env, login)) return json({ error: 'not found' }, 404);
    if (!m[1]) return json(await approverList(env, opts));
    const done = await decide(env, m[1], (await request.json().catch(() => null)) || {}, login, opts);
    if (done.error) return json({ error: done.error }, done.status);
    const named = await env.DB.prepare('SELECT project_id FROM short_names WHERE id = ?').bind(m[1]).first();
    if (named) await appLive(env, named.project_id, opts);
    return json(done);
  }

  // The last deploys of one project, newest first (docs/adr/0043).
  m = /^\/api\/projects\/([^/]+)\/deployments$/.exec(path);
  if (method === 'GET' && m) {
    const login = await person();
    if (!login) return json({ error: 'sign in first' }, 401);
    if (!ID.test(m[1])) return json({ error: 'not found' }, 404);
    const project = await env.DB.prepare('SELECT id FROM projects WHERE id = ? AND user_login = ? AND ' + OWNS).bind(m[1], login, myId, myId).first();
    if (!project) return json({ error: 'not found' }, 404);
    return json({ deployments: await lastDeployments(env.DB, project.id) });
  }

  // What a visitor gets at the address of one project (docs/adr/0052).
  m = /^\/api\/projects\/([^/]+)\/look$/.exec(path);
  if (method === 'GET' && m) {
    const login = await person();
    if (!login) return json({ error: 'sign in first' }, 401);
    if (!ID.test(m[1])) return json({ error: 'not found' }, 404);
    const at = lookPath(url.searchParams.get('path'));
    if (!at) return json({ error: 'path must start with / and hold no spaces and no question mark, such as /about. At most 200 characters.' }, 400);
    const project = await env.DB.prepare('SELECT id, slug, target FROM projects WHERE id = ? AND user_login = ? AND ' + OWNS).bind(m[1], login, myId, myId).first();
    if (!project) return json({ error: 'not found' }, 404);
    return json(await lookAt(env, project, at, { fetchImpl: opts.fetchImpl }));
  }

  m = /^\/api\/deployments\/([^/]+)$/.exec(path);
  if (method === 'GET' && m) {
    const login = await person();
    if (!login) return json({ error: 'sign in first' }, 401);
    if (!ID.test(m[1])) return json({ error: 'not found' }, 404);
    const d = await env.DB.prepare(`SELECT d.id, d.project_id, d.pod_id, d.status, d.url, d.log, d.static, d.pod_databases, d.created_at, p.slug, ${SHORT_OF_P} AS short, p.target FROM deployments d
      JOIN projects p ON p.id = d.project_id WHERE d.id = ? AND p.user_login = ? AND ${owns('p.')}`).bind(m[1], login, myId, myId).first();
    if (!d) return json({ error: 'not found' }, 404);
    return json({ id: d.id, projectId: d.project_id, target: d.target, status: d.status, url: d.url, domain: d.status === 'live' ? domainOf(d.slug) : null, shortDomain: d.status === 'live' ? shortDomainOf(d.short) : null, log: tail(d.log), step: deployStep(d.log), reason: d.status === 'failed' ? deployError(d.log) : null, static: !!d.static, podDatabases: databaseNames(d.pod_databases), appFolders: d.status === 'failed' ? foundFolders(d.log) : [], startedAt: d.created_at });
  }

  if (method === 'GET' && path === '/favicon.ico') {
    return new Response(ICON_SVG, { headers: { 'content-type': 'image/svg+xml' } });
  }
  if (!path.startsWith('/api/')) return page((await pageHtml(env, origin)) || '<p>Page not found. <a href="/">Back to Ship</a></p>', 404);

  return json({ error: 'not found' }, 404);
}

// Problems of Ship itself go to traces.flisk.si (flisk-sh/connectors ADR 0149). This Worker also answers for the apps people deployed, on
// their own hosts: an error there is theirs, and so are its paths, so nothing about them is sent.
const own = traced((request, env) => handle(request, env), { routes: ['/api/me', '/api/providers', '/api/flisk-projects', '/api/projects', '/api/keys', '/api/previews', '/auth/start', '/auth/done', '/auth/signout', '/auth/logout'], browser: true });
export default {
  fetch: (request, env, ctx) => (new URL(request.url).hostname === 'ship.flisk.si' ? own(request, env, ctx) : handle(request, env)),
};
