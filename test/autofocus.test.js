// A visitor can type as soon as the page opens. One input a page, or the page would jump.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

test('the repository box, unless a repository waits in it, has the cursor when the page opens', () => {
  expect(readFileSync(new URL('../web/src/DeployForm.tsx', import.meta.url), 'utf8')).toMatch(/<RepoBox value=\{text\} hasAutoFocus=\{!waited\} /);
});

// The front page a visitor gets was left out: only the box of a signed-in person had the cursor.
test('every repository box has the cursor while it is empty, the one for a visitor too', () => {
  const boxes = readFileSync(new URL('../web/src/DeployForm.tsx', import.meta.url), 'utf8').match(/<RepoBox [^\n]*\/>/g);
  expect(boxes).toHaveLength(2);
  for (const box of boxes) expect(box).toContain('hasAutoFocus={!waited}');
});
