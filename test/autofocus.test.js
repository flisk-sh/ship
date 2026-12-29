// A visitor can type as soon as the page opens. One input a page, or the page would jump.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

test('the repository box, unless a repository waits in it, has the cursor when the page opens', () => {
  expect(readFileSync(new URL('../web/src/DeployForm.tsx', import.meta.url), 'utf8')).toMatch(/<RepoBox value=\{text\} hasAutoFocus=\{!waited\} /);
});
