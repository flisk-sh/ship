// A press on Deploy, wherever it is: a missing provider is asked for on the spot, and connecting it goes on with the same press (ADR 0029).
import { useState } from 'react';
import { CallError } from '../kit/session.tsx';
import { ConnectProvider } from './ConnectProvider.tsx';
import { Problem } from './parts.tsx';

export function useDeploying(deploy: () => Promise<void>) {
  const [problem, setProblem] = useState<unknown>(null);
  const [why, setWhy] = useState('');
  const press = async () => {
    setProblem(null);
    try { await deploy(); setWhy(''); } catch (e) {
      if (e instanceof CallError && e.needs === 'provider') setWhy(e.message.charAt(0).toUpperCase() + e.message.slice(1));
      else { setWhy(''); setProblem(e); }
    }
  };
  return { press, why, problem };
}

export function Asked({ of: { press, why, problem }, repo }: { of: ReturnType<typeof useDeploying>; repo: string }) {
  if (why) return <ConnectProvider why={why} onReady={press} />;
  return <Problem of={problem} repo={repo} />;
}
