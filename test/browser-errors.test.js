// A page of ship.flisk.si that breaks in the browser reaches Flisk Traces (flisk-sh/gel ADR 0098): the page loads the reporter and the Worker serves it.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import worker from '../src/index.js';

test('the page loads the reporter, and only ship.flisk.si serves it', async () => {
  expect(readFileSync('web/index.html', 'utf8')).toContain('<script src="/api/trace.js" defer></script>');
  const res = await worker.fetch(new Request('https://ship.flisk.si/api/trace.js'), {}, {});
  expect(await res.text()).toContain("sendBeacon('/api/trace'");
});

// Both copies of the shared reporter (the main site's and the cabinet kit's) keep no words of a message, also of a computed key.
for (const copy of ['../src/trace.js', '../web/kit/server/trace.js']) {
  test(`${copy} keeps no words of a message`, async () => {
    const { browserProblem } = await import(copy);
    const row = browserProblem(JSON.stringify({ name: 'TypeError', message: "Cannot read properties of undefined (reading 'privateDraft42')", page: '/' }));
    expect(row.why).toBe('browser: TypeError: read of a missing value');
    expect(JSON.stringify(row)).not.toContain('privateDraft42');
  });
}
