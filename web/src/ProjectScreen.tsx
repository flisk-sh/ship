// The pages around the chosen project: finding it for a screen, and choosing one when the address names none, such as /secrets.
import { Button } from '@astryxdesign/core/Button';
import { FolderIcon } from '@heroicons/react/24/outline';
import { Empty } from '../kit/states.tsx';
import { thingPages } from '../kit/ThingScreen.tsx';
import { things } from './project-screens.ts';
import { useShip } from './ship.tsx';
import { stateOf, type Project } from './words.ts';

export const NoProjects = () => (
  <Empty icon={FolderIcon} title="No projects yet" message="Paste a GitHub repo. It becomes a project here, with a link once it is live."
    action={<Button variant="primary" label="Deploy a repo" href="/new" />} />
);
export const { screen: projectScreen, Choose, trailOf } = thingPages<Project>({
  things, list: { label: 'Projects', to: '/' }, nameOf: (p) => p.repo, aboutOf: (p) => stateOf(p).word,
  useAll: () => { const { projects, error, load } = useShip(); return { all: projects, error, load }; },
  words: { loading: 'Loading the project', loadingAll: 'Loading your projects', choose: 'Choose a project' },
  empty: <NoProjects />,
});
