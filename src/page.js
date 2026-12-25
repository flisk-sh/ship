// Signed out, <body class="out"> shows the start page (what Ship is, how it works, the limits) around the same form;
// the server drops the class for a signed-in person, so neither sees the other's page flash by.
// The Ship page: a dark project canvas in the style of Railway's demo. One service card per deployed repo,
// a status pill on each, and a side panel with the deploy's steps, its log and the public link.
export const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ship: paste a GitHub repo, get a live link</title>
<meta name="description" content="Ship builds a public GitHub repo and puts it online with its own link. It runs on your own free provider account.">
<link rel="canonical" href="https://ship.flisk.si/">
<link rel="icon" href="/favicon.ico" type="image/svg+xml">
<meta name="theme-color" content="#0b0c10">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Flisk Ship">
<meta property="og:title" content="Paste a GitHub repo, get a live link">
<meta property="og:description" content="Ship builds a public GitHub repo and puts it online with its own link. It runs on your own free provider account.">
<meta property="og:url" content="https://ship.flisk.si/">
<meta property="og:image" content="https://ship.flisk.si/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Flisk Ship. Paste a GitHub repo, get a live link.">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="https://flisk.si/assets/fonts/flisk-sans.css?v=1">
<style>
:root{--bg:#0b0c10;--panel:#121419;--card:#171a21;--line:#262a33;--fg:#e9ebf0;--muted:#8a919e;--ok:#3ecf8e;--warn:#f5b84b;--bad:#ff6b6b;--accent:#8b7cf6;--btn:#6d5ce8}
*{box-sizing:border-box}
html,body{height:100%;margin:0}
body{background:var(--bg);color:var(--fg);font:400 14px/1.5 'Flisk Sans',system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:normal;display:flex;flex-direction:column}
header{display:flex;align-items:center;gap:14px;padding:10px 18px;border-bottom:1px solid var(--line);background:var(--panel)}
.logo{font-weight:700;letter-spacing:.02em}
.crumb{color:var(--muted)}
.crumb b{color:var(--fg);font-weight:500}
.spacer{flex:1}
.link{color:var(--muted);text-decoration:none}
.main{display:flex;flex:1;min-height:0}
aside{width:220px;border-right:1px solid var(--line);background:var(--panel);padding:14px;display:flex;flex-direction:column;gap:6px}
aside h4{margin:4px 0 6px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);font-weight:600}
.proj{padding:7px 9px;border-radius:6px;color:var(--fg);cursor:pointer}
.proj:hover,.proj.on{background:var(--card)}
.canvas{flex:1;position:relative;overflow:auto;padding:28px;min-width:0}
.bar{display:flex;gap:10px;align-items:center;margin-bottom:22px;flex-wrap:wrap}
input,select{background:var(--card);border:1px solid var(--line);color:var(--fg);border-radius:8px;padding:9px 12px;min-width:260px;font:inherit}
button{background:var(--btn);color:#fff;border:0;border-radius:8px;padding:9px 16px;font:inherit;font-weight:600;cursor:pointer}
button:disabled{opacity:.5;cursor:default}
/* Touch targets are at least 40px tall (the Deploy button, project rows, panel tabs and the link on a card were 15-39px). */
button,.proj,.tab,input{min-height:40px}
select{min-height:40px;min-width:0}
.dom a{display:inline-block;min-height:40px;line-height:40px}
.status-line{color:var(--muted);min-height:20px;margin-bottom:14px}
.grid{display:flex;flex-wrap:wrap;gap:18px;align-items:flex-start}
.node{width:300px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px;cursor:pointer;min-width:0}
.node:hover,.node.on{border-color:var(--accent)}
.node:focus-visible,.proj:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.node h3{margin:0 0 4px;font-size:15px;font-weight:450;letter-spacing:-.016em;display:flex;align-items:center;gap:8px;word-break:break-all}
.dom{color:var(--muted);font-size:12.5px;word-break:break-all;min-height:18px}
.pill{display:inline-flex;align-items:center;gap:6px;font-size:12px;padding:2px 9px;border-radius:999px;background:#ffffff10}
.dot{width:8px;height:8px;border-radius:50%;background:var(--muted)}
.pill.live .dot{background:var(--ok)}.pill.running .dot,.pill.queued .dot{background:var(--warn);animation:pulse 1.2s infinite}
.pill.failed .dot{background:var(--bad)}
.pill.live{color:var(--ok)}.pill.stopped,.pill.replaced{color:var(--muted)}.pill.running,.pill.queued{color:var(--warn)}.pill.failed{color:var(--bad)}
@keyframes pulse{50%{opacity:.25}}
.side{width:380px;padding:0;border-left:1px solid var(--line);border-right:0;background:var(--panel);display:none;flex-direction:column;min-height:0}
.side.open{display:flex}
.tabs{display:flex;gap:4px;padding:10px;border-bottom:1px solid var(--line)}
.tab{background:none;color:var(--muted);padding:6px 10px;border-radius:6px;font-weight:500}
.tab.on{background:var(--card);color:var(--fg)}
.tabbody{padding:14px;overflow:auto;flex:1;min-height:0}
pre{white-space:pre-wrap;word-break:break-word;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:12px;font:12.5px/1.55 ui-monospace,Menlo,monospace;color:#c9ced8;margin:0}
.muted{color:var(--muted)}
a{color:var(--accent)}
.secf{display:flex;flex-direction:column;gap:8px;margin:12px 0}
.secf input{min-width:0;width:100%}
.secrow{display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--line)}
.secrow code{flex:1;word-break:break-all}
.facts{color:var(--muted);font-size:12.5px;margin-top:8px}
.acts{display:flex;gap:8px;margin-top:12px}.acts button{padding:6px 12px;font-size:13px}
dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 14px;margin:0 0 14px}dt{color:var(--muted)}dd{margin:0;word-break:break-all}
.total{color:var(--muted);font-size:12.5px}
#providers,#requests{margin-bottom:22px}.reqf{align-items:center}.prov{border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin-bottom:10px;max-width:720px;background:var(--card)}
.prov b{margin-right:8px}.prov form{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.prov input{min-width:220px;flex:1}
.prov.first{border-color:var(--accent)}.prov ol{margin:8px 0;padding-left:20px}#providers summary{cursor:pointer;min-height:40px;line-height:40px}
.ghost{background:none;border:1px solid var(--line);color:var(--fg)}
.empty{border:1px dashed var(--line);border-radius:12px;padding:40px;text-align:center;color:var(--muted);width:100%}
/* One deploy: its steps while it runs, then the link or what went wrong. */
.run h2{font-size:20px;font-weight:450;letter-spacing:-.016em;margin:4px 0 4px;overflow-wrap:anywhere}.run>p{margin:0 0 14px;overflow-wrap:anywhere}
.steps{list-style:none;margin:16px 0;padding:0}
.steps li{display:flex;align-items:center;gap:12px;min-height:40px;color:var(--muted)}
.steps i{flex:none;width:22px;height:22px;border-radius:50%;border:2px solid var(--line);display:grid;place-items:center;font:700 12px/1 'Flisk Sans',system-ui,sans-serif}
.steps .ok,.steps .now,.steps .bad{color:var(--fg)}
.steps .ok i{background:var(--ok);border-color:var(--ok);color:#06281a}.steps .bad i{background:var(--bad);border-color:var(--bad);color:#2b0606}
.steps .now i{border-color:var(--warn);border-right-color:transparent;animation:turn 1s linear infinite}
@keyframes turn{to{transform:rotate(1turn)}}
.won{width:44px;height:44px;border-radius:50%;background:var(--ok);color:#06281a;display:grid;place-items:center;font-size:24px;font-weight:700;margin:6px 0 12px;animation:pop .35s ease-out}
@keyframes pop{from{transform:scale(.4);opacity:0}}
.visit{display:flex;align-items:center;justify-content:center;min-height:48px;border-radius:8px;background:var(--btn);color:#fff;font-weight:600;font-size:16px;text-decoration:none;margin-bottom:8px}
.wide{width:100%;margin-bottom:8px}
.run details{margin-top:14px}.run summary{cursor:pointer;min-height:40px;line-height:40px;color:var(--muted)}
.keep{border:1px solid var(--warn);border-radius:8px;padding:10px 12px;margin:0 0 12px}.keep p{margin:0 0 4px}.run .keep details{margin-top:0}.keep ol{margin:4px 0;padding-left:20px}.keep .secf{margin:8px 0}
.run .why{border:1px solid var(--bad);border-radius:8px;padding:10px 12px;margin:0 0 12px;overflow-wrap:anywhere}
@media (prefers-reduced-motion:reduce){.steps i,.won,.dot{animation:none!important}}
/* The start page, for people who are not signed in. */
.start{display:none}
.out .start{display:block}
.out aside,.out .crumb,.out #provbtn,.out #grid,.out #target,.out #svnote,.out #svkey{display:none}
.out .canvas{padding:0 24px 56px}
.out .canvas>*{max-width:1040px;margin-left:auto;margin-right:auto}
.out .hero{padding-top:min(11vh,96px)}
.hero h1{font-size:clamp(34px,6vw,60px);line-height:1.05;letter-spacing:-.016em;margin:0 0 16px;font-weight:450;text-wrap:balance}
.hero p{font-size:17px;color:#b4bac6;max-width:56ch;margin:0 0 26px;text-wrap:pretty}
.out .bar{margin-bottom:8px}
.out .bar input{flex:1 1 280px;max-width:440px;min-height:48px;font-size:16px}
.out .bar button{min-height:48px;padding:9px 22px;font-size:16px}
.out .status-line{margin-bottom:36px}
.shot{border:1px solid var(--line);border-radius:12px;background:var(--panel);overflow:hidden}
.shot figcaption{padding:8px 16px;border-bottom:1px solid var(--line);color:var(--muted);font-size:12.5px}
.shot div{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr)}
.shot section{padding:20px}.shot section+section{border-left:1px solid var(--line)}
.shot b{display:block;font-size:16px}.shot .url{color:var(--accent);display:block;margin:4px 0 12px;word-break:break-all}
.shot pre{border:0;background:none;padding:0}
.cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:28px;margin:52px 0;padding:0;list-style:none;counter-reset:s}
.cols li{counter-increment:s}
.cols li::before{content:counter(s);display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--btn);color:#fff;font-weight:600;margin-bottom:10px}
.start h2{font-size:22px;font-weight:450;letter-spacing:-.016em;margin:0 0 14px}
.cols h3{font-size:16px;font-weight:450;letter-spacing:-.016em;margin:0 0 4px}.cols p,.know dd{color:#b4bac6;margin:0;word-break:normal}
.know dl{grid-template-columns:minmax(120px,200px) 1fr;gap:0;margin:0}
.know dt,.know dd{padding:12px 0;border-top:1px solid var(--line)}.know dt{color:var(--fg);font-weight:600;padding-right:16px}
@media (max-width:760px){.out .canvas{padding:0 16px 40px}.out .hero{padding-top:36px}.out .bar input,.out .bar button{flex:1 1 100%;max-width:none}.shot div,.cols{grid-template-columns:minmax(0,1fr)}.shot section+section{border-left:0;border-top:1px solid var(--line)}.know dl{grid-template-columns:minmax(0,1fr)}.know dt{padding-bottom:0}.know dd{border-top:0;padding-top:2px}}
.acct{position:relative;font-size:13px}.acct summary{cursor:pointer;padding:4px 6px}
.acct div{position:absolute;right:0;top:100%;z-index:5;display:grid;gap:4px;min-width:150px;padding:6px;background:var(--panel);border:1px solid var(--line);border-radius:8px}
.acct div>*{padding:6px 10px;font-size:13px;font-weight:400;text-align:left;color:inherit;text-decoration:none;border:0;background:none}
.notice{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:12px 18px;border-bottom:1px solid var(--line);background:var(--panel)}
.notice[hidden],.acct[hidden],.switched .main,.switched header button,.switched .acct,.switched .total{display:none!important}
@media (max-width:760px){.acct{position:static}.acct div{left:12px;right:12px;top:auto}}
@media (max-width:760px){aside{display:none}.side{width:100%}.canvas{padding:16px}.main:has(.side.open) .canvas{display:none}header{flex-wrap:wrap}header button{white-space:nowrap}header .total,header>a.muted{display:none}}
</style><script src="https://flisk.si/assets/bar.js" defer></script></head>
<body class="out">
<header>
  <a class="logo" href="/" style="color:inherit;text-decoration:none">Ship</a>
  <span class="crumb"><a href="#projects" style="color:inherit;text-decoration:none">Projects</a> / <b id="crumb">New project</b></span>
  <span class="spacer"></span>
  <span class="total" id="total"></span>
  <button class="ghost" id="reqbtn" type="button" style="padding:4px 12px;font-size:13px" hidden>Requests</button>
  <button class="ghost" id="provbtn" type="button" style="padding:4px 12px;font-size:13px">Providers</button>
  <details class="acct" id="acct" hidden><summary id="who"></summary><div><a href="/auth/start?switch=1">Switch account</a><button class="ghost" id="outbtn" type="button">Sign out</button></div></details>
  <a class="muted" href="https://flisk.si" style="font-size:12px;text-decoration:none">flisk.si</a>
</header>
<div class="notice" id="notice" role="status" hidden><span id="noticetext"></span> <button id="noticego" type="button"></button></div>
<div class="main">
  <aside>
    <h4>Projects</h4>
    <div id="projects"></div>
  </aside>
  <main class="canvas">
    <div class="start hero">
      <h1>Paste a GitHub repo. Get a live link.</h1>
      <p>Ship builds your app and puts it online. It runs on your own free account at a provider, so there is no server to rent.</p>
    </div>
    <form class="bar" id="f">
      <input id="repo" aria-label="GitHub repository, owner/repo" placeholder="owner/repo, for example octo/hello" autocomplete="off" required>
      <select id="target" aria-label="Where it runs"><option value="fleet">Free pod (your providers)</option><option value="sevalla">Sevalla (your account)</option></select>
      <input id="svkey" type="password" aria-label="Sevalla API key" placeholder="Sevalla API key (svl_...)" autocomplete="off" hidden>
      <button id="go">Deploy</button>
    </form>
    <div class="bar" id="fliskrow" hidden>
      <select id="flisk" aria-label="Pick one of your Flisk projects"><option value="">Pick one of your Flisk projects</option></select>
      <button type="button" class="ghost" id="fliskSave" hidden>Save to my projects</button>
    </div>
    <div class="muted" id="svnote" style="margin:-12px 0 14px;font-size:12.5px" hidden>Sevalla builds the repo with its own builder (a Dockerfile, or autodetect), not <code>flisk up</code>. The app must listen on <code>$PORT</code>. It runs on your Sevalla account (Frankfurt, S1, about $10 a month); deleting the project deletes the app there. Your key is stored sealed and never shown again. Not tried on a real Sevalla account yet.</div>
    <div class="status-line" id="msg" role="status"></div>
    <div id="requests" hidden></div>
    <div id="providers" hidden></div>
    <div class="start">
      <figure class="shot" style="margin:0"><figcaption>Example: what you see after a deploy</figcaption><div>
        <section><b>octo/shop</b><span class="url">shop-octo.app.flisk.si</span><span class="pill live"><span class="dot"></span>Live</span></section>
        <section><pre>clone octo/shop
install with npm
run build
app answers
live</pre></section>
      </div></figure>
      <ol class="cols">
        <li><h3>Paste a repo</h3><p>Any public GitHub repo with a web app or a static site. Sign in with GitHub to deploy it.</p></li>
        <li><h3>Connect a free provider</h3><p>Your app runs there, on your account. Ship shows you which one to pick. You do this once.</p></li>
        <li><h3>Share the link</h3><p>Every app gets its own address. When you push to GitHub, a running app updates by itself.</p></li>
      </ol>
      <section class="know"><h2>Good to know</h2><dl>
        <dt>Public repos only</dt><dd>Ship cannot read a private repo.</dd>
        <dt>What it can run</dt><dd>Node apps with a start script, Python and Go web apps, sites that build to plain HTML, and plain HTML pages. With Freestyle or Vercel also apps with a Dockerfile. If your app needs Postgres or MongoDB, Ship starts one next to it.</dd>
        <dt>Apps go to sleep</dt><dd>An app with a server stops after 30 minutes. The next visit wakes it, which takes a few minutes. Static sites stay online.</dd>
        <dt>Data does not last</dt><dd>That database starts empty each time the app wakes or is deployed again. To keep the data, paste the address of your own free database once the app is live.</dd>
      </dl></section>
    </div>
    <div class="grid" id="grid">
      <div class="empty" id="empty">Paste a GitHub repo above. It becomes a service here, with a link once it is live.</div>
    </div>
  </main>
  <aside class="side" id="side">
    <div class="tabs">
      <button class="tab on" data-tab="logs">Deploy</button>
      <button class="tab" data-tab="details">Details</button>
      <button class="tab" data-tab="share">Share</button>
      <button class="tab" data-tab="secrets">Secrets</button>
      <span class="spacer"></span>
      <button class="tab" id="close" style="background:none">Close</button>
    </div>
    <div class="tabbody" id="body"></div>
  </aside>
</div>
<footer class="muted" style="font-size:12px;padding:8px 14px;text-align:center"><a href="https://flisk.si/privacy/">Privacy</a> · <a href="https://flisk.si/terms/">Terms</a></footer>
<script>
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// The account this page was opened with (flisk-sh/connectors ADR 0133). Every call names it, so a tab from before a switch
// cannot act for the new account: Ship answers 409, and the page steps aside.
const account = document.body.dataset.account || '';
function notice(text, label, go) {
  $('noticetext').textContent = text; $('noticego').textContent = label; $('noticego').onclick = go; $('notice').hidden = false;
}
async function api(url, init = {}) {
  const res = await fetch(url, account ? { ...init, headers: { ...init.headers, 'x-flisk-account': account } } : init);
  if (res.status === 409) {
    const { needs, error } = await res.clone().json().catch(() => ({}));
    if (needs === 'reload') { document.body.classList.add('switched'); notice(error, 'Reload', () => location.reload()); }
  }
  return res;
}
const KEY = 'ship.projects';
let projects = [];
// What a deploy said (its log, step and reason) is read from the server on each visit. A saved copy could be of an older one.
const unread = (p) => Object.assign({}, p, { log: '', step: undefined, reason: undefined });
// Saved for one account: another person's projects are never shown, not even for a moment.
try { const kept = JSON.parse(localStorage.getItem(KEY)); if (kept.account === account) projects = kept.projects.map(unread); } catch { projects = []; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ account, projects: projects.map(unread) })); } catch {} };
let stopAfter = 0;
const money = (n) => (n == null ? 'unknown' : n === 0 ? '$0.00' : n < 0.01 ? 'under $0.01' : '$' + n.toFixed(2));
const minutes = (a, b) => Math.max(0, Math.round((b - a) / 60000));
const PROVIDERS = { upstash: 'Upstash Box', e2b: 'E2B', daytona: 'Daytona', morph: 'Morph' };
const done = (st) => ['live', 'failed', 'stopped', 'replaced'].includes(st);
// What one project costs, in one line for its card.
function costLine(p) {
  if (p.static) return 'Static site on Ship: free, no pod';
  if (p.target === 'sevalla') return 'Sevalla: billed by Sevalla, about $10 a month';
  if (p.sleeping) return 'Asleep and costs nothing; opening its link starts it. So far at most ' + money(p.maxCost);
  const pod = p.pod;
  if (!pod) return p.status === 'queued' || p.status === 'running' ? 'Starting a pod...' : 'No pod running';
  if (pod.status !== 'running') return 'No pod running. Cost so far: at most ' + money(p.maxCost);
  const left = pod.stopsAt ? ', stops in ' + minutes(Date.now(), Date.parse(pod.stopsAt)) + ' min' : '';
  return (PROVIDERS[pod.provider] || pod.provider) + ' $' + pod.pricePerHour + '/h, so far at most ' + money(p.maxCost) + left;
}
function actions(p) {
  if (p.status === 'queued' || p.status === 'running') return '';
  const stop = p.runningPods || p.sleeping ? '<button data-act="stop">' + (p.sleeping ? 'Keep off' : 'Stop') + '</button>' : '';
  return '<div class="acts">' + stop + '<button class="ghost" data-act="deploy">' + (p.status === 'live' ? 'Redeploy' : 'Start') + '</button><button class="ghost" data-act="delete">Delete</button></div>';
}

// The server is the list of record: projects made in another browser show up, and deleted ones leave.
async function refresh() {
  const r = await api('/api/projects').then((x) => (x.ok ? x.json() : null), () => null);
  if (!r || !r.projects) return;
  stopAfter = r.stopAfterMinutes;
  const was = current && { ...current };
  const old = new Map(projects.map((p) => [p.id, p]));
  projects = r.projects.filter((p) => p.status).map((p) => {
    // The same object is kept, because a running deploy poll is updating it.
    const known = old.get(p.id) || { log: '' };
    // Deployed again somewhere else, by a push or in another tab.
    if (known.deployId !== p.deployId) Object.assign(known, unread({}));
    return Object.assign(known, p, { url: p.shortDomain || p.domain || p.url, long: p.domain || p.url, direct: p.url });
  });
  const looks = (p) => p && p.status + !!p.sleeping, before = looks(was);
  if (current) current = projects.find((p) => p.id === current.id) || null;
  save(); renderTotal(); renderProjects(); renderGrid();
  // Drawn again only when it changed, so a button there keeps its focus.
  if (tab === 'details' || (tab === 'logs' && looks(current) !== before)) renderSide();
  projects.filter((p) => !done(p.status)).forEach(poll);
  if (current && current.deployId && current.step === undefined) poll(current);
}
function renderTotal() {
  const up = projects.reduce((n, p) => n + (p.runningPods || 0), 0);
  const cost = projects.reduce((n, p) => n + (p.maxCost || 0), 0);
  $('total').textContent = up + (up === 1 ? ' pod' : ' pods') + ' running, at most ' + money(cost) + ' so far';
}

// A new deploy starts from nothing: the steps and the error of the last one go.
function newRun(p) { Object.assign(p, { status: 'queued', log: '', step: 0, reason: null, startedAt: new Date().toISOString(), sleeping: false, podDatabases: [] }); save(); }

async function act(p, what) {
  if (what === 'flisk-link') return linkFlisk(p);
  if (what === 'delete' && !confirm('Delete ' + p.repo + '? Its pod is stopped, its logs are removed, and these links stop: ' + ([...new Set([p.shortDomain, p.long, p.url])].filter(Boolean).join(', ') || 'none') + '.')) return;
  msg(what === 'stop' ? 'Stopping...' : what === 'delete' ? 'Deleting...' : 'Starting deploy...');
  if (what === 'deploy') {
    const d = await post('/api/projects/' + p.id + '/deploy');
    if (!d.ok) {
      renderGrid();
      if (d.data.needs === 'provider') { providerData = null; return askProvider(() => act(p, 'deploy'), d.data.error); }
      return refused(p.repo, d.data);
    }
    p.deployId = d.data.id; newRun(p); tab = 'logs'; return openProject(p.id);
  }
  const url = '/api/projects/' + p.id + (what === 'stop' ? '/stop' : '');
  const res = await api(url, { method: what === 'stop' ? 'POST' : 'DELETE' }).catch(() => null);
  if (!res || !res.ok) {
    const data = res ? await res.json().catch(() => ({})) : {};
    return msg(data.error || 'Could not ' + what + ' it. Try again.');
  }
  if (what === 'delete') { projects = projects.filter((x) => x.id !== p.id); if (current && current.id === p.id) { current = null; $('crumb').textContent = 'New project'; } save(); renderSide(); }
  msg(what === 'stop' ? 'Stopped. It costs nothing now.' : 'Deleted.');
  refresh();
}
function bindActs(root, p) {
  root.querySelectorAll('[data-act]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); b.disabled = true; act(p, b.dataset.act); });
}

// The person's Flisk projects (flisk.si's platform). Asked once when the page opens, and the page works the same without an answer.
// A project here is "the same" as one there only when the repository is equal, ignoring case, and only one matches. Nothing is
// linked without a press.
let flisk = { available: false, projects: [] };
let pickedFlisk = null;
const sameRepo = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
function fliskMatch(p) {
  const found = flisk.projects.filter((f) => sameRepo(f.repo, p.repo));
  return found.length === 1 ? found[0] : null;
}
function fliskLine(p) {
  if (!flisk.available) return '';
  const own = p.fliskProjectId && flisk.projects.find((f) => f.id === p.fliskProjectId);
  if (own) return '<div class="facts">Flisk project: ' + esc(own.name) + '</div>';
  const same = !p.fliskProjectId && fliskMatch(p);
  return same ? '<div class="facts">This is your Flisk project ' + esc(same.name) + '. <button class="ghost" data-act="flisk-link" style="padding:2px 10px;margin-left:4px">Link</button></div>' : '';
}
async function linkFlisk(p) {
  const same = fliskMatch(p);
  if (!same) return;
  const res = await api('/api/projects/' + p.id + '/flisk-project', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: same.id }) }).catch(() => null);
  if (!res || !res.ok) { renderGrid(); return msg(((res && (await res.json().catch(() => ({}))).error) || 'Could not link it. Try again.')); }
  p.fliskProjectId = same.id; save(); renderGrid(); msg('Linked to your Flisk project ' + same.name + '.');
}
function renderFlisk() {
  const repo = repoName($('repo').value);
  const valid = /^[A-Za-z0-9-]{1,39}[/][A-Za-z0-9._-]{1,100}$/.test(repo);
  const save = flisk.available && valid && !flisk.projects.some((f) => sameRepo(f.repo, repo));
  $('fliskSave').hidden = !save;
  $('flisk').hidden = !flisk.projects.length;
  $('fliskrow').hidden = !(flisk.projects.length || save);
  $('flisk').innerHTML = '<option value="">Pick one of your Flisk projects</option>' + flisk.projects.map((f) => '<option value="' + esc(f.id) + '"' + (f.id === pickedFlisk ? ' selected' : '') + '>' + esc(f.name + ' (' + f.repo + ')') + '</option>').join('');
}
async function loadFlisk() {
  const r = await api('/api/flisk-projects').then((x) => (x.ok ? x.json() : null), () => null);
  flisk = r && r.available ? r : { available: false, projects: [] };
  renderFlisk(); renderGrid();
}
$('flisk').onchange = () => {
  const f = flisk.projects.find((x) => x.id === $('flisk').value);
  pickedFlisk = f ? f.id : null;
  if (f) $('repo').value = f.repo;
  renderFlisk();
};
$('repo').addEventListener('input', () => {
  const f = flisk.projects.find((x) => x.id === pickedFlisk);
  if (f && !sameRepo(f.repo, repoName($('repo').value))) pickedFlisk = null;
  renderFlisk();
});
$('fliskSave').onclick = async () => {
  $('fliskSave').disabled = true;
  const saved = await post('/api/flisk-projects', { repo: repoName($('repo').value) });
  $('fliskSave').disabled = false;
  if (!saved.ok) return msg(saved.data.error || 'Could not save it. Try again.');
  if (!flisk.projects.some((f) => f.id === saved.data.project.id)) flisk.projects.unshift(saved.data.project);
  renderFlisk(); renderGrid();
  msg(saved.data.added ? 'Saved to your Flisk projects.' : 'It is already one of your Flisk projects.');
};

