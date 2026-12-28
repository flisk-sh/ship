// What all screens share: the person's projects, the deploys that run now, their providers and their Flisk projects.
//
// Each reading costs a request here and one at Fleet, out of one daily limit (ADR 0029). A hidden tab asks nothing. A page where nothing
// runs asks every 5 minutes, one where something runs every minute, and coming back to the tab asks at once if the answer is a minute old.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FolderIcon, TagIcon } from '@heroicons/react/24/outline';
import type { Live } from '../kit/config.ts';
import { go, useRoute } from '../kit/router.ts';
import { CallError, useSession, wordsOf } from '../kit/session.tsx';
import { useAbout } from '../kit/ThingScreen.tsx';
import { addProject, deleteProject, linkFlisk, readFlisk, readMe, readProjects, readProviders, readRun, startDeploy, stopProject, type Providers } from './api.ts';
import { forgetRepo } from './arrive.ts';
import { things } from './project-screens.ts';
import { isDone, menuAlert, menuFace, menuSignals, withRun, type FliskProject, type Project, type Run } from './words.ts';

export interface Trouble { words: string; isSignedOut: boolean }
interface Shared {
  /** null: not read yet. */
  projects: Project[] | null;
  error: string;
  load: () => Promise<void>;
  /** Minutes until Ship stops a pod; 0 is never. */
  stopAfter: number;
  /** The setting "Show in Flisk Search" works on this copy of Ship. */
  hasSearch: boolean;
  runs: Record<string, Run>;
  /** Reads what the last deploy of a project said, and follows it while it runs. */
  follow: (p: Project) => void;
  /** Why the last look at a deploy failed, by the deploy's id. */
  trouble: Record<string, Trouble>;
  /** Adds the repository when it is new, starts a deploy and opens it. Fails with a Refusal. */
  deployRepo: (repo: string, target: string, flisk?: string, search?: boolean | 'auto') => Promise<void>;
  deploy: (p: Project) => Promise<void>;
  stop: (p: Project) => Promise<void>;
  remove: (p: Project) => Promise<void>;
  providers: Providers | null;
  loadProviders: () => Promise<Providers>;
  flisk: { available: boolean; projects: FliskProject[] };
  addFlisk: (f: FliskProject) => void;
  link: (p: Project, f: FliskProject) => Promise<void>;
  /** For approvers: how many names wait. null for everyone else, undefined until Ship said which. */
  waiting: number | null | undefined;
  /** Why Ship could not say it. */
  meError: string;
  loadMe: () => Promise<void>;
  setWaiting: (n: number) => void;
}
const Ship = createContext<Shared | null>(null);

const MINUTE = 60_000;
const NO_FLISK = { available: false, projects: [] };

