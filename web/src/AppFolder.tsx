// Which folder of the repository the app is in (ADR 0048). Ship finds most apps by itself; with several it asks here.
import { useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { chooseFolder } from './api.ts';
import { Problem } from './parts.tsx';
import { useShip } from './ship.tsx';
import type { Project } from './words.ts';

export function AppFolder({ p, found, onSaved }: { p: Project; found: string[]; onSaved: () => Promise<void> }) {
  const { load } = useShip();
  const [text, setText] = useState(p.folder ?? '');
  const [problem, setProblem] = useState<unknown>(null);
  const use = async (folder: string) => {
    setProblem(null);
    try { await chooseFolder(p.id, folder); await load(); } catch (e) { setProblem(e); return; }
    await onSaved();
  };
  if (found.length) {
    return (
      <Card padding={5} width="100%">
        <VStack gap={3} data-testid="app-folder">
          <Heading level={2}>Which app do you want online?</Heading>
          <Text color="secondary">Ship puts one app of a repo online. Choose its folder.</Text>
          <HStack gap={2} wrap="wrap">{found.map((f) => <Button key={f} label={`Deploy ${f}`} clickAction={() => use(f)} />)}</HStack>
          <Problem of={problem} />
        </VStack>
      </Card>
    );
  }
  return (
    <Collapsible defaultIsOpen={false} trigger={<Text weight="medium">{p.folder ? `App folder: ${p.folder}` : 'App folder'}</Text>}>
      <VStack gap={3} data-testid="app-folder">
        <TextInput label="Folder in the repo" description="Leave it empty and Ship looks for the app by itself." placeholder="apps/web" value={text} width="100%" autoComplete="off" onChange={setText} onEnter={() => { void use(text); }} />
        <Problem of={problem} />
        <HStack><Button label="Save and deploy again" isDisabled={text.trim() === (p.folder ?? '')} clickAction={() => use(text)} /></HStack>
      </VStack>
    </Collapsible>
  );
}
