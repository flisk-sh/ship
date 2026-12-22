import { describe, expect, test } from 'bun:test';
import { PAGE } from '../src/page.js';
import { DEFAULT_STOP_AFTER_MINUTES } from '../src/overview.js';
import { whyNot } from '../src/fleet-providers.js';

// The browser behaviour is checked with a real browser run (see the PR). These guard the parts that must not regress.
describe('the page', () => {
  test('the form recovers when Ship cannot be reached, and says so', () => {
    expect(PAGE).toContain('Could not reach Ship. Check your connection and try again.');
    expect(PAGE).toContain('status: 0');
  });
  test('project and service cards can be reached and opened from the keyboard', () => {
    expect(PAGE).toContain('tabindex="0" role="button" data-id=');
    expect(PAGE).toContain("e.key === 'Enter' || e.key === ' '");
  });
  test('the start page says what Ship is and its limits before anyone signs in', () => {
    expect(PAGE.match(/<h1>/g)).toHaveLength(1);
    for (const s of ['Public repos only', 'Apps go to sleep', 'Data does not last', 'name="description"', 'property="og:image"']) expect(PAGE).toContain(s);
  });
  test('the sleep time on the start page is the one Ship uses', () => {
    expect(PAGE).toContain(`stops after ${DEFAULT_STOP_AFTER_MINUTES} minutes`);
  });
  test('a pasted GitHub address becomes owner/repo', () => {
    const src = PAGE.match(/function repoName[^]*?\n}\n/)[0];
    const repoName = new Function(src + 'return repoName;')();
    for (const v of ['octo/shop', ' octo/shop/ ', 'https://github.com/octo/shop', 'github.com/octo/shop.git', 'https://www.github.com/octo/shop/tree/main/docs?x=1#a']) expect(repoName(v)).toBe('octo/shop');
    // Anything else goes to the server as typed, which refuses it.
    expect(repoName('https://example.com/octo/shop')).toBe('https://example.com/octo/shop');
  });
  test('nothing on the page is only promised', () => {
    expect(PAGE).not.toContain('Coming soon');
  });
  test('a saved project carries nothing of what its deploy said', () => {
    const unread = new Function(PAGE.match(/const unread = [^\n]+/)[0] + ' return unread;')();
    const saved = JSON.parse(JSON.stringify(unread({ id: 'p1', deployId: 'd1', status: 'failed', log: 'old', step: 1, reason: 'old' })));
    expect(saved).toEqual({ id: 'p1', deployId: 'd1', status: 'failed', log: '' });
    expect(PAGE).toContain('JSON.stringify({ account, projects: projects.map(unread) })');
  });
  test('a repo typed before sign-in is kept', () => {
    expect(PAGE).toContain("keepRepo($('repo').value); location.href = signIn");
  });
  test('the provider a new person is pointed to is one Ship can use', () => {
    expect(PAGE).toContain("const FIRST = 'upstash'");
    expect(whyNot('upstash')).toBeNull();
  });
  test('a hidden tab asks for nothing, and nothing repeats faster than every 3 seconds', () => {
    expect(PAGE).toContain('if (!document.hidden && Date.now() - asked >=');
    expect(PAGE).not.toContain('setInterval');
  });
  test('sign out leaves no projects in the browser', () => {
    expect(PAGE).toContain("form.action = '/auth/logout'");
    expect(PAGE).toContain('localStorage.removeItem(KEY)');
  });
  test('a session that ended offers sign-in instead of a bare error', () => {
    expect(PAGE).toContain('if (created.status === 401) return askSignIn();');
  });
  test('a deploy still building after a reload keeps updating its card', () => {
    expect(PAGE).toContain("projects.filter((p) => !done(p.status)).forEach(poll);");
  });
  test('a server error on the deploy poll is retried, not reported as a missing deploy', () => {
    expect(PAGE).toContain("if (!res.ok && res.status !== 401 && res.status !== 404) { msg('Ship could not read this deploy. Retrying...'); again(true); return; }");
  });
  test('touch targets are at least 40px tall', () => {
    expect(PAGE).toContain('button,.proj,.tab,input{min-height:40px}');
    expect(PAGE).toContain('.dom a{display:inline-block;min-height:40px;line-height:40px}');
  });
  test('a tab opened in the background asks for nothing, then at once when it is first looked at', async () => {
    const code = PAGE.slice(PAGE.indexOf('let asked = 0'), PAGE.indexOf('function forget()'));
    const page = { hidden: true, addEventListener: (_, f) => { page.look = f; } };
    let asks = 0;
    const keepFresh = new Function('document', 'projects', 'done', 'nextCheck', 'refresh', 'setTimeout', code + ' return keepFresh;')(page, [], () => true, new Map(), () => { asks++; }, () => {});
    page.hidden = false; page.look(); // not known yet whether anyone is signed in
    expect(asks).toBe(0);
    page.hidden = true; await keepFresh();
    expect(asks).toBe(0);
    page.hidden = false; page.look();
    expect(asks).toBe(1);
    page.look(); await keepFresh(); // the answer is seconds old
    expect(asks).toBe(1);
  });
  test('button labels reach 4.5:1 (white on #6d5ce8 is 4.83:1; the old accent was 3.33:1)', () => {
    expect(PAGE).toContain('button{background:var(--btn);color:#fff;');
    expect(PAGE).toContain('--btn:#6d5ce8');
  });
  test('the repo field has an accessible name (a placeholder is not a label)', () => {
    expect(PAGE).toMatch(/<input id="repo" aria-label="[^"]+"/);
  });
  test('the side panel width comes from the stylesheet, so the phone rule can take it to full width', () => {
    // An inline width beats the max-width media rule: on a phone the open panel took 380px and squeezed the list to nothing.
    expect(PAGE).not.toMatch(/id="side" style="/);
    expect(PAGE).toContain('@media (max-width:760px){aside{display:none}.side{width:100%}');
    // With the panel open on a phone, the list is hidden so the panel gets the whole width.
    expect(PAGE).toContain('.main:has(.side.open) .canvas{display:none}');
  });
  test('the share tab makes no billing claim the code does not back', () => {
    expect(PAGE).not.toContain('billed to the provider account');
  });
  test('header Ship, Projects, and flisk.si are keyboard-focusable links (#24)', () => {
    expect(PAGE).toContain('<a class="logo" href="/"');
    expect(PAGE).toContain('<a href="#projects"');
    expect(PAGE).toContain('<a class="muted" href="https://flisk.si"');
  });
  test('a project has a Secrets tab that saves values through the secrets API and can redeploy', () => {
    expect(PAGE).toContain('data-tab="secrets"');
    expect(PAGE).toContain("api('/api/projects/' + p.id + '/secrets', { method: 'PUT'");
    expect(PAGE).toContain("post('/api/projects/' + p.id + '/deploy')");
    expect(PAGE).toContain('type="password" aria-label="Secret value"');
  });
});