export function ShipProvider({ children }: { children: ReactNode }) {
  const { who } = useSession();
  const [list, setList] = useState<Project[] | null>(null);
  const [error, setError] = useState('');
  const [trouble, setTrouble] = useState<Record<string, Trouble>>({});
  const [stopAfter, setStopAfter] = useState(0);
  const [hasSearch, setHasSearch] = useState(false);
  const [runs, setRuns] = useState<Record<string, Run>>({});
  const [providers, setProviders] = useState<Providers | null>(null);
  const [flisk, setFlisk] = useState<Shared['flisk']>(NO_FLISK);
  const [waiting, setWaiting] = useState<number | null>();
  const [meError, setMeError] = useState('');
  const askedAt = useRef(0);
  // Counts what this page changed itself. An answer that was asked for before a change does not know of it, so it is asked for again.
  const changes = useRef(0);
  const change = useCallback((to: (all: Project[] | null) => Project[] | null) => { changes.current += 1; setList(to); }, []);
  // One look for each deploy that is followed: { run it now, stop it }.
  const looks = useRef(new Map<string, { now: () => void; end: () => void }>());

  const load = useCallback(async () => {
    askedAt.current = Date.now();
    try {
      let said: Awaited<ReturnType<typeof readProjects>>;
      let known: number;
      do { known = changes.current; said = await readProjects(); } while (known !== changes.current);
      setStopAfter(said.stopAfterMinutes);
      setHasSearch(said.hasSearch);
      // Without a status nothing was ever deployed: a refused deploy never started, so it gets no line.
      setList(said.projects.filter((p) => p.status));
      setError('');
    } catch (e) { setList((old) => old ?? []); setError(wordsOf(e)); }
  }, []);

  const followId = useCallback((projectId: string, deployId: string, wasDone: boolean) => {
    if (looks.current.has(deployId)) return;
    const from = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isEnded = false;
    const say = (words: string, isSignedOut = false) => setTrouble((all) => ({ ...all, [deployId]: { words, isSignedOut } }));
    const end = () => { isEnded = true; clearTimeout(timer); looks.current.delete(deployId); };
    const look = async () => {
      clearTimeout(timer);
      // Quick for the first minute, then slower, and rare in a hidden tab or when Ship does not answer.
      const again = (failed: boolean) => { if (!isEnded) timer = setTimeout(() => { void look(); }, document.hidden || failed ? 20_000 : Date.now() - from < MINUTE ? 3000 : 8000); };
      try {
        const run = await readRun(deployId);
        if (isEnded) return;
        setTrouble(({ [deployId]: _, ...others }) => others);
        setRuns((all) => ({ ...all, [projectId]: run }));
        if (!isDone(run.status)) { again(false); return; }
        end();
        if (!wasDone) await load();
      } catch (e) {
        if (isEnded) return;
        const status = e instanceof CallError ? e.status : 0;
        // A server error is not a missing deploy: only 401 and 404 mean that this person may not see it.
        if (status === 401 || status === 404) { end(); say(status === 401 ? 'Sign in again to see this deploy.' : 'This deploy is not on your account.', status === 401); return; }
        say(status ? 'Ship could not read this deploy. Trying again...' : 'Lost the connection. Trying again...');
        again(true);
      }
    };
    looks.current.set(deployId, { now: () => { void look(); }, end });
    void look();
  }, [load]);
  const follow = useCallback((p: Project) => { if (p.deployId) followId(p.id, p.deployId, isDone(p.status)); }, [followId]);

  const loadMe = useCallback(async () => {
    setMeError('');
    try { const me = await readMe(); setWaiting(me.approver ? me.waiting ?? 0 : null); } catch (e) { setMeError(wordsOf(e)); }
  }, []);

  // Everything of the person, once they are known.
  useEffect(() => {
    if (!who) return;
    void load();
    readFlisk().then((f) => setFlisk(f.available ? f : NO_FLISK), () => {});
    void loadMe();
  }, [who, load, loadMe]);

  const isBusy = Boolean(list?.some((p) => p.runningPods || !isDone(p.status)));
  useEffect(() => {
    if (!who) return undefined;
    let timer: ReturnType<typeof setTimeout>;
    const isOld = (age: number) => !document.hidden && Date.now() - askedAt.current >= age;
    const keepFresh = () => { if (isOld(isBusy ? MINUTE : 5 * MINUTE)) void load(); timer = setTimeout(keepFresh, 15_000); };
    timer = setTimeout(keepFresh, 15_000);
    const back = () => {
      if (document.hidden) return;
      for (const l of [...looks.current.values()]) l.now();
      if (isOld(MINUTE)) void load();
    };
    document.addEventListener('visibilitychange', back);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', back); };
  }, [who, isBusy, load]);

  // Every unfinished deploy is followed, also one that a push or another tab started.
  useEffect(() => { for (const p of list ?? []) if (!isDone(p.status)) follow(p); }, [list, follow]);
  useEffect(() => { const all = looks.current; return () => { for (const l of [...all.values()]) l.end(); }; }, []);

  const account = who?.id ?? 0;
  const begin = useCallback(async (p: Pick<Project, 'id' | 'repo' | 'target'>) => {
    const { id: deployId } = await startDeploy(account, p.id);
    forgetRepo();
    // A new deploy starts from nothing: the steps and the error of the last one go.
    change((all) => {
      const old = all?.find((x) => x.id === p.id);
      const next: Project = { search: 'new', provider: null, folder: null, fliskProjectId: null, url: null, domain: null, shortDomain: null, runningPods: 0, maxCost: 0, pod: null, static: false, ...old, ...p, deployId, status: 'queued', sleeping: false, podDatabases: [] };
      return old ? all!.map((x) => (x === old ? next : x)) : [next, ...(all ?? [])];
    });
    go(things.path(p.id));
  }, [account, change]);
  const deployRepo = useCallback(async (repo: string, target: string, picked?: string, search?: boolean | 'auto') => {
    const made = await addProject({ repo, target, flisk_project_id: picked, search });
    await begin({ id: made.id, repo, target });
  }, [begin]);
  const deploy = useCallback((p: Project) => begin({ id: p.id, repo: p.repo, target: p.target }), [begin]);
  const stop = useCallback(async (p: Project) => { await stopProject(p.id); await load(); }, [load]);
  const remove = useCallback(async (p: Project) => { await deleteProject(p.id); change((all) => all?.filter((x) => x.id !== p.id) ?? null); go('/'); }, [change]);
  const loadProviders = useCallback(async () => { const said = await readProviders(); setProviders(said); return said; }, []);
  const addFlisk = useCallback((f: FliskProject) => setFlisk((old) => (old.projects.some((x) => x.id === f.id) ? old : { ...old, projects: [f, ...old.projects] })), []);
  const link = useCallback(async (p: Project, f: FliskProject) => { await linkFlisk(p.id, f.id); change((all) => all?.map((x) => (x.id === p.id ? { ...x, fliskProjectId: f.id } : x)) ?? null); }, [change]);

  const projects = useMemo(() => list?.map((p) => withRun(p, runs[p.id])) ?? null, [list, runs]);
  const value = useMemo(() => ({ projects, error, load, stopAfter, hasSearch, runs, follow, trouble, deployRepo, deploy, stop, remove, providers, loadProviders, flisk, addFlisk, link, waiting, setWaiting, meError, loadMe }),
    [projects, error, load, stopAfter, hasSearch, runs, follow, trouble, deployRepo, deploy, stop, remove, providers, loadProviders, flisk, addFlisk, link, waiting, meError, loadMe]);
  return <Ship value={value}>{children}</Ship>;
}

