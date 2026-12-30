#!/usr/bin/env node
// Screenshot a page of the running app with headless Chrome, for PR test evidence.
//
//   node scripts/screenshot.mjs URL OUT.png [steps...] [--width 1400] [--height 1000] [--wait 3000]
//
// Steps run in the order given, and can repeat:
//   --scroll-to "text"    scroll the first heading (h1-h4, summary, legend) containing text to the top,
//                         leaving 80 px so the sticky app header does not cover it
//   --click "selector"    click the first element matching a CSS selector
//   --click-text "text"   click the first button or link whose text contains text
//   --click-row "text"    click the first table row containing text and scroll it into view
//
// Needs Node 22+ (built-in fetch and WebSocket) and google-chrome or chromium on PATH.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const [url, out, ...rest] = process.argv.slice(2);
if (!url || !out) {
  console.error('usage: node scripts/screenshot.mjs URL OUT.png [--scroll-to TEXT] [--click SELECTOR] [--click-text TEXT] [--click-row TEXT] [--width N] [--height N] [--wait MS]');
  process.exit(2);
}
const opt = {}, steps = [];
for (let i = 0; i < rest.length; i += 2) {
  const name = rest[i].replace(/^--/, '');
  if (['scroll-to', 'click', 'click-text', 'click-row'].includes(name)) steps.push([name, rest[i + 1]]);
  else opt[name] = rest[i + 1];
}
const width = Number(opt.width ?? 1400), height = Number(opt.height ?? 1000), wait = Number(opt.wait ?? 3000);
const port = 9300 + Math.floor(Math.random() * 500);
const browser = process.env.CHROME ?? 'google-chrome';
const chrome = spawn(browser, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${port}`,
  `--window-size=${width},${height}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let targets;
  for (let i = 0; i < 40 && !targets; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch { await sleep(250); }
  }
  if (!targets) throw new Error(`${browser} did not start`);
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = (expression) => send('Runtime.evaluate', { expression, returnByValue: true });
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  await sleep(wait);
  const scripts = {
    'scroll-to': (t) => `[...document.querySelectorAll('h1,h2,h3,h4,summary,legend')].find((h) => h.textContent.includes(${t}))`,
    click: (t) => `document.querySelector(${t})`,
    'click-text': (t) => `[...document.querySelectorAll('button,a')].find((b) => b.textContent.includes(${t}))`,
    'click-row': (t) => `[...document.querySelectorAll('tr')].find((r) => r.textContent.includes(${t}))`,
  };
  for (const [name, value] of steps) {
    const found = await evaluate(`(() => { const el = ${scripts[name](JSON.stringify(value))}; if (!el) return false;
      ${name === 'scroll-to' ? "el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -80);" : ''}
      ${name.startsWith('click') ? 'el.click();' : ''}
      ${name === 'click-row' ? "el.scrollIntoView({ block: 'center' });" : ''} return true; })()`);
    if (!found.result.result.value) console.error(`warning: --${name} "${value}" matched nothing`);
    await sleep(500);
  }
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log(out);
  ws.close();
} finally {
  chrome.kill();
}
