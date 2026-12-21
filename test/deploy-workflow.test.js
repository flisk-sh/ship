// .github/workflows/deploy.yml: what ADR 0011 promises about the deploy.
import { expect, test } from 'bun:test';

const yml = await Bun.file(new URL('../.github/workflows/deploy.yml', import.meta.url)).text();
const at = (s) => yml.indexOf(s);

test('the deploy goes through the shared deploy-worker workflow at main, so its fixes arrive with nothing to re-pin', () => {
  expect(yml).toMatch(/uses: flisk-sh\/\.github\/\.github\/workflows\/deploy-worker\.yml@main$/m);
});

test('the facts are regenerated from Fleet before the tests, and the migrations run before the deploy', () => {
  expect(at('bun scripts/sync-providers.mjs .fleet')).toBeGreaterThan(0);
  expect(at('bun scripts/sync-providers.mjs .fleet')).toBeLessThan(at('bun test test'));
  expect(yml).toContain('build: bunx wrangler@4 d1 migrations apply flisk-ship --remote && bun scripts/keep-hosts.mjs');
  expect(yml).toMatch(/database: false/);
});

test('it still runs once a day', () => {
  expect(yml).toMatch(/schedule:\n\s+- cron: /);
});
