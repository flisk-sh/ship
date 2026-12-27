// "Show in Flisk Search" (ADR 0057): if people can find an app by searching, or only with its link.
import { useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading } from '@astryxdesign/core/Text';
import { Switch } from '@astryxdesign/core/Switch';
import { showAllInSearch, showInSearch } from './api.ts';
import { Problem } from './parts.tsx';
import { useShip } from './ship.tsx';
import type { Project } from './words.ts';

export const IN_SEARCH = 'People can find this app by searching. Off: only people with the link.';
// The Worker says it in the page: this copy of Ship may also read private repositories (ADR 0045).
export const hasPrivate = document.documentElement.dataset.private === 'yes';

/** The switch of one app. */
export function InSearch({ p }: { p: Project }) {
  const { load, hasSearch } = useShip();
  const [problem, setProblem] = useState<unknown>(null);
  // Until the first deploy has started nobody has decided, and Ship will.
  if (!hasSearch || p.search === 'new') return null;
  const isWoken = !p.static && p.target !== 'sevalla';
  const change = async (on: boolean) => {
    setProblem(null);
    try { await showInSearch(p.id, on); await load(); } catch (e) { setProblem(e); }
  };
  return (
    <VStack gap={2}>
      <Heading level={2}>Search</Heading>
      <Switch label="Show in Flisk Search" value={p.search === 'on'} changeAction={change}
        description={`${IN_SEARCH}${isWoken ? ' A visitor who opens it while it sleeps wakes it on your provider.' : ''}`} />
      <Problem of={problem} />
    </VStack>
  );
}

/** Apps whose person never saw the switch are out: older ones, and those that an agent or a button in a README deployed. This asks about all of them once. */
export function AddMyApps() {
  const { projects, load, hasSearch } = useShip();
  const [problem, setProblem] = useState<unknown>(null);
  const old = projects?.filter((p) => p.search === null) ?? [];
  if (!hasSearch || !old.length) return null;
  const answer = async (on: boolean) => {
    setProblem(null);
    try { await showAllInSearch(on); await load(); } catch (e) { setProblem(e); }
  };
  return (
    <VStack gap={2}>
      <Banner status="info" title="Show your apps in Flisk Search?"
        description={`${old.length === 1 ? `${old[0]!.repo} is` : `${old.length} of your apps are`} not in it now. Add ${old.length === 1 ? 'it' : 'them'}, and people find ${old.length === 1 ? 'it' : 'them'} by searching. You can change it for each app under Links.`}
        endContent={<HStack gap={2} wrap="wrap"><Button size="sm" variant="primary" label="Add my apps to Search" clickAction={() => answer(true)} /><Button size="sm" label="Keep them out" clickAction={() => answer(false)} /></HStack>} />
      <Problem of={problem} />
    </VStack>
  );
}
