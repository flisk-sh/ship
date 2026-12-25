// The pod behind a project, what it can have cost, and which provider the next deploy starts on.
import { useEffect, useState } from 'react';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { Selector } from '@astryxdesign/core/Selector';
import { VStack } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { Page } from '../../kit/Page.tsx';
import { chooseProvider } from '../api.ts';
import { Problem } from '../parts.tsx';
import { projectScreen, trailOf } from '../ProjectScreen.tsx';
import { useShip } from '../ship.tsx';
import { minutes, money, providerName, stateOf, type Project } from '../words.ts';

const AUTOMATIC = 'automatic';

function Pick({ p }: { p: Project }) {
  const { providers, loadProviders, load } = useShip();
  const [said, setSaid] = useState('');
  const [problem, setProblem] = useState<unknown>(null);
  useEffect(() => { loadProviders().catch(setProblem); }, [loadProviders]);
  if (!providers) return <Problem of={problem} />;
  const mine = providers.providers.filter((v) => v.connected && !v.whyNot);
  const choose = async (id: string | null) => {
    setProblem(null);
    try { await chooseProvider(p.id, !id || id === AUTOMATIC ? null : id); await load(); setSaid('Saved. It counts from the next deploy.'); } catch (e) { setProblem(e); }
  };
  return (
    <VStack gap={2}>
      <Selector label="Provider for the next deploy" width="100%" value={p.provider ?? AUTOMATIC} changeAction={choose}
        options={[{ value: AUTOMATIC, label: 'Automatic (free ones first)' }, ...mine.map((v) => ({ value: v.id, label: v.label }))]} />
      {said && <Text role="status" color="secondary">{said}</Text>}
      <Problem of={problem} />
    </VStack>
  );
}

function One({ one: p }: { one: Project }) {
  const { stopAfter } = useShip();
  const { pod } = p;
  const rows: [string, string][] = [['Status', stateOf(p).word], ['Runs on', p.static ? 'Ship (static files)' : p.target === 'sevalla' ? 'Your Sevalla account' : 'Fleet pod']];
  if (pod) {
    rows.push(['Provider', providerName(pod.provider)], ['Size', `${pod.cpu} vCPU, ${pod.ram} GB`], ['Pod', pod.id], ['List price', pod.pricePerHour == null ? 'unknown' : `$${pod.pricePerHour} an hour`],
      ['Started', new Date(pod.started).toLocaleString()], pod.stopped ? ['Stopped', new Date(pod.stopped).toLocaleString()] : ['Up for', `${minutes(Date.parse(pod.started), Date.now())} min`]);
    if (pod.stopsAt) rows.push(['Stops by itself', new Date(pod.stopsAt).toLocaleTimeString()]);
  }
  rows.push(['Cost so far', p.static ? '$0.00' : p.target === 'sevalla' ? 'Sevalla bills it, about $10 a month' : `at most ${money(p.maxCost)}`]);
  return (
    <Page title="Pod and cost" trail={trailOf(p)} width="text">
      <VStack gap={6}>
        <MetadataList>{rows.map(([label, words]) => <MetadataListItem key={label} label={label}><Text wordBreak="break-word">{words}</Text></MetadataListItem>)}</MetadataList>
        {p.target === 'fleet' && !p.static && (
          <Text color="secondary">Cost is the list price for the whole time the pod was up, on your own provider key. Upstash bills only while the CPU works and has a free tier, so you pay this much or less.{stopAfter ? ` Ship stops every pod ${stopAfter} minutes after its deploy.` : ''}</Text>
        )}
        {p.target === 'fleet' && !p.static && <Pick p={p} />}
      </VStack>
    </Page>
  );
}

export default projectScreen('Pod and cost', One);
