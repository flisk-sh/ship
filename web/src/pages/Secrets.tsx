// Environment values for the app, such as an API key. Only names come back from Ship. They reach the app on the next deploy.
import { useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { List, ListItem } from '@astryxdesign/core/List';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Page } from '../../kit/Page.tsx';
import { Failed, LoadingRows } from '../../kit/states.tsx';
import { changeSecrets } from '../api.ts';
import { Asked, useDeploying } from '../Deploying.tsx';
import { Problem, useAsked } from '../parts.tsx';
import { projectScreen, trailOf } from '../ProjectScreen.tsx';
import { useShip } from '../ship.tsx';
import { isDone, type Project } from '../words.ts';

const NAME = /^[A-Z_][A-Z0-9_]{0,63}$/;

function One({ one: p }: { one: Project }) {
  const { deploy } = useShip();
  const deploying = useDeploying(() => deploy(p));
  const { data, set, error, load } = useAsked<{ secrets: { name: string }[] }>(`/api/projects/${p.id}/secrets`);
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [badName, setBadName] = useState('');
  const [said, setSaid] = useState('');
  const [problem, setProblem] = useState<unknown>(null);
  const [isBusy, setIsBusy] = useState(false);
  const change = async (values: Record<string, string | null>, words: string) => {
    setProblem(null);
    setSaid('');
    try { set(await changeSecrets(p.id, values)); setSaid(words); return true; } catch (e) { setProblem(e); return false; }
  };
  const save = async () => {
    if (isBusy || !value) return;
    const wanted = name.trim();
    if (!NAME.test(wanted)) { setBadName('Capital letters, digits and _'); return; }
    setIsBusy(true);
    // The value leaves the page whatever Ship answers.
    setValue('');
    if (await change({ [wanted]: value }, `Saved ${wanted}. Deploy again to use it.`)) setName('');
    setIsBusy(false);
  };
  return (
    <Page title="Secrets" trail={trailOf(p)} about="Values for the app, such as an API key. They are stored sealed, never shown again, and reach the app on the next deploy." width="text">
      <VStack gap={8}>
        {data ? (
          data.secrets.length ? (
            <List hasDividers edge="flush" header={<Heading level={2}>Saved</Heading>}>
              {data.secrets.map((s) => (
                <ListItem key={s.name} label={<Text weight="semibold" wordBreak="break-word">{s.name}</Text>} endContent={<Button size="sm" label="Remove" aria-label={`Remove ${s.name}`} clickAction={async () => { await change({ [s.name]: null }, `Removed ${s.name}. Deploy again to use the change.`); }} />} />
              ))}
            </List>
          ) : <Text color="secondary">No secrets yet.</Text>
        ) : error ? <Failed message={error} onRetry={() => { void load(); }} /> : <LoadingRows rows={2} label="Loading the names" />}
        <VStack gap={3}>
          <Heading level={2}>Add a secret</Heading>
          <TextInput label="Secret name" placeholder="GITHUB_TOKEN" value={name} width="100%" autoComplete="off" autoCapitalize="characters" hasAutoCorrect={false} hasSpellCheck={false}
            onChange={(v) => { setName(v); setBadName(''); }} status={badName ? { type: 'error', message: badName } : undefined} />
          <TextInput label="Secret value" type="password" value={value} width="100%" autoComplete="off" onChange={setValue} onEnter={() => { void save(); }} />
          <HStack gap={2} wrap="wrap">
            <Button variant="primary" label="Save secret" isDisabled={!name.trim() || !value} isLoading={isBusy} onClick={() => { void save(); }} />
            <Button label="Deploy again with these secrets" isDisabled={!isDone(p.status)} clickAction={deploying.press} />
          </HStack>
          {said && <Text role="status">{said}</Text>}
          <Problem of={problem} />
          <Asked of={deploying} repo={p.repo} />
        </VStack>
      </VStack>
    </Page>
  );
}

export default projectScreen('Secrets', One);
