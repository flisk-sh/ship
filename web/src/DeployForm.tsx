// The box for a repository and the button under it. Signed out, the button signs in and the repo waits in the box.
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { InputGroup } from '@astryxdesign/core/InputGroup';
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { Switch } from '@astryxdesign/core/Switch';
import { TextInput } from '@astryxdesign/core/TextInput';
import { RepoPicks } from '../kit/RepoPicks.tsx';
import { go } from '../kit/router.ts';
import { useSession } from '../kit/session.tsx';
import { readKeys, saveFlisk, saveSevallaKey } from './api.ts';
import { forgetPress, forgetRepo, keepRepo, keptRepo, signInUrl, unknownLink, wasPressed } from './arrive.ts';
import { Asked, useDeploying } from './Deploying.tsx';
import { Problem } from './parts.tsx';
import { things } from './project-screens.ts';
import { hasPrivate, IN_SEARCH } from './InSearch.tsx';
import { useShip } from './ship.tsx';
import { isRepo, OTHER_CLOUDS, repoName, sameRepo, TEMPLATES, type Project } from './words.ts';

function RepoBox({ value, onChange, button, isBusy, onPress, error, hasAutoFocus }: { hasAutoFocus?: boolean; value: string; onChange: (v: string) => void; button: string; isBusy: boolean; onPress: () => void; error?: string }) {
  return (
    <InputGroup label="GitHub repository" size="lg" status={error ? { type: 'error', message: error } : undefined}>
      <TextInput label="GitHub repository" isLabelHidden placeholder="owner/repo" value={value} width="100%" onChange={onChange} onEnter={onPress}
        hasAutoFocus={hasAutoFocus} autoComplete="off" autoCapitalize="none" hasAutoCorrect={false} hasSpellCheck={false} inputMode="url" enterKeyHint="go" />
      <Button variant="primary" label={button} isLoading={isBusy} onClick={onPress} />
    </InputGroup>
  );
}

/** A deploy button named something that is no repo. A website does not say where its code is. */
function NoRepo() {
  const link = unknownLink();
  return link ? <Banner status="info" title="Which repo is it?" description={`Ship builds from the code, and ${link} does not say where that is. Enter its GitHub repository.`} /> : null;
}

/** The same repo on a cloud the person already uses. Ship has no part in it: each opens its own page (ADR 0056). */
function OtherClouds({ repo }: { repo: string }) {
  if (!isRepo(repo)) return null;
  return (
    <VStack gap={2}>
      <Text weight="semibold">Or use another cloud</Text>
      <HStack gap={2} wrap="wrap">{OTHER_CLOUDS.map((c) => <Button key={c.name} size="sm" label={c.name} href={c.href(repo)} target="_blank" rel="noopener" />)}</HStack>
      <Text type="supporting" color="secondary">It opens there with this repo, on your own account and at that cloud's prices. The repo must be public. Cloudflare needs a Wrangler file in the repo, and Render a render.yaml.</Text>
    </VStack>
  );
}