// The person's own providers. A key typed here goes to Fleet, which seals it; it is never shown again.
let providerData = null;
// The deploy that waits for a provider: Connect goes on with it. null when the screen was opened by hand.
let afterConnect = null;
// The provider Ship's build steps were tried on (ADR 0010), so the one a new person is pointed to.
const FIRST = 'upstash';
async function loadProviders() {
  const res = await api('/api/providers').catch(() => null);
  const data = res ? await res.json().catch(() => ({})) : {};
  if (!res || !res.ok) { $('providers').innerHTML = '<p class="muted">' + esc(res && res.status === 401 ? 'Sign in to manage providers.' : data.error || 'Could not reach Ship.') + '</p>'; return; }
  providerData = data;
  renderProviders();
}
const connectForm = (v) => '<form data-on="' + esc(v.id) + '">' + v.fields.map((f) => '<input name="' + esc(f.id) + '" aria-label="' + esc(v.label + ' ' + f.label) + '" placeholder="' + esc(f.label) + '" type="' + (f.secret ? 'password' : 'text') + '" autocomplete="off"' + (f.optional ? '' : ' required') + '>').join('') + '<button>' + (afterConnect ? 'Connect and deploy' : 'Connect') + '</button></form>';
function providerHtml(v) {
  const state = v.connected ? (v.whyNot ? 'Connected, not used: it ' + v.whyNot : 'Connected' + (v.hint ? ' (key ends ' + v.hint + ')' : '')) : v.whyNot ? 'Ship cannot use it: it ' + v.whyNot : '';
  let h = '<div class="prov"><b>' + esc(v.label) + '</b><span class="muted">' + esc(v.credit) + '</span>';
  if (state) h += '<div class="muted">' + esc(state) + '</div>';
  if (v.connected) h += '<div class="acts"><button class="ghost" data-off="' + esc(v.id) + '">Disconnect</button></div>';
  else if (!v.whyNot) {
    h += connectForm(v);
    if (v.keyPage) h += '<a href="' + esc(v.keyPage) + '" target="_blank" rel="noopener" style="font-size:12.5px">Get a key</a>';
  }
  return h + '</div>';
}
// Nothing is connected that Ship can use: one recommended provider with the steps, the rest folded away.
function firstProviderHtml(d) {
  const first = d.providers.find((v) => v.id === FIRST && !v.connected && !v.whyNot);
  const rest = d.providers.filter((v) => v !== first);
  const intro = '<h3>Connect a free provider</h3><p class="muted">Your app runs on a small machine from a provider, on your own free account there. You connect it once.</p>';
  if (!first) return intro + rest.map(providerHtml).join('');
  return intro + '<div class="prov first"><b>' + esc(first.label) + '</b><span class="muted">Recommended. ' + esc(first.credit) + '</span>'
    + '<ol><li>Open <a href="' + esc(first.keyPage) + '" target="_blank" rel="noopener">' + esc(first.label) + '</a> and sign up</li><li>Create a Box API key there: open Box, then Settings, then Box API Keys</li><li>Paste it here</li></ol>'
    + connectForm(first) + '<p class="muted" style="margin:8px 0 0">The key is stored sealed and never shown again.</p></div>'
    + '<details><summary>Use another provider</summary>' + rest.map(providerHtml).join('') + '</details>';
}
function renderProviders() {
  const d = providerData;
  const names = d.order.map((id) => (d.providers.find((v) => v.id === id) || {}).label || id);
  $('providers').innerHTML = !names.length ? firstProviderHtml(d) : '<h3>Your providers</h3><p class="muted">Ship only starts pods on providers you connected that are free and can give a public link. '
    + esc('It tries them in this order: ' + names.join(', ') + '.') + '</p>'
    + d.providers.map(providerHtml).join('');
  $('providers').querySelectorAll('[data-off]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    const r = await api('/api/providers/' + b.dataset.off, { method: 'DELETE' }).catch(() => null);
    msg(r && r.ok ? 'Disconnected.' : 'Could not disconnect it.');
    loadProviders();
  });
  $('providers').querySelectorAll('form[data-on]').forEach((form) => form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    form.querySelector('button').disabled = true;
    const r = await api('/api/providers/' + form.dataset.on, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const data = r ? await r.json().catch(() => ({})) : {};
    form.reset();
    msg(r && r.ok ? 'Connected.' : data.error || 'Could not connect it.');
    // Drawing the form again would wipe a key pasted in the meantime.
    if (!r || !r.ok) { form.querySelector('button').disabled = false; return; }
    await loadProviders();
    const go = afterConnect;
    if (!go || !providerData || !providerData.order.length) return;
    afterConnect = null;
    $('providers').hidden = true;
    go();
  });
}
// Opens the screen because a deploy needs it. The button there then says that it also deploys.
function askProvider(go, why) {
  afterConnect = go;
  // On a phone an open panel hides this screen.
  if (current) { current = null; $('crumb').textContent = 'New project'; renderProjects(); renderGrid(); renderSide(); }
  $('providers').hidden = false;
  msg(why || 'One step first: connect a free provider. Your app runs there.');
  if (providerData) renderProviders(); else loadProviders();
  $('providers').scrollIntoView({ block: 'nearest' });
}
$('provbtn').onclick = () => {
  afterConnect = null;
  $('providers').hidden = !$('providers').hidden;
  if (!$('providers').hidden) { $('providers').innerHTML = '<p class="muted">Loading...</p>'; loadProviders(); }
};

