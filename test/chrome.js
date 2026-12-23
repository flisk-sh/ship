// A small driver for the Chrome that is already on the computer, over its DevTools protocol, so no package is needed.
// Clicks and typing are real input events: a button that is covered or off the screen is not clicked.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PLACES = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
export const chromePath = PLACES.find((p) => p && existsSync(p)) || null;

export async function openChrome({ width, height, mobile = false }) {
  const profile = mkdtempSync(join(tmpdir(), 'ship-chrome-'));
  const proc = Bun.spawn([chromePath, '--headless=new', '--disable-gpu', '--no-first-run', '--disable-features=MacAppCodeSignClone', '--remote-debugging-port=0',
    // The pages link the Flisk Sans stylesheet on flisk.si. A test must not wait for the internet, so those hosts answer "not found" at once.
    '--host-resolver-rules=MAP flisk.si ~NOTFOUND, MAP raw.githubusercontent.com ~NOTFOUND',
    // GitHub's runners do not allow Chrome's own sandbox. The test opens only its own local server.
    ...(process.env.CI ? ['--no-sandbox'] : []), `--user-data-dir=${profile}`, 'about:blank'], { stdout: 'ignore', stderr: 'pipe' });
  const close = async () => { proc.kill(); await proc.exited; rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); };
  try {
    let said = '', port;
    const decoder = new TextDecoder();
    for await (const part of proc.stderr) {
      said += decoder.decode(part);
      port = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(said)?.[1];
      if (port) break;
    }
    if (!port) throw new Error(`Chrome did not start: ${said.slice(-500)}`);
    const tab = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = () => bad(new Error('no connection to Chrome')); });
    let n = 0;
    const waiting = new Map();
    const errors = []; // exceptions of the page's own script
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      const w = waiting.get(m.id);
      if (!w) return;
      waiting.delete(m.id);
      if (m.error) w.bad(new Error(m.error.message)); else w.ok(m.result);
    };
    const send = (method, params = {}) => new Promise((ok, bad) => { waiting.set(++n, { ok, bad }); ws.send(JSON.stringify({ id: n, method, params })); });
    const read = async (js) => {
      const r = await send('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    // A page that is just loading has no document to ask yet, so an error only means "not now".
    const until = async (js, what, ms = 8000) => {
      for (const end = Date.now() + ms; Date.now() < end; await Bun.sleep(50)) if (await read(js).catch(() => false)) return;
      throw new Error(`waited ${ms} ms for ${what}; the page says: ${await read('document.body.innerText').catch(() => '?')}`);
    };
    const click = async (selector) => {
      const q = JSON.stringify(selector);
      await until(`!!document.querySelector(${q}) && !document.querySelector(${q}).disabled`, selector);
      const at = await read(`(() => { const e = document.querySelector(${q}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, hit = document.elementFromPoint(x, y); return { x, y, free: !!hit && e.contains(hit) }; })()`);
      if (!at.free) throw new Error(`${selector} is covered or off the screen`);
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
    };
    const type = async (selector, text) => { await click(selector); await send('Input.insertText', { text }); };
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    return { close, errors, read, until, click, type, goto: (url) => send('Page.navigate', { url }) };
  } catch (e) { await close(); throw e; }
}
