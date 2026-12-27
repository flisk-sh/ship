// The long link that Ship made, and the short one, <name>.flisk.sh: the person asks for a name and an approver at Flisk decides (ADR 0022).
import { useState } from 'react';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { InputGroup, InputGroupText } from '@astryxdesign/core/InputGroup';
import { Link } from '@astryxdesign/core/Link';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Page } from '../../kit/Page.tsx';
import { useSession } from '../../kit/session.tsx';
import { Failed, LoadingRows } from '../../kit/states.tsx';
import { askName, cancelName, Refusal, type ShortName } from '../api.ts';
import { InSearch } from '../InSearch.tsx';
import { Problem, useAsked } from '../parts.tsx';
import { projectScreen, trailOf } from '../ProjectScreen.tsx';
import { useShip } from '../ship.tsx';
import { bare, deployButton, type Project } from '../words.ts';

const Address = ({ url }: { url: string }) => <Text wordBreak="break-word"><Link href={url} isExternalLink>{bare(url)}</Link></Text>;

function Short({ p, first, onChanged }: { p: Project; first: ShortName; onChanged: (d: ShortName) => void }) {
  const { who } = useSession();
  const { load } = useShip();
  const d = first;
  const isWaiting = d.request?.state === 'waiting';
  const no = d.request && !isWaiting ? d.request : null;
  const [name, setName] = useState(d.short ? '' : d.suggestions[0] ?? '');
  const [free, setFree] = useState(d.short ? [] : d.suggestions.slice(1));
  const [said, setSaid] = useState(!d.short && d.taken ? `${d.taken} is taken.` : '');
  const [problem, setProblem] = useState<unknown>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isSure, setIsSure] = useState(false);
  const change = async (send: () => Promise<ShortName>, words: (next: ShortName) => string) => {
    if (isBusy) return;
    setIsBusy(true);
    setProblem(null);
    setSaid('');
    try {
      const next = await send();
      onChanged(next);
      setName('');
      setFree([]);
      setSaid(words(next));
      if (next.short !== d.short) await load();
    } catch (e) { setProblem(e); if (e instanceof Refusal) setFree(e.suggestions); }
    setIsBusy(false);
    setIsSure(false);
  };
  const ask = (wanted: string) => change(() => askName(who?.id ?? 0, p.id, wanted.trim().toLowerCase()), (next) => (next.request?.state === 'waiting' ? 'Request sent.' : 'It works now.'));
  return (
    <VStack gap={4}>
      <Heading level={2}>Short link</Heading>
      {d.shortDomain && <Address url={d.shortDomain} />}
      {d.leaving && (
        <Banner status="warning" title={`Flisk takes this name back on ${new Date(d.leaving.until).toLocaleDateString()}`} description={d.leaving.reason}
          endContent={<Button size="sm" label={`Use ${d.leaving.offer} now`} isLoading={isBusy} onClick={() => { void ask(d.leaving!.offer); }} />} />
      )}
      {isWaiting && d.request && (
        <VStack gap={3}>
          <Text>{`You asked for ${d.request.name}.flisk.sh. It works once Flisk approves it.`}</Text>
          <HStack><Button label="Cancel request" isLoading={isBusy} onClick={() => { void change(() => cancelName(p.id), () => 'Request cancelled.'); }} /></HStack>
        </VStack>
      )}
      {no && <Text>{`${no.name} ${no.state === 'blocked' ? 'was taken back' : 'was refused'}: ${no.reason ?? ''}`}</Text>}
      {!isWaiting && (
        <InputGroup label="Short name">
          <TextInput label="Short name" isLabelHidden placeholder="my-app" value={name} onChange={setName} width="100%" autoComplete="off" autoCapitalize="none" hasAutoCorrect={false} hasSpellCheck={false} onEnter={() => { if (name.trim()) void ask(name); }} />
          <InputGroupText>.flisk.sh</InputGroupText>
          <Button variant="primary" label={d.short ? 'Request a new name' : 'Request'} isDisabled={!name.trim()} isLoading={isBusy} onClick={() => { void ask(name); }} />
        </InputGroup>
      )}
      {said && <Text role="status">{said}</Text>}
      <Problem of={problem} />
      {!isWaiting && free.length > 0 && (
        <VStack gap={2}>
          <Text color="secondary">Free names</Text>
          <HStack gap={2} wrap="wrap">{free.map((n) => <Button key={n} size="sm" label={n} onClick={() => setName(n)} />)}</HStack>
        </VStack>
      )}
      {!isWaiting && <Text type="supporting" color="secondary">Flisk checks every request. It can take a name back with 30 days notice if it needs it, and at once if the site misleads people.</Text>}
      {d.short && <HStack><Button variant="ghost" label="Remove short link" onClick={() => setIsSure(true)} /></HStack>}
      <AlertDialog isOpen={isSure} onOpenChange={(o) => { if (!isBusy) setIsSure(o); }} title={`Remove ${d.short}.flisk.sh?`} cancelLabel="Keep it" actionLabel="Remove" isActionLoading={isBusy}
        description="It stops at once. For 30 days only you can have it back." onAction={() => change(() => askName(who?.id ?? 0, p.id, null), () => 'Removed.')} />
    </VStack>
  );
}

function One({ one: p }: { one: Project }) {
  const { data, set, error, load } = useAsked<ShortName>(`/api/projects/${p.id}/short`);
  const long = p.domain || p.url;
  return (
    <Page title="Links" trail={trailOf(p)} about="Anyone with a link can open the site." width="text">
      <VStack gap={8}>
        {data ? <Short p={p} first={data} onChanged={set} /> : error ? <Failed message={error} onRetry={() => { void load(); }} /> : <LoadingRows rows={3} label="Loading the short link" />}
        <VStack gap={2}>
          <Heading level={2}>Long link</Heading>
          {long ? <Address url={long} /> : <Text color="secondary">The long link appears here once the site is live.</Text>}
          {long && <Text type="supporting" color="secondary">Ship made this one. It always works.</Text>}
        </VStack>
        {p.target === 'sevalla' && p.url && p.url !== long && <VStack gap={2}><Heading level={2}>On Sevalla</Heading><Address url={p.url} /></VStack>}
        <InSearch p={p} />
        <VStack gap={2}>
          <Heading level={2}>Deploy button</Heading>
          <Text color="secondary">Put this in the README. Anyone who presses it gets their own copy of the app online, on their own free account. They need no right to the repo.</Text>
          <CodeBlock code={deployButton(p.repo)} width="100%" isWrapped size="sm" hasLanguageLabel={false} />
        </VStack>
      </VStack>
    </Page>
  );
}

export default projectScreen('Links', One);
