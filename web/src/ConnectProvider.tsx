// The person's own providers (ADR 0010). A key typed here goes to Fleet, which seals it; it is never shown again.
import { useEffect, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { Link } from '@astryxdesign/core/Link';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { wordsOf } from '../kit/session.tsx';
import { Failed, LoadingRows } from '../kit/states.tsx';
import { connectProvider, disconnectProvider, type Provider, type Providers } from './api.ts';
import { Problem } from './parts.tsx';
import { useShip } from './ship.tsx';

/** The provider Ship's build steps were tried on (ADR 0010), so the one a new person is pointed to. */
export const FIRST = 'upstash';

/** `onConnected` gets the new list. A key that is refused can be tried again, with what else was typed still there. */
function KeyForm({ of: v, button, isPrimary, onConnected }: { of: Provider; button: string; isPrimary: boolean; onConnected: () => Promise<void> }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<unknown>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isReady = v.fields.every((f) => f.optional || values[f.id]?.trim());
  const connect = async () => {
    if (!isReady || isBusy) return;
    setIsBusy(true);
    setProblem(null);
    try { await connectProvider(v.id, values); setValues({}); await onConnected(); } catch (e) {
      setProblem(e);
      setValues((old) => Object.fromEntries(v.fields.filter((f) => !f.secret).map((f) => [f.id, old[f.id] ?? ''])));
    }
    setIsBusy(false);
  };
  return (
    <VStack gap={3}>
      {v.fields.map((f) => (
        <TextInput key={f.id} label={`${v.label} ${f.label}`} type={f.secret ? 'password' : 'text'} value={values[f.id] ?? ''} isOptional={f.optional} width="100%" autoComplete="off"
          autoCapitalize="none" hasAutoCorrect={false} hasSpellCheck={false} onChange={(text) => setValues((old) => ({ ...old, [f.id]: text }))} onEnter={() => { void connect(); }} />
      ))}
      <Problem of={problem} />
      <HStack><Button label={button} aria-label={`${button}: ${v.label}`} variant={isPrimary ? 'primary' : 'secondary'} isDisabled={!isReady} isLoading={isBusy} onClick={() => { void connect(); }} /></HStack>
    </VStack>
  );
}

function One({ of: v, button, onChanged }: { of: Provider; button: string; onChanged: (isConnected: boolean) => Promise<void> }) {
  const [problem, setProblem] = useState<unknown>(null);
  const state = v.connected ? (v.whyNot ? `Not used: it ${v.whyNot}` : v.hint ? `The key ends ${v.hint}` : '') : v.whyNot ? `Ship cannot use it: it ${v.whyNot}` : '';
  const leave = async () => { try { setProblem(null); await disconnectProvider(v.id); await onChanged(false); } catch (e) { setProblem(e); } };
  return (
    <Card padding={4} width="100%">
      <VStack gap={3}>
        <VStack gap={1}>
          <HStack gap={2} vAlign="center" wrap="wrap"><Text weight="semibold">{v.label}</Text>{v.connected && <Badge variant="success" label="Connected" />}</HStack>
          <Text type="supporting" color="secondary">{v.credit}</Text>
          {state && <Text type="supporting" color="secondary">{state}</Text>}
        </VStack>
        <Problem of={problem} />
        {v.connected && <HStack><Button size="sm" label="Disconnect" aria-label={`Disconnect ${v.label}`} clickAction={leave} /></HStack>}
        {!v.connected && !v.whyNot && (
          <>
            <KeyForm of={v} button={button} isPrimary={false} onConnected={() => onChanged(true)} />
            {v.keyPage && <Text type="supporting"><Link href={v.keyPage} isExternalLink>Get a key</Link></Text>}
          </>
        )}
      </VStack>
    </Card>
  );
}

/** Nothing is connected that Ship can use: one recommended provider with the steps, the rest folded away. */
function First({ all, button, onChanged }: { all: Provider[]; button: string; onChanged: (isConnected: boolean) => Promise<void> }) {
  const first = all.find((v) => v.id === FIRST && !v.connected && !v.whyNot);
  const rest = all.filter((v) => v !== first).map((v) => <One key={v.id} of={v} button={button} onChanged={onChanged} />);
  return (
    <VStack gap={4}>
      <VStack gap={1}>
        <Heading level={2}>Connect a free provider</Heading>
        <Text color="secondary">Your app runs on a small machine from a provider, on your own free account there. You connect it once.</Text>
      </VStack>
      {first ? (
        <>
          <Card padding={5} width="100%">
            <VStack gap={4} data-testid="first-provider">
              <VStack gap={1}>
                <HStack gap={2} vAlign="center" wrap="wrap"><Text weight="semibold" size="lg">{first.label}</Text><Badge variant="success" label="Recommended" /></HStack>
                <Text color="secondary">{first.credit}</Text>
              </VStack>
              <VStack gap={1}>
                <Text>1. Open <Link href={first.keyPage} isExternalLink>{first.label}</Link> and sign up</Text>
                <Text>2. Create a Box API key there: open Box, then Settings, then Box API Keys</Text>
                <Text>3. Paste it here</Text>
              </VStack>
              <KeyForm of={first} button={button} isPrimary onConnected={() => onChanged(true)} />
              <Text type="supporting" color="secondary">The key is stored sealed and never shown again.</Text>
            </VStack>
          </Card>
          <Collapsible defaultIsOpen={false} trigger={<Text weight="medium">Use another provider</Text>}><VStack gap={3}>{rest}</VStack></Collapsible>
        </>
      ) : <VStack gap={3}>{rest}</VStack>}
    </VStack>
  );
}

/** All providers of the person. With `onReady` a deploy waits for one: connecting it goes on with the deploy. */
export function ConnectProvider({ why, onReady }: { why?: string; onReady?: () => Promise<void> }) {
  const { providers, loadProviders } = useShip();
  const [error, setError] = useState('');
  const load = async () => { try { setError(''); return await loadProviders(); } catch (e) { setError(wordsOf(e)); return null; } };
  useEffect(() => { loadProviders().catch((e: unknown) => setError(wordsOf(e))); }, [loadProviders]);
  if (!providers) return error ? <Failed message={error} onRetry={() => { void load(); }} /> : <LoadingRows rows={3} label="Loading your providers" />;
  // Only a key that was just connected goes on with a deploy that waits. Disconnecting one never starts anything.
  const changed = async (isConnected: boolean) => { const said: Providers | null = await load(); if (isConnected && said?.order.length) await onReady?.(); };
  const button = onReady ? 'Connect and deploy' : 'Connect';
  const names = providers.order.map((id) => providers.providers.find((v) => v.id === id)?.label ?? id);
  return (
    <VStack gap={5}>
      {why && <Banner status="info" title={why} />}
      {error && <Banner status="warning" title={error} />}
      {names.length && !onReady ? (
        <>
          <Text color="secondary">Ship only starts pods on providers you connected that are free and can give a public link. It tries them in this order: {names.join(', ')}.</Text>
          <VStack gap={3}>{providers.providers.map((v) => <One key={v.id} of={v} button={button} onChanged={changed} />)}</VStack>
        </>
      ) : <First all={providers.providers} button={button} onChanged={changed} />}
    </VStack>
  );
}