$('reqbtn').onclick = () => {
  $('requests').hidden = !$('requests').hidden;
  if (!$('requests').hidden) { $('requests').innerHTML = '<p class="muted">Loading...</p>'; loadRequests(); }
};

// Which provider this project starts on; the change counts from its next deploy.
async function providerPick(p) {
  if (p.static || p.target !== 'fleet') return;
  if (!providerData) await api('/api/providers').then((r) => (r.ok ? r.json() : null)).then((d) => { providerData = d; }, () => {});
  const el = $('pick');
  if (!el || !providerData || current !== p) return;
  const mine = providerData.providers.filter((v) => v.connected && !v.whyNot);
  el.innerHTML = '<label class="muted">Provider for the next deploy<br><select id="picksel"><option value="">Automatic (free ones first)</option>'
    + mine.map((v) => '<option value="' + esc(v.id) + '"' + (p.provider === v.id ? ' selected' : '') + '>' + esc(v.label) + '</option>').join('') + '</select></label>';
  $('picksel').onchange = async () => {
    const provider = $('picksel').value || null;
    const r = await api('/api/projects/' + p.id + '/provider', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider }) }).catch(() => null);
    if (r && r.ok) { p.provider = provider; save(); msg('Saved. It counts from the next deploy.'); } else msg('Could not save the provider.');
  };
}

