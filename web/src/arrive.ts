// How a person arrives: a Deploy button links to /deploy?url=<address of the repo>, an older one to /?repo=owner/name, and
// another Flisk page can name the account it was opened with (#account=name). The repo is kept for this tab, across the sign-in and across GitHub's page where a person picks repositories.
//
// The press on a deploy button is the press on Deploy (ADR 0056), but only when Ship's server saw that a person pressed it on a page we
// know. Any other link only fills the repo in and waits: a link alone never starts anything.
import { isRepo, isWholeRepo, repoName } from './words.ts';

const PENDING = 'ship.pendingRepo';
const PRESSED = 'ship.pressed';
/** How long a press counts: enough to sign in with GitHub. */
const PRESS_LASTS_MS = 15 * 60_000;

/** `login` is who typed it. Signed out it is '' and is anyone's; a name kept by one person is not shown to the next. */
export function keepRepo(value: string, login = '') {
  const repo = repoName(value);
  if (isRepo(repo)) try { sessionStorage.setItem(PENDING, JSON.stringify({ repo, login })); } catch { /* storage is blocked: the person types it again */ }
}
export function keptRepo(login = ''): string {
  try {
    const kept = JSON.parse(sessionStorage.getItem(PENDING) ?? 'null') as { repo: string; login: string } | null;
    if (kept && (!kept.login || kept.login === login)) {
      // From the first person who sees it signed in, it is theirs.
      if (login && !kept.login) keepRepo(kept.repo, login);
      return kept.repo;
    }
    sessionStorage.removeItem(PENDING);
  } catch { /* an old or broken note is no note */ }
  return '';
}
// Whose it is does not matter yet: the form asks that again when it knows who is there.
const hasKept = () => { try { return Boolean(sessionStorage.getItem(PENDING)); } catch { return false; } };
export const forgetRepo = () => { try { sessionStorage.removeItem(PENDING); } catch { /* nothing was kept */ } };

/** Was the deploy of this repo already pressed, on a button in a README? Looking changes nothing, because a screen can be drawn twice. */
export function wasPressed(repo: string): boolean {
  try {
    const pressed = JSON.parse(sessionStorage.getItem(PRESSED) ?? 'null') as { repo: string; at: number } | null;
    return Boolean(pressed && pressed.repo === repo && Date.now() - pressed.at < PRESS_LASTS_MS);
  } catch { return false; }
}
/** The press is used up, so a reload does not press again. */
export const forgetPress = () => { try { sessionStorage.removeItem(PRESSED); } catch { /* nothing was kept */ } };
/** True once, when a button was pressed just now: a signed-out person goes straight to GitHub's sign-in. */
let isPressed = false;
export const tookPress = () => { const was = isPressed; isPressed = false; return was; };
/** What a button named when it is no repo, such as the address of a website. */
let unknown = '';
export const unknownLink = () => unknown;

/** The account another Flisk page named. It is only a suggestion: nothing switches without a press. */
let named = '';
export const cameAs = () => named;
export const signInUrl = (next: string) => `/auth/start?${named ? `switch=1&as=${named}&` : ''}next=${encodeURIComponent(next)}`;

/** True once, when the link that opened this tab named a repo, or GitHub sent the person back from picking repositories: someone who is signed in belongs at the form, not at their list. */
let linkedRepo = false;
export const tookLink = () => { const was = linkedRepo; linkedRepo = false; return was; };

/** Reads the address once, before the first screen, and cleans it. */
export function arrive() {
  // The page before this one kept a copy of the projects here. This one keeps none.
  try { localStorage.removeItem('ship.projects'); } catch { /* nothing was kept */ }
  named = /^#account=([A-Za-z0-9-]{1,39})$/.exec(location.hash)?.[1] ?? '';
  const query = new URLSearchParams(location.search);
  const isButton = /^\/deploy\/?$/.test(location.pathname);
  const linked = isButton ? query.get('url') : location.pathname === '/' ? query.get('repo') : null;
  if (linked && isRepo(repoName(linked))) {
    keepRepo(linked);
    linkedRepo = hasKept();
    try {
      sessionStorage.removeItem(PRESSED);
      if (isButton && linkedRepo && isWholeRepo(linked) && document.documentElement.dataset.click === 'yes') {
        sessionStorage.setItem(PRESSED, JSON.stringify({ repo: repoName(linked), at: Date.now() }));
        isPressed = true;
      }
    } catch { /* storage is blocked: the person presses Deploy */ }
  } else if (isButton) { forgetRepo(); unknown = (linked ?? '').slice(0, 200); linkedRepo = true; }
  // GitHub's page comes back to / with ?installation_id=...&setup_action=..., and the repo that asked for it is waiting.
  const isBack = location.pathname === '/' && query.has('setup_action');
  if (isBack) linkedRepo = hasKept();
  if (linked || named || isBack || isButton) history.replaceState(null, '', isButton ? '/' : location.pathname);
}
