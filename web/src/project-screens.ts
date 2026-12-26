// The screens of a chosen project (portal-template ADR 0005). The project is in the address, so a link opens the right screen and choosing
// another project keeps it. To add one: a line here, its file in src/pages, its line in portal.config.tsx, and its address in ../src/pages.js.
import { CpuChipIcon, KeyIcon, LinkIcon, RocketLaunchIcon } from '@heroicons/react/24/outline';
import { CpuChipIcon as CpuSolid, KeyIcon as KeySolid, LinkIcon as LinkSolid, RocketLaunchIcon as RocketSolid } from '@heroicons/react/24/solid';
import { defineThings } from '../kit/things.ts';

export const things = defineThings({ base: '/p', screens: [
  { part: '', label: 'Deploy', icon: RocketLaunchIcon, selectedIcon: RocketSolid, picture: 'put-my-page-online' },
  { part: 'links', label: 'Links', icon: LinkIcon, selectedIcon: LinkSolid, picture: 'connectors' },
  { part: 'secrets', label: 'Secrets', icon: KeyIcon, selectedIcon: KeySolid, picture: 'login' },
  { part: 'cost', label: 'Pod and cost', icon: CpuChipIcon, selectedIcon: CpuSolid, picture: 'host' },
] });