export function useShip() {
  const shared = useContext(Ship);
  if (!shared) throw new Error('useShip needs ShipProvider around it.');
  return shared;
}

/** What the last deploy of a project said, or undefined until it is read. */
export function useRun(p: Project): Run | undefined {
  const { runs, follow } = useShip();
  const run = runs[p.id];
  const isRead = run?.id === p.deployId;
  useEffect(() => { if (!isRead) follow(p); }, [isRead, follow, p]);
  return isRead ? run : undefined;
}

/** What the kit shows next to the fixed menu: the chosen project with its screens, the projects in search, and Requests for approvers. */
export function useLive(): Live {
  const { projects, waiting } = useShip();
  const { path } = useRoute();
  const about = useAbout(things, projects, path, 'ship');
  return useMemo(() => {
  const live = things.live(projects?.map((p) => menuFace(p)) ?? null, about, { label: 'Your project', placeholder: 'Choose a project' });
  const open = projects?.find((p) => p.id === things.read(about)?.id);
  if (open && live.first) {
    const said = menuSignals(open);
    const rows = { [things.path(open.id)]: said.deploy, [things.path(open.id, 'cost')]: said.cost };
    live.first = live.first.map((section) => ({ ...section, items: section.items.map((item) => ({ ...item, signal: item.to ? rows[item.to] : undefined })) }));
  }
  const failed = projects ? menuAlert(projects) : undefined;
  return {
    ...live,
    scope: live.scope && { ...live.scope, all: { label: 'All projects', to: '/' } },
    alert: failed && { title: failed.title, detail: failed.detail, action: failed.action, to: things.path(failed.id) },
    menu: waiting == null ? undefined : [{ title: 'For Flisk', items: [{ label: 'Name requests', to: '/requests', icon: TagIcon, picture: 'checks', count: waiting }] }],
    find: projects?.map((p) => ({ id: p.id, label: p.repo, group: 'Projects', to: things.path(p.id), icon: FolderIcon })),
  };
  }, [projects, about, waiting]);
}
