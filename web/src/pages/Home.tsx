// Signed out: what Ship is, how it works and its limits. Signed in: the person's projects.
import { useEffect, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Page } from '../../kit/Page.tsx';
import { go } from '../../kit/router.ts';
import { useSession } from '../../kit/session.tsx';
import { Cover, Covers, OpeningPage, Part } from '../../kit/Show.tsx';
import { Failed, LoadingRows } from '../../kit/states.tsx';
import { keptRepo, signInUrl, tookLink, tookPress } from '../arrive.ts';
import { SignInToDeploy } from '../DeployForm.tsx';
import { AddMyApps, hasPrivate } from '../InSearch.tsx';
import { OtherAccount } from '../parts.tsx';
import { NoProjects } from '../ProjectScreen.tsx';
import { things } from '../project-screens.ts';
import ship from '../opening.svg';
import { useShip } from '../ship.tsx';
import { bare, costLine, linkOf, stateOf, totalLine } from '../words.ts';

const HOW = [
  { title: '1. Paste a repo', picture: 'code', color: 'yellow', about: `Any ${hasPrivate ? '' : 'public '}GitHub repo with a web app or a static site. Sign in with GitHub to deploy it.` },
  { title: '2. Connect a free provider', picture: 'fleet', color: 'green', about: 'Your app runs there, on your account. Ship shows you which one to pick. You do this once. Plain HTML pages do not need it.' },
  { title: '3. Share the link', picture: 'put-my-page-online', color: 'orange', about: 'Every app gets its own address. When you push to GitHub, a running app updates by itself.' },
] as const;
const KNOW = [
  hasPrivate
    ? { label: 'Private repos', about: 'You pick on GitHub which ones Ship may read. It cannot change them. The app is still public: anyone with the link can open it, and the repo name is in the link.' }
    : { label: 'Public repos only', about: 'Ship cannot read a private repo.' },
  { label: 'What it can run', about: 'Node apps with a start script, Python and Go web apps, sites that build to plain HTML, and plain HTML pages. With Freestyle or Vercel also apps with a Dockerfile. If your app needs Postgres or MongoDB, Ship starts one next to it.' },
  { label: 'Apps go to sleep', about: 'An app with a server stops after 30 minutes. The next visit wakes it, which takes a few minutes. Static sites stay online.' },
  { label: 'Data does not last', about: 'That database starts empty each time the app wakes or is deployed again. To keep the data, paste the address of your own free database once the app is live.' },
];

function Start() {
  return (
    <OpeningPage title="Paste a GitHub repo. Get a live link." lead="Ship builds your app and puts it online. It runs on your own free account at a provider, so there is no server to rent."
      picture={ship} action={<SignInToDeploy />}>
      <Part title="How it works">
        <Covers>{HOW.map((s) => <Cover key={s.title} title={s.title} picture={s.picture} color={s.color}><Text color="secondary">{s.about}</Text></Cover>)}</Covers>
      </Part>
      <Part title="What you see after a deploy" about="An example.">
        <Card padding={5} width="100%">
          <VStack gap={3}>
            <HStack gap={3} vAlign="center" wrap="wrap"><Text weight="semibold" size="lg">octo/shop</Text><HStack gap={2} vAlign="center"><StatusDot variant="success" label="Live" aria-hidden="true" /><Text>Live</Text></HStack></HStack>
            <Text color="secondary">shop-octo.app.flisk.si</Text>
            <CodeBlock width="100%" isWrapped hasLanguageLabel={false} hasCopyButton={false} size="sm" code={'clone octo/shop\ninstall with npm\nrun build\napp answers\nlive'} />
          </VStack>
        </Card>
      </Part>
      <Part title="Good to know">
        <Grid columns={{ minWidth: 280, max: 2 }} gap={8}>
          {KNOW.map((k) => <VStack key={k.label} gap={1}><Heading level={3}>{k.label}</Heading><Text color="secondary">{k.about}</Text></VStack>)}
        </Grid>
      </Part>
    </OpeningPage>
  );
}

function Projects() {
  const { projects, error, load } = useShip();
  const body = () => {
    if (!projects) return <LoadingRows label="Loading your projects" />;
    if (error && !projects.length) return <Failed message={error} onRetry={() => { void load(); }} />;
    // A new account: the way to the first live link, in the same three steps as the front page.
    if (!projects.length) return (
      <VStack gap={8}>
        <NoProjects />
        <Part title="Your first live link in three steps">
          <Covers>{HOW.map((s) => <Cover key={s.title} title={s.title} picture={s.picture} color={s.color}><Text color="secondary">{s.about.replace(' Sign in with GitHub to deploy it.', '')}</Text></Cover>)}</Covers>
        </Part>
      </VStack>
    );
    return (
      <Covers>
        {projects.map((p) => {
          const { word, dot } = stateOf(p);
          const link = linkOf(p);
          return (
            <Cover key={p.id} title={p.repo} href={things.path(p.id)} mark={<HStack gap={2} vAlign="center"><StatusDot variant={dot} label={word} isPulsing={dot === 'warning'} aria-hidden="true" /><Text>{word}</Text></HStack>}>
              {link && <Text color="secondary" wordBreak="break-word">{bare(link)}</Text>}
              <Text type="supporting" color="secondary">{costLine(p)}</Text>
            </Cover>
          );
        })}
      </Covers>
    );
  };
  return (
    <Page title="Projects" about={projects?.length ? totalLine(projects) : undefined} width="wide" actions={projects?.length ? <Button label="Refresh" clickAction={load} /> : undefined}>
      <VStack gap={6}>
        <OtherAccount />
        <AddMyApps />
        {error && Boolean(projects?.length) && <Banner status="warning" title={error} />}
        {body()}
      </VStack>
    </Page>
  );
}

export default function Home() {
  const { who } = useSession();
  const [isLeaving, setIsLeaving] = useState(false);
  useEffect(() => {
    if (who === undefined) return;
    const isPressed = tookPress();
    if (who) { if (tookLink()) go('/new', { replace: true }); } else if (isPressed) { setIsLeaving(true); location.assign(signInUrl('/new')); }
  }, [who]);
  // Back from GitHub's sign-in, the browser can show this page as it was left. Then it is the start page again, with the repo in the box.
  useEffect(() => {
    const back = (e: PageTransitionEvent) => { if (e.persisted) setIsLeaving(false); };
    addEventListener('pageshow', back);
    return () => removeEventListener('pageshow', back);
  }, []);
  if (isLeaving) return <Page title="Ship"><LoadingRows label={`Opening GitHub's sign-in to deploy ${keptRepo()}`} /></Page>;
  if (who === undefined) return <Page title="Ship"><LoadingRows label="Loading Ship" /></Page>;
  return who ? <Projects /> : <Start />;
}