function renderDetails(p) {
  const pod = p.pod;
  const rows = [['Status', p.status], ['Runs on', p.static ? 'Ship (static files)' : p.target === 'sevalla' ? 'Your Sevalla account' : 'Fleet pod']];
  if (pod) {
    rows.push(['Provider', PROVIDERS[pod.provider] || pod.provider], ['Size', pod.cpu + ' vCPU, ' + pod.ram + ' GB'], ['Pod', pod.id],
      ['List price', pod.pricePerHour == null ? 'unknown' : '$' + pod.pricePerHour + ' an hour'], ['Started', new Date(pod.started).toLocaleString()],
      [pod.stopped ? 'Stopped' : 'Up for', pod.stopped ? new Date(pod.stopped).toLocaleString() : minutes(Date.parse(pod.started), Date.now()) + ' min']);
    if (pod.stopsAt) rows.push(['Stops by itself', new Date(pod.stopsAt).toLocaleTimeString()]);
  }
  rows.push(['Cost so far', p.static ? '$0.00' : 'at most ' + money(p.maxCost)]);
  $('body').innerHTML = '<dl>' + rows.map((r) => '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>').join('') + '</dl>'
    + '<p class="muted">Cost is the list price for the whole time the pod was up, on your own provider key. Upstash bills only while the CPU works and has a free tier, so you pay this much or less.'
    + (stopAfter ? ' Ship stops every pod ' + stopAfter + ' minutes after its deploy.' : '') + '</p><div id="pick"></div>' + actions(p);
  bindActs($('body'), p);
  providerPick(p);
}
let current = null; // { id, repo, deployId, url, status, log }
let tab = 'logs';
// Deploys still going are followed on their own timers, so every unfinished card updates after a reload.
const watching = new Set();

