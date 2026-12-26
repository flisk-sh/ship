// The box for a repository and the button under it. Signed out, the button signs in and the repo waits in the box.
import { useEffect, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { InputGroup } from '@astryxdesign/core/InputGroup';
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useSession } from '../kit/session.tsx';
import { readKeys, saveFlisk, saveSevallaKey } from './api.ts';
import { keepRepo, keptRepo, signInUrl } from './arrive.ts';
import { Asked, needsProvider, useDeploying } from './Deploying.tsx';
import { Problem } from './parts.tsx';
import { useShip } from './ship.tsx';
import { isRepo, repoName, sameRepo } from './words.ts';

function RepoBox({ value, onChange, button, isBusy, onPress, error }: { value: string; onChange: (v: string) => void; button: string; isBusy: boolean; onPress: () => void; error?: string }) {
  return (
    <InputGroup label="GitHub repository" size="lg" status={error ? { type: 'error', message: error } : undefined}>
      <TextInput label="GitHub repository" isLabelHidden placeholder="owner/repo" value={value} width="100%" onChange={onChange} onEnter={onPress}
        autoComplete="off" autoCapitalize="none" hasAutoCorrect={false} hasSpellCheck={false} inputMode="url" enterKeyHint="go" />
      <Button variant="primary" label={button} isLoading={isBusy} onClick={onPress} />
    </InputGroup>
  );
}

/** For a visitor: the same box, and the button starts the sign-in with GitHub. */
export function SignInToDeploy() {
  const [repo, setRepo] = useState(() => keptRepo());
  const go = () => { keepRepo(repo); location.assign(signInUrl('/new')); };
  return (
    <VStack gap={2}>
      <RepoBox value={repo} onChange={setRepo} button="Sign in with GitHub" isBusy={false} onPress={go} />
      <Text color="secondary">{repo ? `Sign in with GitHub to deploy ${repoName(repo)}.` : 'Free. You sign in with GitHub first.'}</Text>
    </VStack>
  );
}

/** The person's Flisk projects, from Flisk Platform. Without an answer from there this shows nothing (ADR 0034). */
function FromFlisk({ repo, picked, onPick }: { repo: string; picked: string; onPick: (id: string, repo: string) => void }) {
  const { flisk, addFlisk } = useShip();
  const [said, setSaid] = useState('');
  const [problem, setProblem] = useState<unknown>(null);
  const canSave = flisk.available && isRepo(repo) && !flisk.projects.some((f) => sameRepo(f.repo, repo));
  if (!flisk.projects.length && !canSave && !said) return null;
  const save = async () => {
    setProblem(null);
    try { const { project, added } = await saveFlisk(repo); addFlisk(project); setSaid(added ? 'Saved to your Flisk projects.' : 'It is already one of your Flisk projects.'); } catch (e) { setProblem(e); }
  };
  return (
    <VStack gap={2}>
      {flisk.projects.length > 0 && (
        <Selector label="Or pick one of your Flisk projects" placeholder="Choose a project" width="100%" value={picked || undefined} hasSearch={flisk.projects.length > 8}
          options={flisk.projects.map((f) => ({ value: f.id, label: `${f.name} (${f.repo})` }))}
          onChange={(id) => { const f = flisk.projects.find((x) => x.id === id); if (f) onPick(f.id, f.repo); }} />
      )}
      {canSave && <HStack><Button size="sm" label="Save to my projects" clickAction={save} /></HStack>}
      {said && <Text role="status" color="secondary">{said}</Text>}
      <Problem of={problem} />
    </VStack>
  );
}

export function DeployForm() {
  const { who } = useSession();
  const { deployRepo, loadProviders, flisk } = useShip();
  const [waited] = useState(() => keptRepo(who?.login));
  const [text, setText] = useState(waited);
  const [picked, setPicked] = useState('');
  const [target, setTarget] = useState('fleet');
  const [key, setKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  useEffect(() => { readKeys().then((k) => setHasKey(Boolean(k.sevalla)), () => {}); }, []);
  const repo = repoName(text);
  const isSevalla = target === 'sevalla';

  const deploying = useDeploying(async () => {
    if (isSevalla && !hasKey) {
      // Saved once per account, sealed on the server. The field is emptied and the key is never shown again.
      const typed = key.trim();
      setKey('');
      await saveSevallaKey(typed);
      setHasKey(true);
    }
    if (!isSevalla && !(await loadProviders()).order.length) throw needsProvider();
    // A project picked from the person's Flisk projects points to it, only while the box still says the same repository.
    const flisked = flisk.projects.find((f) => f.id === picked && sameRepo(f.repo, repo));
    await deployRepo(repo, target, flisked?.id);
  });
  const press = async () => {
    if (isBusy) return;
    if (!repo) { setError('Enter a GitHub repository, like owner/repo.'); return; }
    if (isSevalla && !hasKey && !key.trim()) { setError('Paste your Sevalla API key first.'); return; }
    setError('');
    setIsBusy(true);
    await deploying.press();
    setIsBusy(false);
  };
  return (
    <VStack gap={6}>
      {waited && !deploying.why && <Banner status="info" title={`Press Deploy to put ${waited} online.`} />}
      <RepoBox value={text} onChange={(v) => { setText(v); setError(''); }} button="Deploy" isBusy={isBusy} onPress={() => { void press(); }} error={error} />
      <Asked of={deploying} repo={repo} />
      <FromFlisk repo={repo} picked={picked} onPick={(id, r) => { setPicked(id); setText(r); }} />
      <RadioList label="Where it runs" value={target} onChange={setTarget}>
        <RadioListItem value="fleet" label="Free pod" description="On your own free account at a provider" />
        <RadioListItem value="sevalla" label="Sevalla" description="On your Sevalla account, about $10 a month" />
      </RadioList>
      {isSevalla && (
        <VStack gap={3}>
          {!hasKey && <TextInput label="Sevalla API key" type="password" placeholder="svl_..." value={key} onChange={setKey} width="100%" autoComplete="off" description="Stored sealed and never shown again" />}
          <Text color="secondary">Sevalla builds the repo with its own builder (a Dockerfile, or autodetect), not flisk up. The app must listen on $PORT. It runs on your Sevalla account (Frankfurt, S1); deleting the project deletes the app there. Not tried on a real Sevalla account yet.</Text>
        </VStack>
      )}
    </VStack>
  );
}
