// For approvers only: the names people asked for, and the names in use (ADR 0022). The server checks who may see and decide.
import { useState } from 'react';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Link } from '@astryxdesign/core/Link';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Page } from '../../kit/Page.tsx';
import { Failed, LoadingRows, Missing } from '../../kit/states.tsx';
import { decideName, type Decision, type NameRequest, type Requests as All } from '../api.ts';
import { Problem, useAsked } from '../parts.tsx';
import { useShip } from '../ship.tsx';

const DONE: Record<Decision, string> = { approve: 'approved, it works now.', refuse: 'refused.', takeback: 'stops in 30 days.', block: 'stopped.' };

function One({ of: x, isWaiting, onDecided }: { of: NameRequest; isWaiting: boolean; onDecided: (words: string) => Promise<void> }) {
  const [reason, setReason] = useState('');
  const [isMissing, setIsMissing] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const [isSure, setIsSure] = useState(false);
  const decide = async (action: Decision) => {
    setProblem(null);
    try { await decideName(x.id, action, reason); await onDecided(`${x.name}.flisk.sh: ${DONE[action]}`); } catch (e) { setProblem(e); }
    setIsSure(false);
  };
  // Everything but a yes needs a reason, which the person sees.
  const withReason = (then: () => void | Promise<void>) => async () => { if (reason.trim()) await then(); else setIsMissing(true); };
  return (
    <Card padding={4} width="100%">
      <VStack gap={3}>
        <VStack gap={1}>
          <Text weight="semibold" wordBreak="break-word">{x.name}.flisk.sh</Text>
          <Text type="supporting" color="secondary" wordBreak="break-word">{`${x.login} for ${x.repo}${x.ownRepo ? '' : ' (not their own repository)'}${x.replaces ? `, instead of ${x.replaces}` : ''}`}</Text>
          {x.others.length > 0 && <Text type="supporting" color="secondary">{`Also has: ${x.others.join(', ')}`}</Text>}
          {x.until && <Text type="supporting" color="secondary">{`Taken back on ${new Date(x.until).toLocaleDateString()}: ${x.reason ?? ''}`}</Text>}
          {x.long && <Text><Link href={x.long} isExternalLink>Look at the app</Link></Text>}
        </VStack>
        {x.clash && <Banner status="warning" title="Flisk now has a project or site with this name." />}
        <TextInput label={`Reason for ${x.name}`} description="The person sees it" value={reason} width="100%" onChange={(v) => { setReason(v.slice(0, 300)); setIsMissing(false); }} status={isMissing ? { type: 'error', message: 'Write a reason first' } : undefined} />
        <Problem of={problem} />
        <HStack gap={2} wrap="wrap">
          {isWaiting ? (
            <><Button variant="primary" label="Approve" aria-label={`Approve ${x.name}`} clickAction={() => decide('approve')} /><Button label="Refuse" aria-label={`Refuse ${x.name}`} clickAction={withReason(() => decide('refuse'))} /></>
          ) : (
            <>{!x.until && <Button label="Take back in 30 days" clickAction={withReason(() => decide('takeback'))} />}<Button variant="destructive" label="Stop now" aria-label={`Stop ${x.name} now`} clickAction={withReason(() => setIsSure(true))} /></>
          )}
        </HStack>
        <AlertDialog isOpen={isSure} onOpenChange={setIsSure} title={`Stop ${x.name}.flisk.sh now?`} description="Nobody can have this name again." cancelLabel="Keep it" actionLabel="Stop now" onAction={() => decide('block')} />
      </VStack>
    </Card>
  );
}

function List() {
  const { load: loadProjects, setWaiting } = useShip();
  const { data, error, load } = useAsked<All>('/api/requests');
  const [said, setSaid] = useState('');
  if (!data) return error ? <Failed message={error} onRetry={() => { void load(); }} /> : <LoadingRows label="Loading the requests" />;
  const decided = (isWaiting: boolean) => async (words: string) => { if (isWaiting) setWaiting(data.waiting.length - 1); setSaid(words); await load(); await loadProjects(); };
  return (
    <VStack gap={6}>
      {said && <Banner status="success" title={said} />}
      {!data.fliskKnown && <Banner status="warning" title="GitHub did not answer, so clashes with Flisk projects may be missing here." />}
      {data.waiting.length ? data.waiting.map((x) => <One key={x.id} of={x} isWaiting onDecided={decided(true)} />) : <Text color="secondary">Nothing is waiting.</Text>}
      {data.names.length > 0 && <Heading level={2}>Names in use</Heading>}
      {[...data.names].sort((a, b) => Number(b.clash) - Number(a.clash)).map((x) => <One key={x.id} of={x} isWaiting={false} onDecided={decided(false)} />)}
    </VStack>
  );
}

export default function Requests() {
  const { waiting, meError, loadMe } = useShip();
  // Whoever is not an approver gets the page of an address that does not exist, as the server answers them.
  if (waiting === null) return <Missing />;
  if (waiting === undefined) return <Page title="Name requests">{meError ? <Failed message={meError} onRetry={() => { void loadMe(); }} /> : <LoadingRows label="Loading" />}</Page>;
  return <Page title="Name requests" about="Short links that people asked for, <name>.flisk.sh." width="text"><List /></Page>;
}
