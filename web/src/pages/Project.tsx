// One project: is it online, its link, what its deploy does now, and what went wrong.
import { useEffect, useState } from 'react';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { Link } from '@astryxdesign/core/Link';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Step, Stepper } from '@astryxdesign/core/Stepper';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Page } from '../../kit/Page.tsx';
import { LoadingRows } from '../../kit/states.tsx';
import { signInUrl } from '../arrive.ts';
import { Asked, useDeploying } from '../Deploying.tsx';
import { AppFolder } from '../AppFolder.tsx';
import { KeepData } from '../KeepData.tsx';
import { Problem } from '../parts.tsx';
import { projectScreen } from '../ProjectScreen.tsx';
import { useRun, useShip } from '../ship.tsx';
import { bare, costLine, fliskMatch, isDone, linkOf, since, stateOf, STEPS, type Project, type Run } from '../words.ts';

function Steps({ p, run }: { p: Project; run?: Run }) {
  if (p.status === 'failed' && !run) return <LoadingRows rows={3} label="Reading the log" />;
  const at = run?.step ?? 0;
  const isFailed = p.status === 'failed';
  return (
    <Stepper label="Steps of the deploy" orientation="vertical" activeStep={at}>
      {STEPS.map(([name], i) => <Step key={name} step={i} label={isFailed && i === at ? `${name}: failed here` : name} status={isFailed && i === at ? 'error' : undefined} />)}
    </Stepper>
  );
}

/** Ticks while a deploy runs, so the page says how long it takes. */
function SoFar({ from }: { from: string }) {
  const [, turn] = useState(0);
  useEffect(() => { const timer = setInterval(() => turn((n) => n + 1), 1000); return () => clearInterval(timer); }, []);
  return <Text color="secondary">{`${since(from)} so far. You can close this page; the deploy goes on.`}</Text>;
}

function Copy({ url }: { url: string }) {
  const [said, setSaid] = useState('');
  useEffect(() => { if (!said) return undefined; const timer = setTimeout(() => setSaid(''), 2500); return () => clearTimeout(timer); }, [said]);
  return <Button label={said || 'Copy link'} onClick={() => { navigator.clipboard.writeText(url).then(() => setSaid('Copied'), () => setSaid('Could not copy')); }} />;
}

function wordsFor(p: Project, stopAfter: number) {
  if (p.sleeping) return { title: `${p.repo} is asleep`, about: 'It costs nothing now. The next visit wakes it, which takes a few minutes.' };
  if (p.status === 'live') {
    const stays = p.static || p.target === 'sevalla' ? ' It stays online.' : stopAfter ? ` It goes to sleep after ${stopAfter} minutes. The next visit wakes it.` : '';
    return { title: `${p.repo} is live`, about: `Anyone with the link can open it.${stays}` };
  }
  if (p.status === 'failed') return { title: 'The deploy failed', about: '' };
  if (isDone(p.status)) return { title: `${p.repo} is stopped`, about: 'Its link does not work now.' };
  return { title: `Putting ${p.repo} online`, about: '' };
}

/** The Flisk project this is, or the way to say so. A project is the same only when the repository is equal and one alone matches. */
function FliskLine({ p }: { p: Project }) {
  const { flisk, link } = useShip();
  const [problem, setProblem] = useState<unknown>(null);
  const own = p.fliskProjectId ? flisk.projects.find((f) => f.id === p.fliskProjectId) : undefined;
  const same = p.fliskProjectId ? null : fliskMatch(flisk.projects, p.repo);
  if (own) return <Text color="secondary">{`Flisk project: ${own.name}`}</Text>;
  if (!same) return null;
  return (
    <VStack gap={2}>
      <HStack gap={3} vAlign="center" wrap="wrap"><Text color="secondary">{`This is your Flisk project ${same.name}.`}</Text><Button size="sm" label="Link" clickAction={async () => { try { await link(p, same); } catch (e) { setProblem(e); } }} /></HStack>
      <Problem of={problem} />
    </VStack>
  );
}

