// Signed out: what Ship is, how it works and its limits. Signed in: the person's projects.
import { useEffect } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Grid } from '@astryxdesign/core/Grid';
import { List, ListItem } from '@astryxdesign/core/List';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Page } from '../../kit/Page.tsx';
import { go } from '../../kit/router.ts';
import { useSession } from '../../kit/session.tsx';
import { Failed, LoadingRows } from '../../kit/states.tsx';
import { tookLink } from '../arrive.ts';
import { SignInToDeploy } from '../DeployForm.tsx';
import { OtherAccount } from '../parts.tsx';
import { NoProjects } from '../ProjectScreen.tsx';
import { things } from '../project-screens.ts';
import { useShip } from '../ship.tsx';
import { bare, costLine, linkOf, stateOf, totalLine } from '../words.ts';

// The Worker says it in the page: this copy of Ship may also read private repositories (ADR 0045).
const hasPrivate = document.documentElement.dataset.private === 'yes';

const HOW = [
  { title: '1. Paste a repo', about: `Any ${hasPrivate ? '' : 'public '}GitHub repo with a web app or a static site. Sign in with GitHub to deploy it.` },
  { title: '2. Connect a free provider', about: 'Your app runs there, on your account. Ship shows you which one to pick. You do this once. Plain HTML pages do not need it.' },
  { title: '3. Share the link', about: 'Every app gets its own address. When you push to GitHub, a running app updates by itself.' },
];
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
    <Page title="Paste a GitHub repo. Get a live link." about="Ship builds your app and puts it online. It runs on your own free account at a provider, so there is no server to rent." width="mixed">
      <VStack gap={8}>
        <SignInToDeploy />
        <Card padding={5} width="100%">
          <VStack gap={3}>
            <Text type="supporting" color="secondary">Example: what you see after a deploy</Text>
            <HStack gap={3} vAlign="center" wrap="wrap"><Text weight="semibold" size="lg">octo/shop</Text><HStack gap={2} vAlign="center"><StatusDot variant="success" label="Live" aria-hidden="true" /><Text>Live</Text></HStack></HStack>
            <Text color="secondary">shop-octo.app.flisk.si</Text>
            <CodeBlock width="100%" isWrapped hasLanguageLabel={false} hasCopyButton={false} size="sm" code={'clone octo/shop\ninstall with npm\nrun build\napp answers\nlive'} />
          </VStack>
        </Card>
        <Grid columns={{ minWidth: 220, max: 3 }} gap={6}>
          {HOW.map((s) => <VStack key={s.title} gap={1}><Heading level={2}>{s.title}</Heading><Text color="secondary">{s.about}</Text></VStack>)}
        </Grid>
        <MetadataList title={<Heading level={2}>Good to know</Heading>} label={{ position: 'top' }}>
          {KNOW.map((k) => <MetadataListItem key={k.label} label={k.label}><Text>{k.about}</Text></MetadataListItem>)}
        </MetadataList>
      </VStack>
    </Page>
  );
}

function Projects() {
  const { projects, error, load } = useShip();
  const body = () => {
    if (!projects) return <LoadingRows label="Loading your projects" />;
    if (error && !projects.length) return <Failed message={error} onRetry={() => { void load(); }} />;
    if (!projects.length) return <NoProjects />;
    return (
      <List hasDividers edge="flush">
        {projects.map((p) => {
          const { word, dot } = stateOf(p);
          const link = linkOf(p);
          return (
            <ListItem key={p.id} href={things.path(p.id)} label={<Text weight="semibold" wordBreak="break-word">{p.repo}</Text>}
              description={<VStack gap={0.5}>{link && <Text type="supporting" color="secondary" wordBreak="break-word">{bare(link)}</Text>}<Text type="supporting" color="secondary">{costLine(p)}</Text></VStack>}
              endContent={<HStack gap={2} vAlign="center"><StatusDot variant={dot} label={word} isPulsing={dot === 'warning'} aria-hidden="true" /><Text>{word}</Text></HStack>} />
          );
        })}
      </List>
    );
  };
  return (
    <Page title="Projects" about={projects?.length ? totalLine(projects) : undefined} width="mixed" actions={projects?.length ? <Button label="Refresh" clickAction={load} /> : undefined}>
      <VStack gap={6}>
        <OtherAccount />
        {error && Boolean(projects?.length) && <Banner status="warning" title={error} />}
        {body()}
      </VStack>
    </Page>
  );
}

export default function Home() {
  const { who } = useSession();
  useEffect(() => { if (who && tookLink()) go('/new', { replace: true }); }, [who]);
  if (who === undefined) return <Page title="Ship"><LoadingRows label="Loading Ship" /></Page>;
  return who ? <Projects /> : <Start />;
}
