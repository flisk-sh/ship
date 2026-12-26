// A press on Deploy, wherever it is: a missing provider is asked for on the spot, and connecting it goes on with the same press (ADR 0029).
import { useState } from 'react';
import { CallError } from '../kit/session.tsx';
import { ConnectProvider } from './ConnectProvider.tsx';
import { Problem } from './parts.tsx';

const ASK = 'One step first: connect a free provider. Your app runs there.';

export function useDeploying(deploy: () => Promise<void>) {
  const [problem, setProblem] = useState<unknown>(null);
  const [why, setWhy] = useState('');
  const press = async () => {
    setProblem(null);
    try { await deploy(); setWhy(''); } catch (e) {
      if (e instanceof CallError && e.needs === 'provider') setWhy(e.status ? e.message : ASK);
      else { setWhy(''); setProblem(e); }
    }
  };
  return { press, why, problem };
}
/** Thrown before Ship is asked, when the list of providers is empty already. */
export const needsProvider = () => new CallError(ASK, 0, 'provider');

export function Asked({ of: { press, why, problem }, repo }: { of: ReturnType<typeof useDeploying>; repo: string }) {
  if (why) return <ConnectProvider why={why} onReady={press} />;
  return <Problem of={problem} repo={repo} />;
}
