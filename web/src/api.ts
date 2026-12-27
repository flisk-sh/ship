// The calls to Ship's own API. The routes and their rules are in ../../src/index.js.
import { call, CallError } from '../kit/session.tsx';
import type { FliskProject, Project, Run } from './words.ts';

export interface Provider { id: string; label: string; credit: string; keyPage?: string; connected: boolean; hint?: string; whyNot?: string | null; fields: { id: string; label: string; secret?: boolean; optional?: boolean }[] }
export interface Providers { /** The ones Ship can use, in the order it tries them. */ order: string[]; providers: Provider[] }
export interface ShortName {
  short: string | null; shortDomain: string | null; taken: string | null; suggestions: string[];
  leaving: { until: string; reason: string; offer: string } | null; request: { name: string; state: 'waiting' | 'refused' | 'blocked'; reason: string | null } | null;
}
export interface NameRequest { id: string; name: string; login: string; repo: string; ownRepo: boolean; replaces: string | null; long: string | null; others: string[]; clash: boolean; until: string | null; reason: string | null }
export interface Requests { fliskKnown: boolean; waiting: NameRequest[]; names: NameRequest[] }
export type Decision = 'approve' | 'refuse' | 'takeback' | 'block';

/** A refusal with everything Ship said: where to pick repositories, or names that are free. The kit's `call` keeps only the words. */
export class Refusal extends CallError {
  constructor(message: string, status: number, needs: string | undefined, readonly install = '', readonly suggestions: string[] = []) { super(message, status, needs); }
}
async function send<T>(account: number, path: string, method: string, body: unknown): Promise<T> {
  const res = await fetch(path, { method, headers: { 'content-type': 'application/json', 'x-flisk-account': String(account) }, body: JSON.stringify(body) })
    .catch(() => { throw new CallError('Could not reach Ship. Check your connection and try again.'); });
  const said = await res.json().catch(() => ({})) as T & { error?: string; needs?: string; install?: string; suggestions?: string[] };
  // An old tab, after a switch of accounts: the kit's own call meets the same answer and puts its notice over the page.
  if (said.needs === 'reload') await call('/api/me').catch(() => {});
  if (!res.ok) throw new Refusal(said.error || `Ship answered ${res.status}. Try again.`, res.status, said.needs, said.install, said.suggestions);
  return said;
}
export const startDeploy = (account: number, id: string) => send<{ id: string }>(account, `/api/projects/${id}/deploy`, 'POST', {});
export const askName = (account: number, id: string, name: string | null) => send<ShortName>(account, `/api/projects/${id}/short`, 'PUT', { name });

export const readMe = () => call<{ login: string; approver?: boolean; waiting?: number }>('/api/me');
export const readProjects = () => call<{ stopAfterMinutes: number; hasSearch: boolean; projects: Project[] }>('/api/projects');
export const readRun = (id: string) => call<Run>(`/api/deployments/${id}`);
export const addProject = (body: { repo: string; target: string; flisk_project_id?: string; search?: boolean | 'auto' }) => call<{ id: string }>('/api/projects', { method: 'POST', body });
export const stopProject = (id: string) => call(`/api/projects/${id}/stop`, { method: 'POST', body: {} });
export const deleteProject = (id: string) => call(`/api/projects/${id}`, { method: 'DELETE' });
export const chooseProvider = (id: string, provider: string | null) => call(`/api/projects/${id}/provider`, { method: 'PUT', body: { provider } });
export const chooseFolder = (id: string, folder: string) => call(`/api/projects/${id}/folder`, { method: 'PUT', body: { folder } });
export const showInSearch = (id: string, on: boolean) => call(`/api/projects/${id}/search`, { method: 'PUT', body: { on } });
/** All apps from before that setting at once. */
export const showAllInSearch = (on: boolean) => call<{ changed: number }>('/api/search', { method: 'PUT', body: { on } });

export const readProviders = () => call<Providers>('/api/providers');
export const connectProvider = (id: string, fields: Record<string, string>) => call(`/api/providers/${id}`, { method: 'PUT', body: fields });
export const disconnectProvider = (id: string) => call(`/api/providers/${id}`, { method: 'DELETE' });
export const readKeys = () => call<{ sevalla?: boolean }>('/api/keys');
export const saveSevallaKey = (key: string) => call('/api/keys/sevalla', { method: 'PUT', body: { key } });

export const readFlisk = () => call<{ available: boolean; projects: FliskProject[] }>('/api/flisk-projects');
export const saveFlisk = (repo: string) => call<{ added: boolean; project: FliskProject }>('/api/flisk-projects', { method: 'POST', body: { repo } });
export const linkFlisk = (id: string, flisk: string) => call(`/api/projects/${id}/flisk-project`, { method: 'PUT', body: { id: flisk } });

export const changeSecrets = (id: string, values: Record<string, string | null>) => call<{ secrets: { name: string }[] }>(`/api/projects/${id}/secrets`, { method: 'PUT', body: values });
export const cancelName = (id: string) => call<ShortName>(`/api/projects/${id}/short`, { method: 'DELETE' });
export const decideName = (id: string, action: Decision, reason: string) => call(`/api/requests/${id}`, { method: 'POST', body: { action, reason } });
