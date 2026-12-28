import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

test('a new account with no project sees the three steps, not only an empty box', () => {
  const home = readFileSync(new URL('../web/src/pages/Home.tsx', import.meta.url), 'utf8');
  expect(home).toContain('Your first live link in three steps');
});
