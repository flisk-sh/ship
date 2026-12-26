// The parts of a portal that are a picture more than a form: the coloured opening of the first page, and cards with a coloured cover
// (docs/adr/0006-a-coloured-opening.md). The look comes from Voto. Astryx has no component for it, so this is the one file of the kit
// with class names; their rules are in kit/show.css. Everything a person types into or presses is still Astryx.
import { useContext, useState, type ReactNode } from 'react';
import { Layout, LayoutContent } from '@astryxdesign/core/Layout';
import { Heading } from '@astryxdesign/core/Text';
import { Theme } from '@astryxdesign/core/theme';
import { pictureUrl } from './config.ts';
import { PortalName, useTitle } from './Page.tsx';
import { theme } from './theme.ts';

const COLORS = ['blue', 'cyan', 'green', 'orange', 'pink', 'purple', 'teal', 'yellow'] as const;
export type CoverColor = (typeof COLORS)[number];

/** The same name always gets the same colour. */
export function colorOf(name: string): CoverColor {
  let n = 0;
  for (const ch of name) n = (n * 31 + (ch.codePointAt(0) ?? 0)) % 9973;
  return COLORS[n % COLORS.length] ?? 'blue';
}

/** One or two letters for a thing without a picture: "octo/shop" is S, "corner-bakery.com" is CB. */
export function lettersOf(name: string): string {
  const last = name.replace(/^https?:\/\/(www\.)?/, '').split('/').filter(Boolean).pop() ?? '';
  // The end of a domain says nothing: "corner-bakery.com" is its first part.
  const words = (last.split('.').find(Boolean) ?? '').match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.slice(0, 2).map((w) => [...w][0]).join('').toUpperCase() || '?';
}

export interface OpeningPageProps {
  title: string;
  lead: string;
  /** The colour of this portal. Each portal has its own, so a person sees at once where they are. */
  color: CoverColor;
  /** The address of a drawing: import it from an .svg file next to the page. It is decoration, so it is not read out. */
  picture: string;
  /** What a person does first: one box or one button. */
  action: ReactNode;
  /** Above the opening, for example a sign-in that did not finish. */
  notice?: ReactNode;
  children: ReactNode;
}

/** The first page for a visitor. The opening is bright in dark mode too, so what stands on it is drawn in the light theme. Every other page uses `Page`. */
export function OpeningPage({ title, lead, color, picture, action, notice, children }: OpeningPageProps) {
  useTitle(title, useContext(PortalName));
  return (
    <Layout height="fill" content={(
      <LayoutContent padding={0}>
        <div className="show-page">
          {notice && <div className="show-notice">{notice}</div>}
          <Theme theme={theme} mode="light"><div className="show-opening" data-color={color}>
            <div className="show-opening-in">
              <div className="show-opening-text">
                <Heading level={1}>{title}</Heading>
                <p className="show-lead">{lead}</p>
                <div className="show-action">{action}</div>
              </div>
              <div className="show-picture" aria-hidden="true"><img src={picture} alt="" /></div>
            </div>
          </div></Theme>
          <div className="show-rest">{children}</div>
        </div>
      </LayoutContent>
    )} />
  );
}

/** A part of the first page: a large heading, a line under it, and the cards or text. */
export function Part({ title, about, children }: { title: string; about?: string; children: ReactNode }) {
  return (
    <div className="show-part">
      <div className="show-part-head"><Heading level={2}>{title}</Heading>{about && <p className="show-about">{about}</p>}</div>
      {children}
    </div>
  );
}

/** Cards next to each other. When there is little room, each becomes a row. */
export function Covers({ columns = 3, children }: { columns?: 2 | 3 | 4; children: ReactNode }) {
  return <div className="show-covers"><div className="show-grid" data-columns={columns}>{children}</div></div>;
}

export interface CoverProps {
  title: string;
  /** Where the whole card leads. A card that only tells something has none. */
  href?: string;
  /** Says what opens, when the title alone does not: "Start with React". */
  label?: string;
  isExternal?: boolean;
  /** A picture of the Flisk family by its file name: 'ship'. Without one, or when it does not load, the card shows letters of the title. */
  picture?: string;
  color?: CoverColor;
  /** Next to the title: a status. */
  mark?: ReactNode;
  children?: ReactNode;
}

export function Cover({ title, href, label, isExternal, picture, color, mark, children }: CoverProps) {
  const [isLost, setIsLost] = useState(false);
  return (
    <div className="show-card" data-link={href ? 'yes' : undefined}>
      <div className="show-cover" data-color={color ?? colorOf(title)} aria-hidden="true">
        <span className="show-tile">{picture && !isLost ? <img src={pictureUrl(picture)} alt="" onError={() => setIsLost(true)} /> : lettersOf(title)}</span>
      </div>
      <div className="show-words">
        <div className="show-name">
          <Heading level={3}>{href ? <a href={href} aria-label={label} {...(isExternal ? { target: '_blank', rel: 'noopener' } : {})}>{title}</a> : title}</Heading>
          {mark}
        </div>
        {children}
      </div>
    </div>
  );
}
