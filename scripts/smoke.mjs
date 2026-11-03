// Smoke test for the built site. Run after `npm run build`:
//
//   npm run smoke
//
// It serves dist/ under /Cue/ (like GitHub Pages), opens it in headless
// Chrome and fails if:
//   - the page throws (e.g. a const used before it's declared in main.ts)
//   - the Content-Security-Policy blocks something (only the build has a CSP)
//   - a file is missing (404) or fails to load
//   - the sample deck doesn't render slides into the strip and the preview
//   - the presenter window doesn't open and show the current slide
//
// It uses the Chrome installed on the machine (GitHub's runners have one).
// To use another Chromium, set CHROME_PATH=/path/to/chrome.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const BASE = '/Cue/';
const TIMEOUT = 15_000;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

/** A tiny static server for dist/, mounted at /Cue/ like the live site. */
function serve() {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    if (path === '/' || path === BASE.slice(0, -1)) {
      res.writeHead(302, { Location: BASE }).end();
      return;
    }
    if (!path.startsWith(BASE)) {
      res.writeHead(404).end();
      return;
    }
    let file = normalize(join(DIST, path.slice(BASE.length)));
    if (!file.startsWith(DIST.replace(/[\\/]$/, '') + sep) && file !== DIST) {
      res.writeHead(403).end();
      return;
    }
    try {
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/** Collect everything that went wrong on a page. */
function watch(page, label, origin, problems) {
  const add = (msg) => problems.push(`[${label}] ${msg}`);
  const missing = new Set();
  page.on('pageerror', (err) => add(`page error: ${err.message}`));
  page.on('console', (m) => {
    // A 404 is reported once, below, with its URL
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) add(`console error: ${m.text()}`);
  });
  page.on('response', (r) => {
    if (r.url().startsWith(origin) && r.status() >= 400) {
      missing.add(r.url());
      add(`HTTP ${r.status()}: ${r.url()}`);
    }
  });
  page.on('requestfailed', (r) => {
    if (r.url().startsWith(origin) && !missing.has(r.url())) add(`failed to load: ${r.url()} (${r.failure()?.errorText})`);
  });
}

const server = await serve();
const origin = `http://127.0.0.1:${server.address().port}`;
const url = origin + BASE;

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
);
// A fresh profile: no saved decks, so Cue opens the sample deck.
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
// Report CSP violations by name (Chrome also logs them as console errors).
await context.addInitScript(() => {
  document.addEventListener('securitypolicyviolation', (e) => {
    console.error(`CSP blocked ${e.blockedURI || 'inline code'} (${e.violatedDirective})`);
  });
});

const problems = [];
const checks = [];
// Checks run in order; after one fails the rest are skipped, so a crash
// fails in seconds instead of waiting out every timeout.
const check = async (name, fn) => {
  if (problems.length) {
    checks.push(`skip  ${name}`);
    return;
  }
  try {
    await fn();
    checks.push(`ok    ${name}`);
  } catch (err) {
    checks.push(`FAIL  ${name}`);
    problems.push(`${name}: ${err.message.split('\n')[0]}`);
  }
};

