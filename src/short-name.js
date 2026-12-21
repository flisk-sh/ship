// Short addresses: <name>.flisk.sh, which a project's owner asks for (ADR 0018, 0022). This file says which names are
// possible and suggests free ones (ADR 0019, 0020); who holds which name is in short-requests.js. The wildcard route *.flisk.sh/* brings them to this Worker.
import { RESERVED_HOSTS } from './reserved.generated.js';

export const SHORT_HOST = 'flisk.sh';
// A name in one of these states belongs to somebody.
export const HELD = "('waiting', 'approved', 'old', 'blocked')";
const MAX = 40;
const NAME = /^(?=.{3,40}$)[a-z0-9]+(-[a-z0-9]+)*$/;

// Never given out (ADR 0020): RESERVED_HOSTS are Flisk's own sites, renewed at each deploy; these are words a visitor would
// take for Flisk itself, or that Flisk may need.
const WORDS = ('www app apps api mail email smtp imap dns ftp admin root support help security status billing pay payment payments '
  + 'login signin signup signout auth sso oauth account accounts password verify wallet install get cli download downloads update updates '
  + 'docs blog news team jobs careers legal terms privacy abuse contact about pricing dashboard console store cdn static assets '
  + 'test staging dev canary preview').split(' ');
const RESERVED = new Set([...WORDS, ...RESERVED_HOSTS]);
// A visit to one of these that no project holds goes on to the Flisk site behind it.
export const isFliskSite = (name) => RESERVED_HOSTS.includes(name);

// Lookalikes (ADR 0020). Letters and digits that read alike become one, and hyphens go: sh1p, shlp and s-h-i-p all read as ship.
const ALIKE = { 0: 'o', 1: 'i', l: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b' };
const fold = (s) => s.replaceAll('-', '').replaceAll('rn', 'm').replaceAll('vv', 'w').replace(/[01l34578]/g, (c) => ALIKE[c]);
const FOLDED = new Set([...RESERVED].map(fold));
// Words of a page that asks for a password or money: refused as any part of a name, as in ship-login.
const SENSITIVE = new Set(('login logon signin signup signout auth sso oauth account accounts password passwords verify verification secure '
  + 'security wallet billing pay payment payments checkout invoice support helpdesk admin').split(' ').map(fold));
// Words that make a Flisk name look official: ship-app, chat-official.
const OFFICIAL = new Set('app apps web site website online official portal home hq team help dashboard console cloud status api www'.split(' ').map(fold));

export function isReserved(name) {
  const parts = name.split('-').map(fold);
  if (FOLDED.has(fold(name)) || fold(name).includes(fold('flisk'))) return true;
  if (parts.some((p) => SENSITIVE.has(p))) return true;
  return parts.length > 1 && parts.some((p) => FOLDED.has(p)) && parts.every((p) => FOLDED.has(p) || OFFICIAL.has(p));
}

export const shortDomainOf = (name) => (name ? `https://${name}.${SHORT_HOST}` : null);

// 'githolo' for githolo.flisk.sh, null for a host that is not under flisk.sh.
export function shortNameOfHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  return h.endsWith(`.${SHORT_HOST}`) ? h.slice(0, -SHORT_HOST.length - 1) : null;
}

// Why a name cannot be used, or null when it can.
export function checkName(name) {
  if (typeof name !== 'string' || !NAME.test(name)) return 'Use 3 to 40 lower-case letters, digits and single hyphens, like my-app.';
  if (isReserved(name)) return `${name} is reserved, or looks too much like a Flisk address.`;
  return null;
}

const clean = (s) => String(s).toLowerCase().split(/[^a-z0-9]/).filter(Boolean).join('-');
const withEnd = (base, end) => (end ? `${clean(base.slice(0, MAX - end.length - 1))}-${end}` : clean(base.slice(0, MAX)));

export const plainName = (repo) => withEnd(clean(repo), '');
export const nameWithLogin = (name, login) => withEnd(clean(name), clean(login));

// Up to three names that are free now: the wanted one first, then with the repository's owner, the person, and plain endings.
export async function suggestNames(db, wanted, { owner, login }) {
  const base = clean(wanted);
  if (!base) return [];
  const names = [...new Set(['', clean(owner), clean(login), 'app', 'site', '2', '3'].map((end) => withEnd(base, end)))].filter((n) => !checkName(n));
  if (!names.length) return [];
  const { results = [] } = await db.prepare(`SELECT name FROM short_names WHERE state IN ${HELD} AND name IN (${names.map(() => '?').join(', ')})`).bind(...names).all();
  const taken = new Set(results.map((r) => r.name));
  return names.filter((n) => !taken.has(n)).slice(0, 3);
}
