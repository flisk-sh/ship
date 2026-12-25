// A database that Ship started is lost with the pod. The way out is the person's own free one (ADR 0042).
import { useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { Link } from '@astryxdesign/core/Link';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { changeSecrets } from './api.ts';
import { Problem } from './parts.tsx';
import { databaseAddress, OWN_DATABASE, type OwnDatabase, type Project } from './words.ts';

function Kind({ kind, p, onSaved }: { kind: OwnDatabase; p: Project; onSaved: () => Promise<void> }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [problem, setProblem] = useState<unknown>(null);
  const [isBusy, setIsBusy] = useState(false);
  const save = async () => {
    const found = databaseAddress(kind, text);
    if (found.error !== undefined) { setError(found.error); return; }
    setProblem(null);
    setIsBusy(true);
    try {
      await changeSecrets(p.id, Object.fromEntries(kind.names.filter((n) => p.podDatabases.includes(n)).map((n) => [n, found.address])));
      setText('');
      await onSaved();
    } catch (e) { setProblem(e); }
    setIsBusy(false);
  };
  return (
    <Collapsible defaultIsOpen={false} trigger={<Text weight="medium">{`Keep it in your own free ${kind.label}`}</Text>}>
      <VStack gap={3}>
        {kind.steps.map((s, i) => <Text key={s.text}>{`${i + 1}. ${s.text}`}{s.link && <> <Link href={s.link.href} isExternalLink>{s.link.label}</Link></>}</Text>)}
        <TextInput label={`${kind.label} address`} type="password" placeholder={`${kind.starts}...`} value={text} width="100%" autoComplete="off" onEnter={() => { void save(); }}
          onChange={(v) => { setText(v); setError(''); }} status={error ? { type: 'error', message: error } : undefined} />
        <Problem of={problem} />
        <HStack><Button label="Save and deploy again" isDisabled={!text.trim()} isLoading={isBusy} onClick={() => { void save(); }} /></HStack>
        <Text type="supporting" color="secondary">The address is stored sealed and never shown again. What is in the app now is not copied.</Text>
      </VStack>
    </Collapsible>
  );
}

export function KeepData({ p, onSaved }: { p: Project; onSaved: () => Promise<void> }) {
  const kinds = OWN_DATABASE.filter((k) => k.names.some((n) => p.podDatabases.includes(n)));
  if (!kinds.length) return null;
  return (
    <Banner status="warning" title="This app's data is lost when it sleeps" description="Or when it is deployed again." collapsible={false}>
      <VStack gap={3} data-testid="keep-data">{kinds.map((k) => <Kind key={k.label} kind={k} p={p} onSaved={onSaved} />)}</VStack>
    </Banner>
  );
}
