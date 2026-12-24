import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { BUTTON_SVG, buttonMarkdown } from '../src/button.js';
import { PAGE } from '../src/page.js';
import { fakeD1 } from './d1.js';

describe('Deploy to Flisk Ship button', () => {
  test('/button.svg is a cacheable SVG with its label for screen readers', async () => {
    const res = await handle(new Request('https://ship.flisk.si/button.svg'), { DB: fakeD1() });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/svg+xml');
    expect(res.headers.get('cache-control')).toContain('max-age=');
    const svg = await res.text();
    expect(svg).toBe(BUTTON_SVG);
    expect(svg).toContain('aria-label="Deploy to Flisk Ship"');
    expect(svg).toContain('height="32"');
    expect(svg).not.toMatch(/<script|href=/i);
  });

  test('the markdown links to the deploy page with the repo', () => {
    expect(buttonMarkdown('https://ship.flisk.si', 'AK-Lmn/Githolo')).toBe('[![Deploy to Flisk Ship](https://ship.flisk.si/button.svg)](https://ship.flisk.si/?repo=AK-Lmn/Githolo)');
  });

  test('the page keeps ?repo= across sign-in, fills the box and still waits for a click', () => {
    expect(PAGE).toContain("new URLSearchParams(location.search).get('repo')");
    expect(PAGE).toContain('if (linked) keepRepo(linked)');
    expect(PAGE).toContain("if (pending) $('repo').value = pending;");
    expect(PAGE).toContain('Press Deploy to put');
    // Nothing posts a deploy until the form is submitted.
    expect(PAGE.indexOf("post('/api/projects', { repo, target, flisk_project_id })")).toBeGreaterThan(PAGE.indexOf("$('f').onsubmit"));
  });
});