function One({ one: p }: { one: Project }) {
  const { deploy, stop, remove, stopAfter, trouble } = useShip();
  const run = useRun(p);
  const deploying = useDeploying(() => deploy(p));
  const [problem, setProblem] = useState<unknown>(null);
  const [isSure, setIsSure] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const { word, dot } = stateOf(p, run?.step);
  const { title, about } = wordsFor(p, stopAfter);
  const isRunning = !isDone(p.status);
  const missed = p.deployId && (isRunning || !run) ? trouble[p.deployId] : undefined;
  const isUp = p.status === 'live' || p.sleeping;
  const link = linkOf(p);
  const links = [...new Set([p.shortDomain, p.domain, p.url])].filter(Boolean).join(', ') || 'none';
  const doStop = async () => { try { setProblem(null); await stop(p); } catch (e) { setProblem(e); } };
  const doDelete = async () => {
    setIsDeleting(true);
    try { await remove(p); } catch (e) { setProblem(e); setIsDeleting(false); setIsSure(false); }
  };
  return (
    <Page title={p.repo} isThing trail={[{ label: 'Projects', to: '/' }]} width="mixed"
      mark={<HStack gap={2} vAlign="center"><StatusDot variant={dot} label={word} isPulsing={isRunning} aria-hidden="true" /><Text>{word}</Text></HStack>}>
      <VStack gap={6}>
        {missed && <Banner status="warning" title={missed.words} endContent={missed.isSignedOut ? <Button size="sm" label="Sign in" href={signInUrl(location.pathname)} /> : undefined} />}
        <Card padding={5} width="100%">
          <VStack gap={4}>
            <VStack gap={1} role="status">
              <Heading level={2}>{title}</Heading>
              {isRunning ? <SoFar from={run?.startedAt ?? new Date().toISOString()} /> : about && <Text color="secondary">{about}</Text>}
              {link && isUp && <Text wordBreak="break-word"><Link href={link} isExternalLink>{bare(link)}</Link></Text>}
            </VStack>
            {(isRunning || p.status === 'failed') && !p.sleeping && <Steps p={p} run={run} />}
            {p.status === 'failed' && run?.reason && <Banner status="error" title={run.reason} />}
            {!isRunning && (
              <HStack gap={2} wrap="wrap">
                {isUp && link && <Button variant="primary" label={p.sleeping ? 'Wake it' : 'Open your site'} href={link} target="_blank" rel="noopener" />}
                {isUp && link && <Copy url={link} />}
                <Button variant={isUp ? 'secondary' : 'primary'} label={isUp ? 'Deploy again' : p.status === 'failed' ? 'Try again' : 'Start it'} clickAction={deploying.press} />
                {(p.runningPods > 0 || p.sleeping) && <Button label={p.sleeping ? 'Keep off' : 'Stop'} clickAction={doStop} />}
              </HStack>
            )}
          </VStack>
        </Card>
        <Asked of={deploying} repo={p.repo} />
        <Problem of={problem} />
        {isUp && <KeepData p={p} onSaved={deploying.press} />}
        {!isRunning && p.target === 'fleet' && <AppFolder key={`${p.id} ${p.deployId ?? ''}`} p={p} found={p.status === 'failed' ? run?.appFolders ?? [] : []} onSaved={deploying.press} />}
        <Collapsible defaultIsOpen={false} trigger={<Text weight="medium">Full log</Text>}>
          {run?.log ? <CodeBlock code={run.log} width="100%" isWrapped size="sm" hasLanguageLabel={false} maxHeight={420} /> : <Text color="secondary">No log yet.</Text>}
        </Collapsible>
        <VStack gap={2}>
          <Text color="secondary">{costLine(p)}</Text>
          <FliskLine p={p} />
        </VStack>
        {!isRunning && <HStack><Button variant="ghost" label="Delete project" onClick={() => { setProblem(null); setIsSure(true); }} /></HStack>}
        <AlertDialog isOpen={isSure} onOpenChange={(o) => { if (!isDeleting) setIsSure(o); }} title={`Delete ${p.repo}?`} cancelLabel="Keep it" actionLabel="Delete" isActionLoading={isDeleting}
          description={`Its pod is stopped, its logs are removed, and these links stop: ${links}.`} onAction={doDelete} />
      </VStack>
    </Page>
  );
}

export default projectScreen('Deploy', One);
