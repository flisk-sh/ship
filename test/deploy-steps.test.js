import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { deployError, deployStep } from '../src/deploy-steps.js';

const src = ['deploy', 'app-kinds', 'sevalla'].map((f) => readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8')).join('\n');

describe('the steps of a deploy, from its log', () => {
  test.each([
    ['', 0],
    ['start pod\npod p1 started', 0],
    ['start pod\nclone o/r', 1],
    ['clone o/r\nnode app: install, migrate and build (x)', 2],
    ['clone o/r\nthe app is in web\nstatic site: install and build', 2],
    ['clone o/r\nnode app: x\nstart the app\nwait for port 3000', 3],
    ['static site: install and build\nupload site to ship (kept there, no pod needed)', 3],
    ['target: Sevalla (x)\nstart Sevalla deployment', 2],
    ['start Sevalla deployment\nSevalla build done', 3],
  ])('%j is step %i', (log, step) => expect(deployStep(log)).toBe(step));

  test('the output of a failed build does not move the step', () => {
    const log = `clone o/r\nnode app: install\nerror: build failed: exit 1\n${'x\n'.repeat(60)}wait for port 3000`;
    expect(deployStep(log)).toBe(2);
    expect(deployError(log)).toBe('build failed: exit 1');
    expect(deployError(`error: ${'y'.repeat(900)}`)).toHaveLength(300);
    expect(deployError('live at x')).toBeNull();
  });

  // Renaming a log line would leave the page stuck on an earlier step.
  test.each(['clone ', 'node app: ', 'build jekyll site', 'static site: ', 'flisk up', 'start the app', 'wait for port ', 'upload site to ship', 'serve ', 'start Sevalla deployment', 'Sevalla build done'])('the deploy still logs %j', (line) => {
    expect(src.includes(`log('${line}`) || src.includes(`log(\`${line}`)).toBe(true);
  });
});