// A network failure resolves to a plain answer, so the form can recover and say what happened.
const post = (u, b) => api(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b || {}) })
  .then(async (r) => ({ ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) }),
    () => ({ ok: false, status: 0, data: { error: 'Could not reach Ship. Check your connection and try again.' } }));
// A link from another Flisk page can name the account it was opened with. It is only a suggestion: nothing switches without a press.
const cameAs = /^#account=([A-Za-z0-9-]{1,39})$/.exec(location.hash)?.[1];
const signIn = cameAs ? '/auth/start?switch=1&as=' + cameAs : '/auth/start';
if (cameAs) history.replaceState(null, '', location.pathname + location.search);
const msg = (t) => { $('msg').textContent = t || ''; };
// A deploy that did not start. For a repo Ship cannot read, with the way to GitHub's page, where the person picks what Ship may read. The
// repo is kept, so it is in the box when they come back.
function refused(repo, data) {
  msg(data.error || 'Deploy did not start.');
  if (!/^https:[/][/]github[.]com[/]apps[/]/.test(data.install || '')) return;
  const a = document.createElement('a');
  a.href = data.install; a.id = 'pick'; a.textContent = 'Pick repositories'; a.onclick = () => keepRepo(repo);
  $('msg').append(' ', a);
}
// Signed out: the button starts sign-in with GitHub (through login.flisk.si).
const askSignIn = () => {
  $('go').type = 'button';
  $('go').disabled = false;
  $('go').textContent = 'Sign in with GitHub';
  $('go').onclick = () => { keepRepo($('repo').value); location.href = signIn; };
  msg(pending ? 'Sign in with GitHub to deploy ' + pending + '.' : 'Free. You sign in with GitHub first.');
};

function renderProjects() {
  $('projects').innerHTML = projects.map((p) => '<div class="proj' + (current && current.id === p.id ? ' on' : '') + '" tabindex="0" role="button" data-id="' + esc(p.id) + '">' + esc(p.repo) + '</div>').join('') || '<div class="muted" style="padding:7px 9px">None yet</div>';
  $('projects').querySelectorAll('.proj').forEach((el) => bindOpen(el));
}

// Cards are buttons for the keyboard too: Enter or Space opens them, as a click does.
function bindOpen(el) {
  el.onclick = () => openProject(el.dataset.id);
  el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openProject(el.dataset.id); } };
}

function nodeHtml(p) {
  const st = p.status || 'queued';
  const label = { queued: 'Queued', running: STEPS[p.step || 0][1], live: 'Live', failed: 'Failed', stopped: 'Stopped', replaced: 'Replaced' }[st] || st;
  const shown = p.sleeping ? 'Sleeping' : label;
  const dom = p.url ? '<a href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.url.replace(/^https?:\\/\\//, '')) + '</a>' : '<span class="muted">' + (st === 'failed' ? 'No link' : 'Link appears when live') + '</span>';
  return '<div class="node' + (current && current.id === p.id ? ' on' : '') + '" tabindex="0" role="button" data-id="' + esc(p.id) + '"><h3>' + esc(p.repo) + '</h3><div class="dom">' + dom + '</div><div style="margin-top:12px"><span class="pill ' + st + '"><span class="dot"></span>' + shown + '</span></div><div class="facts">' + esc(costLine(p)) + '</div>' + fliskLine(p) + actions(p) + '</div>';
}

function renderGrid() {
  const cards = projects.map((p) => (p.status ? nodeHtml(p) : '')).join('');
  $('grid').innerHTML = cards || '<div class="empty">Paste a GitHub repo above. It becomes a service here, with a link once it is live. Public repos only.</div>';
  $('grid').querySelectorAll('.node[data-id]').forEach((el) => { bindOpen(el); bindActs(el, projects.find((p) => p.id === el.dataset.id)); });
}

