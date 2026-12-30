// A person presses a repository or a template instead of typing it (ADR 0059).
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { TEMPLATES } from '../web/src/words.ts';
import { parseRepo } from '../src/validate.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('the deploy form lists the repositories and the templates, and a press never deploys over an app', () => {
  const form = read('web/src/DeployForm.tsx');
  expect(form).toContain('<RepoPicks query={text} onPick={pick}');
  expect(form).toMatch(/const have = mine\.find\([\s\S]{0,80}\n\s*if \(have\) \{ go\([^\n]*return; \}\n\s*void press\(\)/);
});

test('every template is a repo that Ship accepts', () => {
  for (const t of TEMPLATES) expect([t.repo, Boolean(parseRepo(t.repo))]).toEqual([t.repo, true]);
});

test('the pages may ask GitHub for the list, and the privacy page says so', () => {
  expect(read('src/index.js')).toMatch(/connect-src [^;]*https:\/\/api\.github\.com/);
  expect(read('PRIVACY.md')).toContain('api.github.com');
});
