// Small parts that several screens use.
import { useCallback, useEffect, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { call, CallError, useSession, wordsOf } from '../kit/session.tsx';
import { Refusal } from './api.ts';
import { cameAs, keepRepo, keptRepo, signInUrl } from './arrive.ts';

/** Reads one address of Ship's API when the screen opens. `set` puts in what a change answered. */
export function useAsked<T>(path: string) {
  const [data, set] = useState<T | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => { try { set(await call<T>(path)); setError(''); } catch (e) { setError(wordsOf(e)); } }, [path]);
  useEffect(() => { void load(); }, [load]);
  return { data, set, error, load };
}

/** Why a press did not work. `repo` is kept while the person is on GitHub's page to let Ship read it. */
export function Problem({ of, repo = '' }: { of: unknown; repo?: string }) {
  const { who } = useSession();
  if (!of) return null;
  const install = of instanceof Refusal && /^https:\/\/github\.com\/apps\//.test(of.install) ? of.install : '';
  const isOut = of instanceof CallError && of.status === 401;
  const here = location.pathname;
  return (
    <Banner status="error" title={isOut ? 'Your sign-in ended' : wordsOf(of)} description={isOut ? 'Sign in again to go on.' : undefined} endContent={
      isOut ? <Button size="sm" label="Sign in" href={signInUrl(here)} onClick={() => keepRepo(repo, who?.login)} />
        : install ? <Button size="sm" label="Pick repositories" href={install} onClick={() => keepRepo(repo, who?.login)} /> : undefined} />
  );
}

/** Another Flisk page named an account, and Ship is signed in as somebody else. Nothing switches without a press. */
export function OtherAccount() {
  const { who } = useSession();
  const wanted = cameAs();
  if (!who || !wanted || wanted.toLowerCase() === who.login.toLowerCase()) return null;
  // The repo in this link was for the other account, so it goes along with the switch.
  const takeAlong = () => { const repo = keptRepo(who.login); if (repo) keepRepo(repo); };
  return (
    <Banner status="info" title={`You came here as ${wanted}. Ship is signed in as ${who.login}.`}
      endContent={<Button size="sm" label={`Continue as ${wanted}`} href={signInUrl(location.pathname)} onClick={takeAlong} />} />
  );
}
