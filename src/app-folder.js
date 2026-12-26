// The folder of a repository that the app is in, when the person says so (ADR 0048). Without one Ship finds the app (src/find-app.js).
// It goes into shell commands inside double quotes, so only plain names: no quote, $, space, leading dash or "..".
const FOLDER = /^[A-Za-z0-9_][A-Za-z0-9._-]*(\/[A-Za-z0-9_][A-Za-z0-9._-]*)*$/;
const MOST = 200;

/** What the person typed, as the folder: './apps/web/' is 'apps/web'. '' is none, and null is no folder Ship can use. */
export function folderOf(typed) {
  if (typed === null || typed === undefined) return '';
  if (typeof typed !== 'string') return null;
  const folder = typed.trim().replace(/^(\.?\/)+/, '').replace(/\/+$/, '').replace(/^\.$/, '');
  return !folder || (folder.length <= MOST && FOLDER.test(folder)) ? folder : null;
}

// Written by the deploy that found several apps, and read back for the page, which offers them.
const FOUND = 'apps found in: ';
export const foundLine = (folders) => FOUND + folders.join(', ');
export function foundFolders(log) {
  const line = String(log || '').split('\n').find((l) => l.startsWith(FOUND));
  return line ? line.slice(FOUND.length).split(', ').filter((f) => f && folderOf(f) === f) : [];
}
