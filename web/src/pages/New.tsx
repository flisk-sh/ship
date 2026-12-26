import { VStack } from '@astryxdesign/core/Stack';
import { Page } from '../../kit/Page.tsx';
import { DeployForm } from '../DeployForm.tsx';
import { OtherAccount } from '../parts.tsx';

export default function New() {
  return (
    <Page title="Deploy a repo" about="Ship builds it and gives it a public link. Anyone with the link can open the app." trail={[{ label: 'Projects', to: '/' }]} width="text">
      <VStack gap={6}><OtherAccount /><DeployForm /></VStack>
    </Page>
  );
}
