// How a person arrives: a Deploy button links here with ?repo=owner/name, and another Flisk page can name the account it was opened with
// (#account=name). The repo is kept for this tab, across the sign-in and across GitHub's page where a person picks repositories, and the
// deploy still waits for a press: a link alone never starts anything.
import { isRepo, repoName } from './words.ts';

const PENDING = 'ship.pendingRepo';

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
  const linked = location.pathname === '/' ? new URLSearchParams(location.search).get('repo') : null;
  if (linked) { keepRepo(linked); linkedRepo = hasKept(); }
  // GitHub's page comes back to / with ?installation_id=...&setup_action=..., and the repo that asked for it is waiting.
  const isBack = location.pathname === '/' && new URLSearchParams(location.search).has('setup_action');
  if (isBack) linkedRepo = hasKept();
  if (linked || named || isBack) history.replaceState(null, '', location.pathname);
}
