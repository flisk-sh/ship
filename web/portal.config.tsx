// Flisk Ship: its name, its menu and its screens. The frame around them is the kit (../docs/adr/0046).
import { lazy } from 'react';
import { CodeBracketIcon, DocumentTextIcon, FolderIcon, QuestionMarkCircleIcon, RocketLaunchIcon, ServerStackIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import { FolderIcon as FolderSolid, ServerStackIcon as ServerSolid } from '@heroicons/react/24/solid';
import { definePortal } from './kit/config.ts';
import { ShipProvider, useLive } from './src/ship.tsx';

const Choose = lazy(() => import('./src/ProjectScreen.tsx').then((m) => ({ default: m.Choose })));

export default definePortal({
  name: 'Flisk Ship',
  slug: 'ship',
  icon: RocketLaunchIcon,
  picture: 'ship',
  color: 'blue',
  create: { label: 'Deploy a repo', to: '/new', needsSignIn: true },
  menu: [
    { title: 'All projects', items: [
      { label: 'Projects', to: '/', icon: FolderIcon, selectedIcon: FolderSolid, picture: 'stack' },
      { label: 'Providers', to: '/providers', icon: ServerStackIcon, selectedIcon: ServerSolid, picture: 'fleet' },
    ] },
  ],
  // A new address also goes into ../src/pages.js, or the Worker answers it with "not found".
  screens: [
    { path: '/', title: 'Projects', page: lazy(() => import('./src/pages/Home.tsx')), words: ['home', 'start', 'apps'] },
    { path: '/new', title: 'Deploy a repo', page: lazy(() => import('./src/pages/New.tsx')), words: ['new', 'create', 'github', 'publish'], needsSignIn: true },
    { path: '/providers', title: 'Providers', page: lazy(() => import('./src/pages/Providers.tsx')), words: ['upstash', 'key', 'connect', 'pod'], needsSignIn: true },
    { path: '/requests', title: 'Name requests', page: lazy(() => import('./src/pages/Requests.tsx')), isHidden: true, needsSignIn: true },
    { path: '/p/:id', title: 'Deploy', page: lazy(() => import('./src/pages/Project.tsx')), needsSignIn: true },
    { path: '/p/:id/links', title: 'Links', page: lazy(() => import('./src/pages/Links.tsx')), needsSignIn: true },
    { path: '/p/:id/secrets', title: 'Secrets', page: lazy(() => import('./src/pages/Secrets.tsx')), needsSignIn: true },
    { path: '/p/:id/cost', title: 'Pod and cost', page: lazy(() => import('./src/pages/Cost.tsx')), needsSignIn: true },
    { path: '/links', title: 'Links', page: Choose, words: ['domain', 'address', 'short', 'share'], needsSignIn: true },
    { path: '/secrets', title: 'Secrets', page: Choose, words: ['environment', 'variables', 'token'], needsSignIn: true },
    { path: '/cost', title: 'Pod and cost', page: Choose, words: ['price', 'money', 'machine'], needsSignIn: true },
  ],
  links: [
    { label: 'Learn', href: 'https://learn.flisk.si/', icon: QuestionMarkCircleIcon },
    { label: 'Source', href: 'https://github.com/flisk-sh/ship', icon: CodeBracketIcon },
    { label: 'Privacy', href: 'https://flisk.si/privacy/', icon: ShieldCheckIcon },
    { label: 'Terms', href: 'https://flisk.si/terms/', icon: DocumentTextIcon },
  ],
  around: ShipProvider,
  useLive,
});
