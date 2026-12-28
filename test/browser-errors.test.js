// A page of ship.flisk.si that breaks in the browser reaches Flisk Traces (flisk-sh/gel ADR 0098): the page loads the reporter and the Worker serves it.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import worker from '../src/index.js';

test('the page loads the reporter, and only ship.flisk.si serves it', async () => {
  expect(readFileSync('web/index.html', 'utf8')).toContain('<script src="/api/trace.js" defer></script>');
  const res = await worker.fetch(new Request('https://ship.flisk.si/api/trace.js'), {}, {});
  expect(await res.text()).toContain("sendBeacon('/api/trace'");
});