/** For a visitor: the same box, and the button starts the sign-in with GitHub. */
export function SignInToDeploy() {
  const [waited] = useState(() => keptRepo());
  const [repo, setRepo] = useState(waited);
  const go = () => {
    // The press on a button was for the repo it named.
    if (repoName(repo) !== keptRepo()) forgetPress();
    keepRepo(repo);
    location.assign(signInUrl('/new'));
  };
  return (
    <VStack gap={2}>
      <NoRepo />
      <RepoBox value={repo} hasAutoFocus={!waited} onChange={setRepo} button="Sign in with GitHub" isBusy={false} onPress={go} />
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
  const { deployRepo, flisk, hasSearch, projects, error: listError } = useShip();
  const [waited] = useState(() => keptRepo(who?.login));
  const [text, setText] = useState(waited);
  // Pressed already, on a button in a README: this form then only shows what happens (ADR 0056).
  const [isPressed, setIsPressed] = useState(() => Boolean(waited) && wasPressed());
  const [picked, setPicked] = useState('');
  const [target, setTarget] = useState('fleet');
  // null: the person did not touch the switch.
  const [inSearch, setInSearch] = useState<boolean | null>(null);
  const [key, setKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  useEffect(() => { readKeys().then((k) => setHasKey(Boolean(k.sevalla)), () => {}); }, []);
  const repo = repoName(text);
  const wasStarted = useRef(false);
  const isSevalla = target === 'sevalla';
  const had = projects?.find((p) => p.target === target && sameRepo(p.repo, repo));

  const deploying = useDeploying(async () => {
    if (isSevalla && !hasKey) {
      // Saved once per account, sealed on the server. The field is emptied and the key is never shown again.
      const typed = key.trim();
      setKey('');
      await saveSevallaKey(typed);
      setHasKey(true);
    }
    // A press on a button in a README deploys at once, before the person can see the switch. So Ship asks them later.
    // A project picked from the person's Flisk projects points to it, only while the box still says the same repository.
    const flisked = flisk.projects.find((f) => f.id === picked && sameRepo(f.repo, repo));
    await deployRepo(repo, target, flisked?.id, inSearch ?? (wasStarted.current || !hasSearch ? undefined : 'auto'));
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
  // Who types another repo takes the press on the button back: it was for the one it named.
  const type = (v: string) => { setText(v); setError(''); if (isPressed && !isBusy) { forgetPress(); setIsPressed(false); } };
  // The list says if the person has this app already. A button never deploys over one: it opens the app. Without a list, the person presses.
  const start = useEffectEvent((mine: Project[]) => {
    if (wasStarted.current) return;
    wasStarted.current = true;
    forgetPress();
    const had = mine.find((p) => sameRepo(p.repo, waited));
    if (had) { forgetRepo(); go(things.path(had.id), { replace: true }); return; }
    if (listError) { setIsPressed(false); return; }
    void press().finally(() => setIsPressed(false));
  });
  useEffect(() => { if (isPressed && projects) start(projects); }, [isPressed, projects]);
  // A repo pressed in a list deploys like a press on Deploy, once the box holds it. An app the person has already is opened (ADR 0059).
  const [wanted, setWanted] = useState('');
  const deployWanted = useEffectEvent((mine: Project[]) => {
    setWanted('');
    const have = mine.find((p) => sameRepo(p.repo, wanted));
    if (have) { go(things.path(have.id)); return; }
    void press();
  });
  useEffect(() => { if (wanted && repo === wanted && projects) deployWanted(projects); }, [wanted, repo, projects]);
  const pick = (name: string) => { if (isBusy || isPressed) return; type(name); setWanted(name); };
  return (
    <VStack gap={6}>
      <NoRepo />
      {waited && !deploying.why && <Banner status="info" title={isPressed ? `Putting ${waited} online...` : `Press Deploy to put ${waited} online.`} />}
      <RepoBox value={text} hasAutoFocus={!waited} onChange={type} button="Deploy" isBusy={isBusy || isPressed} onPress={() => { void press(); }} error={error} />
      <Asked of={deploying} repo={repo} />
      <RepoPicks query={text} onPick={pick} label="Your repositories. Press one to deploy it." />
      <VStack gap={2}>
        <Text weight="semibold">No repo of your own? Deploy a Flisk template</Text>
        <HStack gap={2} wrap="wrap">{TEMPLATES.map((t) => <Button key={t.repo} size="sm" label={t.name} onClick={() => pick(t.repo)} />)}</HStack>
        <Text type="supporting" color="secondary">You get your own running copy. To change the code, fork it on GitHub and deploy your fork.</Text>
      </VStack>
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
      {hasSearch && (
        <Switch label="Show in Flisk Search" value={inSearch ?? (!had || had.search === 'on' || had.search === 'new')} onChange={setInSearch}
          description={`${IN_SEARCH}${hasPrivate && !had ? ' An app from a private repo stays out until you turn this on under Links.' : ''}`} />
      )}
      <OtherClouds repo={repo} />
    </VStack>
  );
}