// A deploy in people's words: what is done, what runs now, and what went wrong where. The server says which step.
const STEPS = [['Start a machine', 'Starting'], ['Get the code', 'Getting code'], ['Build', 'Building'], ['Go online', 'Going online']];
let logOpen = false;
// A database Ship started is lost with the pod (ADR 0042). The way out is one of the person's own; these two have a free plan.
const OWN_DATABASE = [
  { label: 'Postgres', names: ['DATABASE_URL'], scheme: /postgres(?:ql)?:[/][/][^ "']+/i, starts: 'postgresql://',
    steps: ['Sign up at <a href="https://neon.com" target="_blank" rel="noopener">Neon</a>. It is free and asks for no card', 'Create a project, press Connect and turn Connection pooling off', 'Copy the connection string and paste it here'] },
  { label: 'MongoDB', names: ['MONGODB_URI', 'MONGO_URI', 'MONGO_URL'], scheme: /mongodb(?:[+]srv)?:[/][/][^ "']+/i, starts: 'mongodb+srv://',
    steps: ['Sign up at <a href="https://www.mongodb.com/atlas" target="_blank" rel="noopener">MongoDB Atlas</a> and create a free cluster with a database user', 'Under Network Access, allow access from anywhere: the address of your app changes at each wake. The password is then all that protects the data, so use a long one', 'Press Connect, then Drivers. Copy the connection string, put the password in it and paste it here'] },
];
// The address out of what people paste, which may be a whole psql command. { error } says what is wrong with it.
function databaseAddress(kind, text) {
  const address = (kind.scheme.exec(text) || [])[0];
  if (!address) return { error: 'The address starts with ' + kind.starts };
  if (/[<>]/.test(address)) return { error: 'Put your database password in the address first, in place of the part between < and >.' };
  if (/^(localhost|127[.]|0[.]0[.]0[.]0|[[]::1)/i.test(address.replace(/^[^/]*[/][/]/, '').split(/[/?]/)[0].split('@').pop())) return { error: 'That database is on your own computer. The app cannot reach it.' };
  return { address };
}
function keepDataHtml(p) {
  const names = p.podDatabases || [];
  const kinds = OWN_DATABASE.filter((k) => k.names.some((n) => names.includes(n)));
  if (!kinds.length) return '';
  return '<div class="keep"><p><b>This app' + "'" + 's data is lost when it sleeps</b> or is deployed again.</p>' + kinds.map((k) => '<details><summary>Keep it in your own free ' + k.label + '</summary><ol>'
    + k.steps.map((s) => '<li>' + s + '</li>').join('') + '</ol><form class="secf" data-keep="' + k.label + '"><input type="password" aria-label="' + k.label + ' address" placeholder="' + k.starts + '..." autocomplete="off" required><button>Save and deploy again</button></form>'
    + '<p class="muted">The address is stored sealed and never shown again. What is in the app now is not copied.</p><div role="status"></div></details>').join('') + '</div>';
}
function bindKeepData(p) {
  $('body').querySelectorAll('[data-keep]').forEach((form) => form.onsubmit = async (e) => {
    e.preventDefault();
    const kind = OWN_DATABASE.find((k) => k.label === form.dataset.keep), input = form.querySelector('input'), button = form.querySelector('button');
    const say = (t) => { form.parentElement.querySelector('[role=status]').textContent = t; };
    const { address, error } = databaseAddress(kind, input.value);
    if (error) return say(error);
    button.disabled = true;
    say('Saving...');
    const body = Object.fromEntries(kind.names.filter((n) => p.podDatabases.includes(n)).map((n) => [n, address]));
    const r = await api('/api/projects/' + p.id + '/secrets', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    if (!r || !r.ok) { button.disabled = false; return say(r ? (await r.json().catch(() => ({}))).error || 'Could not save it.' : 'Could not reach Ship.'); }
    input.value = '';
    say('Saved.');
    act(p, 'deploy');
    button.disabled = false;
  });
}
const since = (at) => { const s = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 1000)); return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + (s % 60) + ' s'; };
function stepsHtml(p) {
  if (p.status === 'failed' && p.step === undefined) return '<p class="muted">Reading the log...</p>';
  const at = p.step || 0;
  return '<ol class="steps">' + STEPS.map(([name], i) => {
    const st = i < at ? 'ok' : i > at ? '' : p.status === 'failed' ? 'bad' : 'now';
    return '<li class="' + st + '"><i aria-hidden="true">' + ({ ok: '✓', bad: '!' }[st] || '') + '</i><span>' + name + ({ ok: '', bad: ': failed here', now: '...' }[st] || '') + '</span></li>';
  }).join('') + '</ol>';
}
function renderRun(p) {
  const link = p.url ? '<p><a href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.url.replace(/^https?:[/][/]/, '')) + '</a></p>' : '';
  const open = (label) => (p.url ? '<a class="visit" href="' + esc(p.url) + '" target="_blank" rel="noopener">' + label + '</a><button type="button" class="ghost wide" id="copy">Copy link</button>' : '');
  let h;
  if (p.sleeping) h = '<h2>' + esc(p.repo) + ' is asleep</h2><p class="muted">It costs nothing now. The next visit wakes it, which takes a few minutes.</p>' + open('Wake it') + keepDataHtml(p);
  else if (p.status === 'live') {
    const stays = p.static || p.target === 'sevalla' ? 'It stays online.' : stopAfter ? 'It goes to sleep after ' + stopAfter + ' minutes. The next visit wakes it.' : '';
    h = '<div class="won" aria-hidden="true">✓</div><h2>' + esc(p.repo) + ' is live</h2>' + link + open('Open your site') + '<p class="muted">Anyone with the link can open it. ' + stays + '</p>' + keepDataHtml(p);
  } else if (p.status === 'failed') {
    h = '<h2>The deploy failed</h2>' + stepsHtml(p) + (p.reason ? '<p class="why">' + esc(p.reason) + '</p>' : '') + '<button type="button" class="wide" data-act="deploy">Try again</button>';
  } else if (p.status === 'stopped' || p.status === 'replaced') {
    h = '<h2>' + esc(p.repo) + ' is stopped</h2><p class="muted">Its link does not work now.</p><button type="button" class="wide" data-act="deploy">Start it</button>';
  } else h = '<h2>Putting ' + esc(p.repo) + ' online</h2><p class="muted">' + (p.startedAt ? since(p.startedAt) + ' so far. ' : '') + 'You can close this page; the deploy goes on.</p>' + stepsHtml(p);
  $('body').innerHTML = '<div class="run">' + h + '<details class="log"' + (logOpen ? ' open' : '') + '><summary>Full log</summary><pre>' + esc(p.log || 'No log yet.') + '</pre></details></div>';
  bindKeepData(p);
  $('body').querySelector('.log').ontoggle = (e) => { logOpen = e.target.open; };
  bindActs($('body'), p);
  if ($('copy')) $('copy').onclick = async () => {
    const ok = await navigator.clipboard.writeText(p.url).then(() => true, () => false);
    $('copy').textContent = ok ? 'Copied' : 'Could not copy. Select the link instead.';
    setTimeout(() => { if ($('copy')) $('copy').textContent = 'Copy link'; }, 2500);
  };
}

function renderSide() {
  if (!current) { $('side').classList.remove('open'); return; }
  $('side').classList.add('open');
  document.querySelectorAll('.tab[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  if (tab === 'logs') {
    renderRun(current);
  } else if (tab === 'details') {
    renderDetails(current);
  } else if (tab === 'secrets') {
    renderSecrets(current);
  } else {
    const url = current.long || current.url;
    const direct = current.target === 'sevalla' && current.direct && current.direct !== url
      ? '<p>On Sevalla</p><p><a href="' + esc(current.direct) + '" target="_blank" rel="noopener">' + esc(current.direct) + '</a></p>' : '';
    $('body').innerHTML = url
      ? '<p>Long link</p><p><a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(url) + '</a></p>' + direct + '<p class="muted">Ship made this one. It always works. Anyone with a link can open the site.</p>'
      : '<p class="muted">The long link appears here once the site is live.</p>';
    renderShort(current);
  }
}

// The short link, <name>.flisk.sh: the person asks for a name and an approver at Flisk decides.
async function renderShort(p) {
  const box = document.createElement('div');
  $('body').prepend(box);
  const here = () => current === p && tab === 'share' && box.isConnected;
  const call = (method, body) => api('/api/projects/' + p.id + '/short', { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
    .then(async (r) => ({ ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) }), () => ({ ok: false, status: 0, data: { error: 'Could not reach Ship.' } }));
  let d = null;
  const draw = (value, free, note) => {
    if (!here()) return;
    const waits = d.request && d.request.state === 'waiting', no = d.request && !waits ? d.request : null;
    let h = '<p>Short link</p>';
    if (d.short) h += '<p><a href="' + esc(d.shortDomain) + '" target="_blank" rel="noopener">' + esc(d.shortDomain) + '</a></p>';
    if (d.leaving) h += '<p>Flisk takes this name back on ' + esc(new Date(d.leaving.until).toLocaleDateString()) + ': ' + esc(d.leaving.reason) + '</p><div class="acts" style="margin:6px 0 14px"><button type="button" data-name="' + esc(d.leaving.offer) + '">Use ' + esc(d.leaving.offer) + ' now</button></div>';
    if (waits) h += '<p>You asked for <b>' + esc(d.request.name) + '.flisk.sh</b>. It works once Flisk approves it.</p><div class="acts" style="margin:6px 0 14px"><button type="button" class="ghost" data-cancel>Cancel request</button></div>';
    else {
      if (no) h += '<p>' + esc(no.name) + (no.state === 'blocked' ? ' was taken back: ' : ' was refused: ') + esc(no.reason) + '</p>';
      h += '<form class="secf"><input aria-label="Short name" placeholder="my-app" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="40" required value="' + esc(value) + '"><span class="muted">.flisk.sh</span><button>' + (d.short ? 'Request a new name' : 'Request') + '</button></form>';
    }
    h += '<div role="status" style="margin:8px 0">' + esc(note || '') + '</div>';
    if (!waits && free.length) h += '<div class="muted">Free names</div><div class="acts" style="flex-wrap:wrap;margin:6px 0 14px">' + free.map((n) => '<button type="button" class="ghost" data-pick="' + esc(n) + '">' + esc(n) + '</button>').join('') + '</div>';
    if (!waits) h += '<p class="muted">Flisk checks every request. It can take a name back with 30 days notice if it needs it, and at once if the site misleads people.</p>';
    if (d.short) h += '<div class="acts" style="margin-bottom:14px"><button type="button" class="ghost" data-remove>Remove short link</button></div>';
    box.innerHTML = h;
    const form = box.querySelector('form');
    if (form) form.onsubmit = (e) => { e.preventDefault(); send('PUT', { name: form.querySelector('input').value.trim().toLowerCase() }); };
    box.querySelectorAll('[data-pick]').forEach((b) => b.onclick = () => { form.querySelector('input').value = b.dataset.pick; form.querySelector('button').focus(); });
    const on = (sel, fn) => { const b = box.querySelector(sel); if (b) b.onclick = fn; };
    on('[data-name]', () => send('PUT', { name: d.leaving.offer }));
    on('[data-cancel]', () => send('DELETE'));
    on('[data-remove]', () => { if (confirm('Remove ' + d.shortDomain + '? It stops at once. For 30 days only you can have it back.')) send('PUT', { name: null }); });
  };
  const send = async (method, body) => {
    box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    const had = d.short, r = await call(method, body);
    if (!r.ok) return draw((body && body.name) || '', r.data.suggestions || [], r.status === 401 ? 'Sign in again to change the name.' : r.data.error || 'Could not save it.');
    d = r.data;
    const waits = d.request && d.request.state === 'waiting';
    draw('', [], method === 'DELETE' ? 'Request cancelled.' : waits ? 'Request sent.' : d.short && d.short !== had ? 'It works now.' : had && !d.short ? 'Removed.' : '');
    if (d.short !== had) refresh();
    if (isApprover) loadRequests();
  };
  const got = await call('GET');
  if (!got.ok) { if (here()) box.innerHTML = '<p>Short link</p><p class="muted">' + esc(got.data.error || 'Could not read the short name.') + '</p>'; return; }
  d = got.data;
  const free = d.suggestions || [];
  draw(d.short ? '' : free[0] || '', d.short ? [] : free.slice(1), !d.short && d.taken ? d.taken + ' is taken.' : '');
}

// For approvers only: what people asked for, and the names in use. The server checks who may see and decide.
let isApprover = false;
const countRequests = (n) => { $('reqbtn').hidden = !isApprover; $('reqbtn').textContent = n ? 'Requests (' + n + ')' : 'Requests'; };
async function loadRequests(note) {
  const res = await api('/api/requests').catch(() => null);
  const r = res && res.ok ? await res.json().catch(() => null) : null;
  if (!r) { $('requests').innerHTML = '<p class="muted">Could not read the requests. Reload the page.</p>'; return; }
  countRequests(r.waiting.length);
  const row = (x, acts) => '<div class="prov" data-id="' + esc(x.id) + '"><b>' + esc(x.name) + '.flisk.sh</b>'
    + '<div class="muted">' + esc(x.login) + ' for ' + esc(x.repo) + (x.ownRepo ? '' : ' (not their own repository)') + (x.replaces ? ', instead of ' + esc(x.replaces) : '') + '</div>'
    + (x.long ? '<div><a href="' + esc(x.long) + '" target="_blank" rel="noopener">Look at the app</a></div>' : '')
    + (x.others.length ? '<div class="muted">Also has: ' + esc(x.others.join(', ')) + '</div>' : '')
    + (x.clash ? '<div style="color:var(--warn)">Flisk now has a project or site with this name.</div>' : '')
    + (x.until ? '<div class="muted">Taken back on ' + esc(new Date(x.until).toLocaleDateString()) + ': ' + esc(x.reason) + '</div>' : '')
    + '<form class="reqf"><input aria-label="Reason for ' + esc(x.name) + '" placeholder="Reason, the person sees it" maxlength="300"><div class="acts" style="margin-top:0">' + acts(x) + '</div></form></div>';
  const names = [...r.names].sort((a, b) => b.clash - a.clash);
  $('requests').innerHTML = '<h3>Requests</h3><div role="status" class="muted">' + esc(note || '') + '</div>'
    + (r.fliskKnown ? '' : '<p style="color:var(--warn)">GitHub did not answer, so clashes with Flisk projects may be missing here.</p>')
    + (r.waiting.map((x) => row(x, () => '<button type="button" data-do="approve">Approve</button><button type="button" class="ghost" data-do="refuse">Refuse</button>')).join('') || '<p class="muted">Nothing is waiting.</p>')
    + (names.length ? '<h3>Names in use</h3>' + names.map((x) => row(x, () => (x.until ? '' : '<button type="button" class="ghost" data-do="takeback">Take back in 30 days</button>') + '<button type="button" class="ghost" data-do="block">Stop now</button>')).join('') : '');
  $('requests').querySelectorAll('form').forEach((f) => { f.onsubmit = (e) => e.preventDefault(); });
  $('requests').querySelectorAll('[data-do]').forEach((b) => b.onclick = async () => {
    const card = b.closest('[data-id]'), action = b.dataset.do, input = card.querySelector('input'), name = card.querySelector('b').textContent;
    if (action !== 'approve' && !input.value.trim()) { input.placeholder = 'Write a reason first'; return input.focus(); }
    if (action === 'block' && !confirm('Stop ' + name + ' now? Nobody can have this name again.')) return;
    card.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    const d = await post('/api/requests/' + card.dataset.id, { action, reason: input.value });
    await loadRequests(name + ': ' + (d.ok ? { approve: 'approved, it works now.', refuse: 'refused.', takeback: 'stops in 30 days.', block: 'stopped.' }[action] : d.data.error || 'Could not save it.'));
    if (d.ok) refresh();
  });
}

// App secrets (an API key, a token): names only come back from Ship. They reach the app on the next deploy.
async function renderSecrets(p) {
  $('body').innerHTML = '<p class="muted">Environment values for the app, such as an API key. Stored sealed; the value is never shown again. They reach the app on the next deploy.</p><div id="secnames" class="muted">Loading...</div>'
    + '<form class="secf" id="secf"><input id="secname" aria-label="Secret name" placeholder="NAME, for example GITHUB_TOKEN" autocomplete="off" required pattern="[A-Z_][A-Z0-9_]{0,63}" title="Capital letters, digits and _">'
    + '<input id="secval" type="password" aria-label="Secret value" placeholder="value" autocomplete="off" required><button>Save secret</button></form>'
    + '<button id="redeploy" class="ghost" style="width:100%">Redeploy with these secrets</button><div class="muted" id="secmsg" style="margin-top:8px"></div>';
  const say = (t) => { const el = $('secmsg'); if (el) el.textContent = t || ''; };
  const put = (body) => api('/api/projects/' + p.id + '/secrets', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .then(async (r) => ({ ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) }), () => ({ ok: false, status: 0, data: { error: 'Could not reach Ship.' } }));
  const show = (list) => {
    const el = $('secnames');
    if (!el) return;
    el.innerHTML = list.length ? list.map((s) => '<div class="secrow"><code>' + esc(s.name) + '</code><button class="ghost" data-del="' + esc(s.name) + '">Remove</button></div>').join('') : 'No secrets yet.';
    el.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      const r = await put({ [b.dataset.del]: null });
      if (r.ok) show(r.data.secrets || []); else say(r.data.error || 'Could not remove it.');
    });
  };
  const got = await api('/api/projects/' + p.id + '/secrets').then((r) => r.json().then((d) => ({ ok: r.ok, data: d })), () => ({ ok: false, data: {} }));
  if (current !== p || tab !== 'secrets') return;
  if (got.ok) show(got.data.secrets || []); else $('secnames').textContent = got.data.error || 'Could not read the secrets.';
  $('secf').onsubmit = async (e) => {
    e.preventDefault();
    const name = $('secname').value.trim();
    const r = await put({ [name]: $('secval').value });
    $('secval').value = '';
    if (!r.ok) return say(r.status === 401 ? 'Sign in again to save secrets.' : (r.data.error || 'Could not save it.'));
    $('secname').value = '';
    show(r.data.secrets || []);
    say('Saved ' + name + '. Redeploy to use it.');
  };
  $('redeploy').onclick = async () => {
    $('redeploy').disabled = true;
    const d = await post('/api/projects/' + p.id + '/deploy');
    if (!d.ok) { $('redeploy').disabled = false; if (d.data.needs === 'provider') { providerData = null; askProvider(() => act(p, 'deploy'), d.data.error); } return say([d.data.error || 'Deploy did not start.', d.data.install].filter(Boolean).join(' ')); }
    p.deployId = d.data.id; newRun(p);
    tab = 'logs'; openProject(p.id);
  };
}

function openProject(id) {
  const p = projects.find((x) => x.id === id);
  if (!p) return;
  current = p;
  $('crumb').textContent = p.repo;
  renderProjects(); renderGrid(); renderSide();
  // A project made in another browser has no log here yet, so it is read once.
  if (p.deployId && (!done(p.status) || !p.log || p.step === undefined)) poll(p);
}

// Starts following one deploy; a second call for the same project does not start another loop.
function poll(p) {
  if (watching.has(p.id)) return;
  watching.add(p.id);
  check(p, Date.now());
}

// Quick for the first minute, then slower, and rare in a hidden tab or when Ship does not answer.
// The check each running deploy waits for, so coming back to the tab can do it at once.
const nextCheck = new Map();
async function check(p, since) {
  const again = (failed) => {
    const run = () => { clearTimeout(timer); nextCheck.delete(p.id); check(p, since); };
    const timer = setTimeout(run, document.hidden || failed ? 20000 : Date.now() - since < 60000 ? 3000 : 8000);
    nextCheck.set(p.id, run);
  };
  const res = await api('/api/deployments/' + p.deployId).catch(() => null);
  if (!res) { msg('Lost the connection. Retrying...'); again(true); return; }
  // A server error is not a missing deploy: keep following it (only 401 and 404 mean access).
  if (!res.ok && res.status !== 401 && res.status !== 404) { msg('Ship could not read this deploy. Retrying...'); again(true); return; }
  const r = await res.json().catch(() => ({ error: 'unreadable answer' }));
  // Not signed in (or not this person's deploy): say so, instead of leaving the card at Queued with no message.
  if (r.error) { watching.delete(p.id); return msg(res.status === 401 ? 'Sign in again to see this deploy.' : 'This deploy is not on your account.'); }
  p.status = r.status; p.url = r.shortDomain || r.domain || r.url || p.url; p.long = r.domain || r.url || p.long; p.log = r.log; p.step = r.step; p.reason = r.reason; p.static = r.static; p.podDatabases = r.podDatabases; p.startedAt = r.startedAt; p.target = r.target || p.target; p.direct = r.url || p.direct;
  save(); renderGrid(); if (current && current.id === p.id) { current = p; if (tab !== 'share' || done(r.status)) renderSide(); }
  if (!done(r.status)) { msg(STEPS[r.step || 0][1] + '...'); again(); }
  else { watching.delete(p.id); msg(r.status === 'live' ? p.repo + ' is live.' : r.status === 'failed' ? 'The deploy of ' + p.repo + ' failed.' : ''); refresh(); }
}

// A Deploy to Flisk Ship button links here with ?repo=owner/name. The repo is kept for this tab across the GitHub
// sign-in and put in the box; the deploy still waits for a click, so a link alone never starts anything.
const PENDING = 'ship.pendingRepo';
// owner/repo out of what people paste: the address of the repo, of a page in it, or the one to clone.
function repoName(value) {
  const v = String(value || '').trim(), short = v.replace(/^(https?:[/][/])?(www[.])?github[.]com[/]/i, '');
  return (short === v ? v : short.split(/[?#]/)[0].split('/').slice(0, 2).join('/')).replace(/[/]+$/, '').replace(/[.]git$/, '');
}
// A repo typed before signing in is kept the same way.
function keepRepo(value) {
  const repo = repoName(value);
  if (/^[A-Za-z0-9-]{1,39}[/][A-Za-z0-9._-]{1,100}$/.test(repo)) { try { sessionStorage.setItem(PENDING, repo); } catch {} }
}
const linked = new URLSearchParams(location.search).get('repo');
if (linked) keepRepo(linked);
if (linked) history.replaceState(null, '', location.pathname);
let pending = null;
try { pending = sessionStorage.getItem(PENDING); } catch {}
if (pending) $('repo').value = pending;

// Signed out: the button starts sign-in with GitHub (through login.flisk.si). Signed in: it deploys.
// Only a 401 means signed out: a busy Ship must not look like a lost session.
api('/api/me').then((r) => { if (r.ok) return r.json(); if (r.status === 401) return null; throw new Error('busy'); }).then((me) => {
  if (me && me.login) {
    $('acct').hidden = false; $('who').textContent = me.login;
    if (cameAs && cameAs.toLowerCase() !== me.login.toLowerCase()) notice('You came here as ' + cameAs + '. Ship is signed in as ' + me.login + '.', 'Continue as ' + cameAs, () => { location.href = signIn; });
    isApprover = !!me.approver; countRequests(me.waiting);
    msg(pending ? 'Signed in as ' + me.login + '. Press Deploy to put ' + pending + ' online.' : 'Signed in as ' + me.login + '.');
    if (pending) $('go').focus();
    api('/api/keys').then((r) => (r.ok ? r.json() : {})).then((k) => { hasSevallaKey = !!k.sevalla; showTarget(); }).catch(() => {});
    $('crumb').textContent = 'New project';
    loadFlisk();
    // Projects, pods and cost from the server. Unfinished deploys are followed from there.
    keepFresh();
  } else {
    // The last person's projects do not stay on screen, or in this browser, once the session is over.
    document.body.classList.add('out');
    forget(); renderProjects(); renderGrid();
    askSignIn();
  }
}).catch(() => msg('Could not reach Ship. Reload the page to try again.'));

// Every refresh costs a request here and one at Fleet, out of one daily limit. A hidden tab asks nothing, and a page
// where nothing runs asks every 5 minutes. Coming back to the tab asks at once if the last answer is a minute old.
let asked = 0, keeping = false;
async function keepFresh() {
  keeping = true;
  const busy = projects.some((p) => p.runningPods || !done(p.status));
  if (!document.hidden && Date.now() - asked >= (busy || !asked ? 60000 : 300000)) { asked = Date.now(); await refresh(); }
  setTimeout(keepFresh, 15000);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) [...nextCheck.values()].forEach((run) => run());
  // Also the first look at a tab that was opened in the background: nothing was asked yet.
  if (!document.hidden && keeping && Date.now() - asked >= 60000) { asked = Date.now(); refresh(); }
});

function forget() {
  projects = []; current = null;
  try { localStorage.removeItem(KEY); } catch {}
}
$('outbtn').onclick = () => {
  forget();
  try { sessionStorage.removeItem(PENDING); } catch {}
  const form = document.createElement('form');
  form.method = 'post'; form.action = '/auth/logout';
  document.body.append(form); form.submit();
};

$('f').onsubmit = (e) => { e.preventDefault(); deployRepo(); };
async function deployRepo() {
  const repo = repoName($('repo').value);
  if (!repo) return msg('Enter a GitHub repository, like owner/repo.');
  const target = $('target').value;
  $('go').disabled = true;
  if (target === 'sevalla' && !$('svkey').hidden) {
    // Saved once per account, sealed on the server; the field is cleared and the key is never shown again.
    msg('Saving your Sevalla key...');
    const k = await api('/api/keys/sevalla', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: $('svkey').value.trim() }) })
      .then(async (r) => ({ ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) }), () => ({ ok: false, status: 0, data: { error: 'Could not reach Ship.' } }));
    $('svkey').value = '';
    if (!k.ok) { $('go').disabled = false; if (k.status === 401) return askSignIn(); return msg(k.data.error || 'Could not save the Sevalla key.'); }
    hasSevallaKey = true; showTarget();
  }
  if (target === 'fleet' && !(providerData && providerData.order.length)) {
    msg('Checking your providers...');
    const res = await api('/api/providers').catch(() => null);
    if (res && res.status === 401) return askSignIn();
    if (!res || !res.ok) { $('go').disabled = false; return msg('Could not read your providers. Try again.'); }
    providerData = await res.json();
    if (!providerData.order.length) { $('go').disabled = false; return askProvider(deployRepo); }
  }
  msg('Creating project...');
  // A project picked from the person's Flisk projects points to it. Only when the box still says the same repository.
  const flisk_project_id = pickedFlisk && flisk.projects.some((f) => f.id === pickedFlisk && sameRepo(f.repo, repo)) ? pickedFlisk : undefined;
  const created = await post('/api/projects', { repo, target, flisk_project_id });
  if (!created.ok) {
    $('go').disabled = false;
    // The session ended while the page was open (or Enter was pressed while signed out): offer sign-in, not a bare error.
    if (created.status === 401) return askSignIn();
    return msg(created.data.error || 'Could not create the project.');
  }
  const p = { id: created.data.id, repo: created.data.owner + '/' + created.data.repo, target: created.data.target, status: 'queued', log: '', step: 0, startedAt: new Date().toISOString() };
  msg('Starting deploy...');
  const d = await post('/api/projects/' + p.id + '/deploy');
  $('go').disabled = false;
  if (!d.ok) {
    // A refused deploy never started, so it gets no card. Only real deploys show on the canvas.
    if (d.status === 401) return askSignIn();
    if (d.data.needs === 'provider') { providerData = null; return askProvider(deployRepo, d.data.error); }
    return refused(repo, d.data);
  }
  p.deployId = d.data.id;
  try { sessionStorage.removeItem(PENDING); } catch {}
  // An already known repo keeps its one card.
  projects = [p, ...projects.filter((x) => x.id !== p.id)]; save(); $('repo').value = '';
  tab = 'logs';
  openProject(p.id);
}

