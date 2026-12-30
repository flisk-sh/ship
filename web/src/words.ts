// Ship's words and small rules, without a screen: they are tested on their own.

export type Status = 'queued' | 'running' | 'live' | 'failed' | 'stopped' | 'replaced';
export interface Pod { id: string; provider: string; cpu: number; ram: number; pricePerHour: number | null; started: string; stopped: string | null; status: string; stopsAt: string | null }
/** A project as GET /api/projects tells it. */
export interface Project {
  id: string; repo: string; target: string; provider: string | null; folder: string | null; fliskProjectId: string | null; deployId: string | null; status: Status;
  sleeping: boolean; static: boolean; podDatabases: string[]; url: string | null; domain: string | null; shortDomain: string | null;
  runningPods: number; maxCost: number; pod: Pod | null;
  /** "Show in Flisk Search" (ADR 0057). 'new': the first deploy decides. null: the person was not asked yet. */
  search: 'on' | 'off' | 'new' | null;
}
/** One deployment as GET /api/deployments/<id> tells it. */
export interface Run {
  id: string; projectId: string; target: string; status: Status; url: string | null; domain: string | null; shortDomain: string | null;
  log: string; step?: number; reason?: string | null; static: boolean; podDatabases: string[]; startedAt: string;
  /** The folders with an app in them, when the deploy found several and could not choose. */
  appFolders?: string[];
}
export interface FliskProject { id: string; name: string; repo: string }

/** Finished apps to start from, the ones Flisk Platform also shows (its src/starts.ts). */
export const TEMPLATES = [
  { name: 'Next.js', repo: 'flisk-sh/flisk-template-next-app' },
  { name: 'React + API', repo: 'flisk-sh/flisk-template-bati' },
  { name: 'Vue', repo: 'flisk-sh/flisk-template-vue' },
  { name: 'Angular', repo: 'flisk-sh/flisk-template-analog' },
  { name: 'AdonisJS', repo: 'flisk-sh/flisk-template-adonisjs' },
];

export const isDone = (status: Status) => status !== 'queued' && status !== 'running';

/** A deploy in people's words: the step, and what the card says while it runs. The server says which one. */
export const STEPS = [['Start a machine', 'Starting'], ['Get the code', 'Getting code'], ['Build', 'Building'], ['Go online', 'Going online']] as const;
const stepOf = (n = 0) => STEPS[n] ?? STEPS[0];

export function stateOf(p: Project, step?: number): { word: string; dot: 'success' | 'warning' | 'error' | 'neutral' } {
  if (p.sleeping) return { word: 'Asleep', dot: 'neutral' };
  switch (p.status) {
    case 'queued': return { word: 'Queued', dot: 'warning' };
    case 'running': return { word: stepOf(step)[1], dot: 'warning' };
    case 'live': return { word: 'Live', dot: 'success' };
    case 'failed': return { word: 'Failed', dot: 'error' };
    case 'replaced': return { word: 'Replaced', dot: 'neutral' };
    default: return { word: 'Stopped', dot: 'neutral' };
  }
}

/** The project with what its running deploy said. The list wins once it knows how the deploy ended, because the pod may be off since. */
export function withRun(p: Project, run?: Run): Project {
  if (!run || run.id !== p.deployId || isDone(p.status)) return p;
  return { ...p, status: run.status, static: run.static, podDatabases: run.podDatabases, url: run.url ?? p.url, domain: run.domain ?? p.domain, shortDomain: run.shortDomain ?? p.shortDomain };
}

/** What the menu says about a project before it is opened: its state, and where it answers. */
export function menuFace(p: Project, step?: number) {
  const { word, dot } = stateOf(p, step);
  const link = linkOf(p);
  return { id: p.id, name: p.repo, about: word === 'Live' && link ? `Live at ${bare(link)}` : word, status: { variant: dot, label: word } };
}

const TONES = { success: 'good', warning: 'warn', error: 'bad', neutral: 'quiet' } as const;
/** The answer each screen of the chosen project would give, said beside its row. Only what Ship knows: a row without an answer says nothing. */
export function menuSignals(p: Project, step?: number) {
  const { word, dot } = stateOf(p, step);
  const cost = p.runningPods ? `${money(p.maxCost)} so far` : p.static ? 'Free' : '';
  return {
    deploy: { text: word, tone: TONES[dot] },
    cost: cost ? { text: cost, tone: 'quiet' as const } : undefined,
  };
}

/** The one thing that needs the person: a deploy that failed. */
export function menuAlert(all: Project[]) {
  const failed = all.filter((p) => p.status === 'failed' && !p.sleeping);
  const [first] = failed;
  if (!first) return undefined;
  return { id: first.id, title: `${first.repo} did not deploy`, detail: failed.length > 1 ? `And ${failed.length - 1} more.` : undefined, action: 'See why' };
}

/** The address to show: the short one, then the long one. */
export const linkOf = (p: Project) => p.shortDomain || p.domain || p.url;
export const bare = (url: string) => url.replace(/^https?:\/\//, '');

export const money = (n: number | null | undefined) => (n == null ? 'unknown' : n === 0 ? '$0.00' : n < 0.01 ? 'under $0.01' : `$${n.toFixed(2)}`);
export const minutes = (a: number, b: number) => Math.max(0, Math.round((b - a) / 60000));
export function since(at: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - Date.parse(at)) / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}
const PROVIDERS: Record<string, string> = { upstash: 'Upstash Box', e2b: 'E2B', daytona: 'Daytona', morph: 'Morph' };
export const providerName = (id: string) => PROVIDERS[id] ?? id;

