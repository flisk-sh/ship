// The frame of one screen: where you are, its title, its actions, the content, and an optional panel at the side.
//   wide (over 1024)   content | panel
//   narrow             the panel opens as a sheet from the bottom
//   phone (under 768)  the menu is a drawer (AppShell does that)
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { Avatar } from '@astryxdesign/core/Avatar';
import { BottomSheet } from '@astryxdesign/core/BottomSheet';
import { BreadcrumbItem, Breadcrumbs } from '@astryxdesign/core/Breadcrumbs';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Icon } from '@astryxdesign/core/Icon';
import { Layout, LayoutContent, LayoutHeader, LayoutPanel } from '@astryxdesign/core/Layout';
import { ResizeHandle, useResizable } from '@astryxdesign/core/Resizable';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { useMediaQuery } from '@astryxdesign/core/hooks';
import { pictureUrl } from './config.ts';

/** Tables and charts take the room there is; text, forms and settings are easier to read when they are narrow. `wide` is for cards (Show.tsx). */
const WIDTH = { full: undefined, wide: 1200, mixed: 960, text: 640 } as const;

export const PortalName = createContext('');
// The title in index.html says what the portal is, so the first page keeps it.
const homeTitle = typeof document === 'undefined' ? '' : document.title;

/** What the browser tab says. */
export function useTitle(title: string, portal: string) {
  useEffect(() => { document.title = location.pathname === '/' ? homeTitle : `${title} · ${portal}`; }, [title, portal]);
}

export interface PagePanel { title: string; isOpen: boolean; onClose: () => void; children: ReactNode }

export interface PageProps {
  title: string;
  about?: string;
  /** The way back up: [{ label: 'Projects', to: '/projects' }]. The page itself is added. */
  trail?: { label: string; to: string }[];
  /** The Flisk service that does the work of this page, with its picture as in the menu: { name: 'Flisk Ship', picture: 'ship' }. */
  from?: { name: string; picture: string };
  /** Next to the title: a status, a label. */
  mark?: ReactNode;
  /** At most one primary button. */
  actions?: ReactNode;
  /** Under the title and always in view: tabs, search, filters. */
  bar?: ReactNode;
  width?: keyof typeof WIDTH;
  /** The content takes all the room, to the edges: a <Window>. */
  isFilled?: boolean;
  panel?: PagePanel;
  children: ReactNode;
}

function Panel({ title, onClose, children }: Omit<PagePanel, 'isOpen'>) {
  return (
    <VStack gap={4}>
      <HStack gap={2} vAlign="center">
        <StackItem size="fill"><Heading level={2}>{title}</Heading></StackItem>
        <IconButton label="Close" tooltip="Close" variant="ghost" size="sm" icon={<Icon icon="close" size="sm" />} onClick={onClose} />
      </HStack>
      {children}
    </VStack>
  );
}

export function Page({ title, about, from, trail, mark, actions, bar, width = 'full', isFilled = false, panel, children }: PageProps) {
  useTitle(title, useContext(PortalName));
  const isNarrow = useMediaQuery('(max-width: 1024px)');
  const isPhone = useMediaQuery('(max-width: 767px)');
  const side = useResizable({ defaultSize: 380, minSize: 320, maxSize: 520 });
  const padding = isPhone ? 4 : 6;
  const inside = panel && <Panel title={panel.title} onClose={panel.onClose}>{panel.children}</Panel>;
  return (
    <>
      <Layout height="fill" contentWidth={WIDTH[width]}
        header={(
          <LayoutHeader padding={padding} paddingBlockEnd={bar || isFilled ? padding : 0} hasDivider={Boolean(bar) || isFilled}>
            <VStack gap={4}>
              {trail && <Breadcrumbs>{trail.map((t) => <BreadcrumbItem key={t.to} href={t.to}>{t.label}</BreadcrumbItem>)}<BreadcrumbItem isCurrent>{title}</BreadcrumbItem></Breadcrumbs>}
              <HStack gap={4} vAlign="center" wrap="wrap">
                <StackItem size="fill">
                  <VStack gap={1}>
                    <HStack gap={3} vAlign="center" wrap="wrap"><Heading level={1}>{title}</Heading>{mark}</HStack>
                    {about && <Text color="secondary">{about}</Text>}
                    {from && <HStack gap={2} vAlign="center"><Avatar src={pictureUrl(from.picture)} alt="" name={from.name} shape="rounded" size="xsm" tooltip={false} aria-hidden="true" /><Text type="supporting" color="secondary" data-translate="no">{from.name}</Text></HStack>}
                  </VStack>
                </StackItem>
                {actions && <HStack gap={2} wrap="wrap">{actions}</HStack>}
              </HStack>
              {bar}
            </VStack>
          </LayoutHeader>
        )}
        content={<LayoutContent padding={isFilled ? 0 : padding}>{children}</LayoutContent>}
        end={panel?.isOpen && !isNarrow ? (
          <>
            <ResizeHandle isReversed hasDivider resizable={side.props} label="Resize the panel" />
            <LayoutPanel width={side.size} padding={5} role="complementary" label={panel.title}>{inside}</LayoutPanel>
          </>
        ) : undefined} />
      {panel && isNarrow && <BottomSheet isOpen={panel.isOpen} onOpenChange={(o) => { if (!o) panel.onClose(); }} label={panel.title} padding={4}>{inside}</BottomSheet>}
    </>
  );
}
