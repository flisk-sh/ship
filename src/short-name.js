// Short addresses: <name>.flisk.sh, picked by the project's owner (ADR 0018). Names are first come, first served, and a
// taken one is answered with free suggestions (ADR 0019). The wildcard route *.flisk.sh/* brings them to this Worker.
import { RESERVED_HOSTS } from './reserved.generated.js';

export const SHORT_HOST = 'flisk.sh';
export const SHORT_NAMES_PER_PERSON = 5;
const MAX = 40;
const NAME = /^(?=.{3,40}$)[a-z0-9]+(-[a-z0-9]+)*$/;

// Never given out (ADR 0020): RESERVED_HOSTS are Flisk's own sites, renewed at each deploy; these are words a visitor would
// take for Flisk itself, or that Flisk may need.
const WORDS = ('www app apps api mail email smtp imap dns ftp admin root support help security status billing pay payment payments '
  + 'login signin signup signout auth sso oauth account accounts password verify wallet install get cli download downloads update updates '
  + 'docs blog news team jobs careers legal terms privacy abuse contact about pricing dashboard console store cdn static assets '
  + 'test staging dev canary preview').split(' ');
const RESERVED = new Set([...WORDS, ...RESERVED_HOSTS]);
export const isReserved = (name) => RESERVED.has(name) || name.includes('flisk');

export const shortDomainOf = (name) => (name ? `https://${name}.${SHORT_HOST}` : null);

// 'githolo' for githolo.flisk.sh, null for a host that is not under flisk.sh.
export function shortNameOfHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  return h.endsWith(`.${SHORT_HOST}`) ? h.slice(0, -SHORT_HOST.length - 1) : null;
}

// Why a name cannot be used, or null when it can.
export function checkName(name) {
  if (typeof name !== 'string' || !NAME.test(name)) return 'Use 3 to 40 lower-case letters, digits and single hyphens, like my-app.';
  if (isReserved(name)) return `${name} is reserved by Flisk.`;
  return null;
}

export const slugOfShort = async (db, name) => (await db.prepare('SELECT slug FROM projects WHERE short = ? LIMIT 1').bind(name).first())?.slug || null;

const clean = (s) => String(s).toLowerCase().split(/[^a-z0-9]/).filter(Boolean).join('-');
const withEnd = (base, end) => (end ? `${clean(base.slice(0, MAX - end.length - 1))}-${end}` : clean(base.slice(0, MAX)));

// The plain name of this repository when another project holds it, so the page can say so before anyone types.
export async function takenName(db, repo, projectId) {
  const name = withEnd(clean(repo), '');
  return (await db.prepare('SELECT 1 AS taken FROM projects WHERE short = ? AND id <> ?').bind(name, projectId).first()) ? name : null;
}

// Up to three names that are free now: the wanted one first, then with the repository's owner, the person, and plain endings.
export async function suggestNames(db, wanted, { owner, login }) {
  const base = clean(wanted);
  if (!base) return [];
  const names = [...new Set(['', clean(owner), clean(login), 'app', 'site', '2', '3'].map((end) => withEnd(base, end)))].filter((n) => !checkName(n));
  if (!names.length) return [];
  const { results = [] } = await db.prepare(`SELECT short FROM projects WHERE short IN (${names.map(() => '?').join(', ')})`).bind(...names).all();
  const taken = new Set(results.map((r) => r.short));
  return names.filter((n) => !taken.has(n)).slice(0, 3);
}

// Gives the project this name, or removes its name (null). Answers { short } or { status, error, suggestions }.
export async function setShortName(db, project, login, name) {
  if (name === null) {
    await db.prepare('UPDATE projects SET short = NULL WHERE id = ?').bind(project.id).run();
    return { short: null };
  }
  const bad = checkName(name);
  if (bad) return { status: 400, error: bad, suggestions: typeof name === 'string' ? await suggestNames(db, name.slice(0, 100), { owner: project.owner, login }) : [] };
  const taken = async () => {
    const mine = await db.prepare('SELECT owner, repo FROM projects WHERE short = ? AND user_login = ?').bind(name, login).first();
    return {
      status: 409,
      error: mine ? `Your project ${mine.owner}/${mine.repo} already uses ${name}.` : `${name} is taken.`,
      suggestions: await suggestNames(db, name, { owner: project.owner, login }),
    };
  };
  if (await db.prepare('SELECT 1 AS taken FROM projects WHERE short = ? AND id <> ?').bind(name, project.id).first()) return taken();
  // The unique index decides between two people asking at the same moment.
  let res;
  try {
    res = await db.prepare(`UPDATE projects SET short = ? WHERE id = ?
      AND (SELECT COUNT(*) FROM projects WHERE user_login = ? AND short IS NOT NULL AND id <> ?) < ?`)
      .bind(name, project.id, login, project.id, SHORT_NAMES_PER_PERSON).run();
  } catch (e) {
    if (/unique/i.test(String(e?.message))) return taken();
    throw e;
  }
  if (!res.meta.changes) return { status: 409, error: `You already have ${SHORT_NAMES_PER_PERSON} short names. Remove one first.`, suggestions: [] };
  return { short: name };
}