/** What one project costs, in one line. */
export function costLine(p: Project, now = Date.now()) {
  if (p.static) return 'Static site on Ship: free, no pod';
  if (p.target === 'sevalla') return 'Sevalla: billed by Sevalla, about $10 a month';
  if (p.sleeping) return `Asleep and costs nothing; opening its link starts it. So far at most ${money(p.maxCost)}`;
  if (!p.pod) return isDone(p.status) ? 'No pod running' : 'Starting a pod...';
  if (p.pod.status !== 'running') return `No pod running. Cost so far: at most ${money(p.maxCost)}`;
  const left = p.pod.stopsAt ? `, stops in ${minutes(now, Date.parse(p.pod.stopsAt))} min` : '';
  return `${providerName(p.pod.provider)} ${p.pod.pricePerHour == null ? 'at an unknown price' : `$${p.pod.pricePerHour}/h`}, so far at most ${money(p.maxCost)}${left}`;
}
export function totalLine(projects: Project[]) {
  const up = projects.reduce((n, p) => n + p.runningPods, 0);
  return `${up} ${up === 1 ? 'pod' : 'pods'} running, at most ${money(projects.reduce((n, p) => n + p.maxCost, 0))} so far`;
}

/** owner/repo out of what people paste: the address of the repo, of a page in it, or the one to clone. Anything else stays as typed, and the server refuses it. */
export function repoName(value: string | null | undefined) {
  const v = (value ?? '').trim();
  // A page on GitHub Pages is named after its repo: octo.github.io/shop is octo/shop.
  const site = /^(?:https?:\/\/)?([a-z0-9-]+)\.github\.io(?:\/([^/?#]*))?/i.exec(v);
  if (site) return `${site[1]}/${site[2] || `${site[1]}.github.io`}`;
  const short = v.replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '');
  return (short === v ? v : short.split(/[?#]/)[0]!.split('/').slice(0, 2).join('/')).replace(/(?<!\/)\/+$/, '').replace(/\.git$/, '');
}
export const isRepo = (repo: string) => /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(repo);
/** True for owner/repo or the address of a repo itself. An address inside a repo, or of a website, says less than what to deploy. */
export const isWholeRepo = (value: string) => /^(https:\/\/(www\.)?github\.com\/)?[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}\/?$/i.test(value.trim());
/** The deploy button, for a README (ADR 0056). */
export const deployButton = (repo: string) => `[![Deploy to Flisk Ship](https://ship.flisk.si/button.svg)](https://ship.flisk.si/deploy?url=https://github.com/${repo})`;
/** Other clouds that take a repo by its address, with what each one needs in it. They copy the repo to the person's account there. */
export const OTHER_CLOUDS = [
  { name: 'Vercel', href: (repo: string) => `https://vercel.com/new/clone?repository-url=${encodeURIComponent(`https://github.com/${repo}`)}` },
  { name: 'Netlify', href: (repo: string) => `https://app.netlify.com/start/deploy?repository=https://github.com/${repo}` },
  { name: 'Cloudflare', href: (repo: string) => `https://deploy.workers.cloudflare.com/?url=https://github.com/${repo}` },
  { name: 'Render', href: (repo: string) => `https://render.com/deploy?repo=https://github.com/${repo}` },
] as const;
export const sameRepo = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** The one Flisk project with this repository. With two, nobody knows which, so none. */
export function fliskMatch(all: FliskProject[], repo: string) {
  const found = all.filter((f) => sameRepo(f.repo, repo));
  return found.length === 1 ? found[0]! : null;
}

export interface OwnDatabase { label: string; names: string[]; scheme: RegExp; starts: string; steps: { text: string; link?: { label: string; href: string } }[] }
/** A database Ship started is lost with the pod (ADR 0042). The way out is one of the person's own; these two have a free plan. */
export const OWN_DATABASE: OwnDatabase[] = [
  { label: 'Postgres', names: ['DATABASE_URL'], scheme: /postgres(?:ql)?:\/\/[^ "']+/i, starts: 'postgresql://', steps: [
    { text: 'Sign up. It is free and asks for no card:', link: { label: 'Neon', href: 'https://neon.com' } },
    { text: 'Create a project, press Connect and turn Connection pooling off' },
    { text: 'Copy the connection string and paste it here' }] },
  { label: 'MongoDB', names: ['MONGODB_URI', 'MONGO_URI', 'MONGO_URL'], scheme: /mongodb(?:\+srv)?:\/\/[^ "']+/i, starts: 'mongodb+srv://', steps: [
    { text: 'Sign up, then create a free cluster with a database user:', link: { label: 'MongoDB Atlas', href: 'https://www.mongodb.com/atlas' } },
    { text: 'Under Network Access, allow access from anywhere: the address of your app changes at each wake. The password is then all that protects the data, so use a long one' },
    { text: 'Press Connect, then Drivers. Copy the connection string, put the password in it and paste it here' }] },
];
/** The address out of what people paste, which may be a whole psql command. `error` says what is wrong with it. */
export function databaseAddress(kind: OwnDatabase, text: string): { address: string; error?: undefined } | { error: string } {
  const address = kind.scheme.exec(text)?.[0];
  if (!address) return { error: `The address starts with ${kind.starts}` };
  if (/[<>]/.test(address)) return { error: 'Put your database password in the address first, in place of the part between < and >.' };
  const host = address.replace(/^[^/]*\/\//, '').split(/[/?]/)[0]!.split('@').pop()!;
  if (/^(localhost|127\.|0\.0\.0\.0|\[::1)/i.test(host)) return { error: 'That database is on your own computer. The app cannot reach it.' };
  return { address };
}