try {
  const page = await context.newPage();
  watch(page, 'editor', origin, problems);

  await check('page loads', async () => {
    await page.goto(url, { waitUntil: 'load', timeout: TIMEOUT });
  });

  await check('editor shows the sample deck', async () => {
    await page.locator('.cm-content').waitFor({ timeout: TIMEOUT });
    const text = await page.locator('.cm-content').innerText();
    if (!text.trim()) throw new Error('the editor is empty');
  });

  await check('slides render in the strip', async () => {
    const thumbs = page.locator('.strip-list .thumb .slide');
    await thumbs.first().waitFor({ timeout: TIMEOUT });
    const n = await thumbs.count();
    if (n < 2) throw new Error(`expected several slides, found ${n}`);
    const words = (await thumbs.first().innerText()).trim();
    if (!words) throw new Error('the first slide has no text');
  });

  await check('preview shows a slide', async () => {
    await page.locator('.preview-frame .slide').first().waitFor({ timeout: TIMEOUT });
  });

  await check('presenter window opens and shows the slide', async () => {
    const [popup] = await Promise.all([
      context.waitForEvent('page', { timeout: TIMEOUT }),
      page.locator('button[data-act="presenter"]').click(),
    ]);
    watch(popup, 'presenter', origin, problems);
    await popup.locator('.pv-current .slide').waitFor({ timeout: TIMEOUT });
    await page.keyboard.press('Escape');
  });

  await check('presentation arrows preserve clicks and clear with navigation', async () => {
    await page.locator('button[data-act="play"]').click();
    await page.locator('.stage:not([hidden])').waitFor({ timeout: TIMEOUT });
    // Let the fullscreen viewport settle before drawing.
    await page.waitForTimeout(300);
    const count = page.locator('.hud-count');
    const before = await count.innerText();
    const arrows = page.locator('.stage-annotations path');
    const drag = async () => {
      await page.mouse.move(25, 25);
      await page.mouse.down();
      await page.mouse.move(650, 400, { steps: 12 });
      await page.mouse.up();
    };
    await drag();
    if (await arrows.count() !== 1) throw new Error('drag did not leave an arrow');
    if (await count.innerText() !== before) throw new Error('drag advanced the slide');
    await drag();
    if (await arrows.count() !== 2) throw new Error('second arrow was not retained');
    await page.keyboard.press('Space');
    if (await arrows.count()) throw new Error('Space did not clear annotations');
    if (await count.innerText() !== before) throw new Error('Space advanced the slide');
    await page.keyboard.press('Space');
    if (await count.innerText() !== before) throw new Error('Space without annotations advanced the slide');
    await drag();
    await page.locator('.stage [data-act="clear"]').click();
    if (await arrows.count()) throw new Error('clear control did not clear arrows');
    if (await count.innerText() !== before) throw new Error('clear control advanced slide');
    await drag();
    await page.mouse.click(700, 450);
    if (await count.innerText() === before) throw new Error('normal click did not advance');
    if (await arrows.count()) throw new Error('slide navigation left arrows behind');
    await drag();
    await page.locator('.stage [data-act="close"]').click();
    await page.locator('button[data-act="play"]').click();
    if (await arrows.count()) throw new Error('reopening retained old arrows');
    await page.keyboard.press('Escape');
  });

  await check('text drags highlight, background drags draw arrows, Space clears both', async () => {
    const editor = page.locator('.cm-content');
    await editor.click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.insertText('# Highlight **the important idea**\n\n\tStart with the idea you want people to remember. Highlight a passage as you speak, including **bold words** and *emphasis*, then continue across the next line without switching tools. The yellow ink should follow the text and leave the space between lines clear.\n\n---\n\n# Next slide');
    await page.locator('.strip-list .thumb h1').filter({ hasText: 'Highlight' }).waitFor();
    await page.locator('button[data-act="play"]').click();
    await page.waitForTimeout(300);
    const count = page.locator('.hud-count');
    await page.keyboard.press('Home');
    const before = await count.innerText();
    const highlights = page.locator('.stage-highlight rect');
    const arrows = page.locator('.stage-annotations path');
    const endpoints = async (selector) => page.locator(selector).evaluate((element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) if (walker.currentNode.textContent.trim()) nodes.push(walker.currentNode);
      const point = (node, offset) => {
        const range = document.createRange();
        range.setStart(node, offset);
        range.setEnd(node, offset + 1);
        const r = range.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      };
      return { start: point(nodes[0], 0), end: point(nodes.at(-1), nodes.at(-1).length - 1) };
    });
    const drag = async (start, end) => {
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(end.x, end.y, { steps: 12 });
      await page.mouse.up();
    };
    const heading = await endpoints('.stage-layer:last-child h1');
    await drag(heading.start, heading.end);
    if (!await highlights.count() || await arrows.count()) throw new Error('text drag did not choose highlighter');
    if (await count.innerText() !== before) throw new Error('highlight advanced the slide');
    await page.keyboard.press('Space');
    const paragraph = await endpoints('.stage-layer:last-child .slide p');
    await drag(paragraph.end, paragraph.start);
    const rows = await highlights.evaluateAll((rects) => new Set(rects.map((r) => Math.round(Number(r.getAttribute('y'))))).size);
    if (rows < 2) throw new Error('reverse highlight did not follow wrapped text');
    await drag({ x: 25, y: 25 }, heading.start);
    if (await arrows.count() !== 1) throw new Error('background drag switched tools when crossing text');
    await page.keyboard.down('Shift');
    await drag(heading.start, { x: 80, y: 80 });
    await page.keyboard.up('Shift');
    if (await arrows.count() !== 2) throw new Error('Shift-drag on text did not draw an arrow');
    await page.screenshot({ path: '/tmp/cue-highlighter.png' });
    await page.keyboard.press('Space');
    if (await highlights.count() || await arrows.count()) throw new Error('Space did not clear both annotation types');
    if (await count.innerText() !== before) throw new Error('Space advanced the slide');
    // A click on text remains ordinary slide navigation.
    await page.mouse.click(heading.end.x, heading.end.y);
    if (await count.innerText() === before) throw new Error('text click did not navigate');
    await page.keyboard.press('Escape');
  });

  // Let late errors (fonts, debounced renders and saves) surface
  await page.waitForTimeout(1000);
} finally {
  await browser.close();
  server.close();
}

console.log(`Smoke test: ${url}\n` + checks.join('\n'));
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n` + [...new Set(problems)].map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}
console.log('\nAll good.');