// Sevalla: the note is always shown with it; the key field only until a key is saved for this account.
let hasSevallaKey = false;
function showTarget() {
  const sv = $('target').value === 'sevalla';
  $('svnote').hidden = !sv;
  $('svkey').hidden = !sv || hasSevallaKey;
  $('svkey').required = sv && !hasSevallaKey;
}
$('target').onchange = showTarget;

document.querySelectorAll('.tab[data-tab]').forEach((b) => b.onclick = () => { tab = b.dataset.tab; renderSide(); });
$('close').onclick = () => { current = null; $('crumb').textContent = 'New project'; renderProjects(); renderGrid(); renderSide(); };

renderProjects(); renderGrid();
</script></body></html>`;

// The same page where Ship may also read private repositories (ADR 0045).
const PRIVATE_WORDS = [
  ['<dt>Public repos only</dt><dd>Ship cannot read a private repo.</dd>', '<dt>Private repos</dt><dd>You pick on GitHub which ones Ship may read. It cannot change them. The app is still public: anyone with the link can open it, and the repo name is in the link.</dd>'],
  ['Any public GitHub repo with', 'Any GitHub repo with'],
  [' Public repos only.</div>', '</div>'],
  ['Ship builds a public GitHub repo and', 'Ship builds a GitHub repo and'],
];
export const PAGE_PRIVATE = PRIVATE_WORDS.reduce((html, [from, to]) => html.replaceAll(from, to), PAGE);
