// src/service-token.js is an exact copy of worker/src/service-token.js in flisk-sh/connectors (its ADR 0127). Never edit it here.
//   bun scripts/sync-service-token.mjs           takes the current version
//   bun scripts/sync-service-token.mjs --check   fails when the copy differs (CI)
import { readFileSync, writeFileSync } from 'node:fs';

const SOURCE = 'https://raw.githubusercontent.com/flisk-sh/connectors/main/worker/src/service-token.js';
const COPY = new URL('../src/service-token.js', import.meta.url);

const res = await fetch(SOURCE, { signal: AbortSignal.timeout(20_000) });
if (!res.ok) throw new Error(`flisk-sh/connectors answered ${res.status}`);
const source = await res.text();
if (!process.argv.includes('--check')) {
  writeFileSync(COPY, source);
  console.log('src/service-token.js is up to date');
} else if (readFileSync(COPY, 'utf8') !== source) {
  console.error('src/service-token.js differs from flisk-sh/connectors. Run: bun scripts/sync-service-token.mjs');
  process.exit(1);
} else {
  console.log('src/service-token.js matches flisk-sh/connectors');
}
