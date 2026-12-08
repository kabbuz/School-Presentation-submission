// Automated browser checks for the presentation.
// Usage: node scripts/test.mjs            (needs Playwright + Chromium)
//   npm i -D playwright && npx playwright install chromium   (one-time setup)
// Optional: SHOTS=dir node scripts/test.mjs   saves a screenshot of every build step.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startServer } from './serve.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch {
  console.error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium');
  process.exit(2);
}

const PORT = 8123;
const BASE = `http://127.0.0.1:${PORT}/`;
const FILE_URL = pathToFileURL(fileURLToPath(new URL('../site/index.html', import.meta.url))).href;
const EXPECTED_STEPS = [0, 2, 3, 2, 6, 6, 3, 1];
const SOURCES = [
  'https://www.anthropic.com/research/building-effective-agents',
  'https://openai.com/business/guides-and-resources/a-practical-guide-to-building-ai-agents/',
  'https://arxiv.org/abs/2404.13501'
];
const SHOTS = process.env.SHOTS || '';

let failures = 0, passes = 0;
function check(name, ok, detail = '') {
  if (ok) { passes++; console.log(`  ok   ${name}`); }
  else { failures++; console.log(`  FAIL ${name}${detail ? ': ' + detail : ''}`); }
}

function watchErrors(page, list) {
  page.on('console', (m) => { if (m.type() === 'error') list.push(m.text()); });
  page.on('pageerror', (e) => list.push(e.message));
}

const state = (page) => page.evaluate(() => window.AIP.deck.state());
const ready = (page) => page.waitForFunction(() => window.AIP && window.AIP.deck && window.AIP.deck.state().slide >= 0);

// Every visible text box of the current slide must sit inside the 16:9 stage,
// above the control strip.
async function overflowReport(page) {
  return page.evaluate(() => {
    const stage = document.getElementById('stage').getBoundingClientRect();
    const scale = stage.width / 1920;
    const cur = document.querySelector('.slide.is-current');
    const bad = [];
    cur.querySelectorAll('h1,h2,h3,p,li,dt,dd,.dlabel,pre,.game-window,.code-panel,a').forEach((n) => {
      if (n.closest('.notes')) return;
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const r = n.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const x1 = (r.left - stage.left) / scale, y1 = (r.top - stage.top) / scale;
      const x2 = (r.right - stage.left) / scale, y2 = (r.bottom - stage.top) / scale;
      if (x1 < -1 || y1 < -1 || x2 > 1921 || y2 > 1030) bad.push(`${n.tagName}.${n.className} "${n.textContent.trim().slice(0, 30)}" [${x1|0},${y1|0},${x2|0},${y2|0}]`);
    });
    return bad;
  });
}

async function main() {
  const server = await startServer(PORT);
  const browser = await chromium.launch();
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });

  // ---------- 1. Navigation, builds, overflow ----------
  console.log('Navigation and layout (1920x1080)');
  {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    await ctx.addInitScript(() => {
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
    });
    const page = await ctx.newPage();
    const errors = [];
    watchErrors(page, errors);
    const resp = await page.goto(BASE + '?quality=full');
    await ready(page);
    check('served with the production Content Security Policy', /script-src 'self'/.test(resp.headers()['content-security-policy'] || ''));
    const maxSteps = await page.evaluate(() => window.AIP.deck.maxSteps);
    check('8 slides with the expected number of builds', JSON.stringify(maxSteps) === JSON.stringify(EXPECTED_STEPS), JSON.stringify(maxSteps));
    check('notes are hidden from the audience', await page.evaluate(() =>
      [...document.querySelectorAll('.notes')].every((n) => getComputedStyle(n).display === 'none')));

    let visited = 0, overflow = [];
    for (let guard = 0; guard < 60; guard++) {
      const s = await state(page);
      visited++;
      await page.waitForTimeout(s.slide === 5 ? 1400 : 900);
      if (s.step === s.steps) {
        const bad = await overflowReport(page);
        if (bad.length) overflow.push(`slide ${s.slide + 1}: ${bad.join('; ')}`);
      }
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/s${s.slide}-${s.step}.png` });
      if (s.slide === s.total - 1 && s.step === s.steps) break;
      await page.keyboard.press(guard % 2 ? 'Space' : 'ArrowRight');
    }
    const total = EXPECTED_STEPS.reduce((a, b) => a + b + 1, 0);
    check(`ArrowRight and Space visit all ${total} builds`, visited === total, `visited ${visited}`);
    check('no text outside the 16:9 stage or under the controls', overflow.length === 0, overflow.join('\n       '));

    await page.keyboard.press('ArrowLeft');
    let s = await state(page);
    check('ArrowLeft goes back one build', s.slide === 7 && s.step === 0, JSON.stringify(s));
    await page.keyboard.press('ArrowLeft');
    s = await state(page);
    check('ArrowLeft from a slide start goes to the last build of the previous slide', s.slide === 6 && s.step === 3, JSON.stringify(s));
    await page.keyboard.press('Home');
    s = await state(page);
    check('Home restarts the presentation', s.slide === 0 && s.step === 0);
    await page.keyboard.press('End');
    check('End goes to the last slide', (await state(page)).slide === 7);
    await page.keyboard.press('4');
    check('number keys jump to a slide', (await state(page)).slide === 3);
    await page.click('[data-cmd="restart"]', { force: true });
    check('restart button returns to the title', (await state(page)).slide === 0);
    await page.keyboard.press('r');
    check('R restarts as well', (await state(page)).slide === 0);

    await page.keyboard.press('b');
    check('B turns on the black screen', await page.evaluate(() => document.getElementById('blackout').classList.contains('is-on')));
    await page.keyboard.press('b');
    check('B turns it off again', !(await page.evaluate(() => document.getElementById('blackout').classList.contains('is-on'))));

    await page.keyboard.press('?');
    check('? opens the shortcut help', await page.evaluate(() => !document.getElementById('help').hidden));
    await page.keyboard.press('Escape');
    check('Escape closes the help', await page.evaluate(() => document.getElementById('help').hidden));

    await page.keyboard.press('l');
    check('L switches light mode on', await page.evaluate(() => document.documentElement.classList.contains('lite')));
    await page.keyboard.press('l');

    await page.keyboard.press('f');
    await page.waitForTimeout(400);
    check('F enters fullscreen', await page.evaluate(() => !!document.fullscreenElement));
    await page.keyboard.press('f');
    await page.waitForTimeout(400);
    check('F leaves fullscreen', await page.evaluate(() => !document.fullscreenElement));
    await page.click('[data-cmd="fullscreen"]', { force: true });
    await page.waitForTimeout(400);
    check('fullscreen button works', await page.evaluate(() => !!document.fullscreenElement));
    await page.evaluate(() => document.exitFullscreen());

    const themes = await page.evaluate(() => {
      const out = [];
      for (let i = 0; i < 8; i++) { window.AIP.deck.go(i, 0); out.push(document.documentElement.getAttribute('data-theme')); }
      window.AIP.deck.go(0, 0);
      return out.join(',');
    });
    check('slides 1-4 are violet, slides 5-8 green', themes === 'violet,violet,violet,violet,green,green,green,green', themes);
    check('the title slide shows the byline', /By Kasper/.test(await page.textContent('#s-title .title-by')));

    const links = await page.evaluate(() => [...document.querySelectorAll('.refs a')].map((a) => a.href));
    check('the three source links are exact', JSON.stringify(links) === JSON.stringify(SOURCES), links.join(', '));

    // FPS sample (informational: headless Chromium has no GPU, real laptops are faster)
    await page.keyboard.press('Home');
    const fps = await page.evaluate(() => new Promise((ok) => {
      let n = 0; const t0 = performance.now();
      const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else ok(n / ((performance.now() - t0) / 1000)); };
      requestAnimationFrame(f);
    }));
    console.log(`  info headless frame rate on the title slide: ${fps.toFixed(1)} fps`);

    const csp = await page.evaluate(() => window.__csp);
    check('nothing blocked by the Content Security Policy', csp.length === 0, csp.join(' | '));
    check('no console errors', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // ---------- 2. Deep link ----------
  console.log('Deep link');
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto(BASE + '#3.2');
    await ready(page);
    const s = await state(page);
    check('#3.2 opens slide 3, build 2', s.slide === 2 && s.step === 2, JSON.stringify(s));
    await page.close();
  }

  // ---------- 3. Presenter view ----------
  console.log('Presenter view');
  for (const [label, url, presenterUrl] of [
    ['http', BASE, BASE + 'presenter.html'],
    ['file://', FILE_URL, FILE_URL.replace(/index\.html$/, 'presenter.html')]
  ]) {
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    const main = await ctx.newPage();
    const errors = [];
    watchErrors(main, errors);
    await main.goto(url);
    await ready(main);
    const pres = await ctx.newPage();
    watchErrors(pres, errors);
    await pres.goto(presenterUrl);
    await pres.waitForFunction(() => /Slide 1 of 8/.test(document.getElementById('p-slide').textContent), null, { timeout: 5000 }).catch(() => {});
    check(`[${label}] presenter shows the current slide`, /Slide 1 of 8/.test(await pres.textContent('#p-slide')));
    check(`[${label}] presenter shows the notes`, /Hello everyone/.test(await pres.textContent('#p-notes')));
    await pres.click('[data-cmd="next"]');
    await main.waitForTimeout(400);
    check(`[${label}] presenter Next moves the presentation`, (await state(main)).slide === 1);
    await main.keyboard.press('ArrowRight');
    await pres.waitForTimeout(400);
    check(`[${label}] presenter follows the presentation`, /Build 1 of 2/.test(await pres.textContent('#p-build')));
    check(`[${label}] presenter highlights the notes for the current build`, /normal chatbot/.test(await pres.textContent('#p-notes .is-now')));
    check(`[${label}] no errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // ---------- 4. Screen sizes ----------
  console.log('Screen sizes');
  for (const [w, h] of [[1366, 768], [1280, 1024], [1024, 768], [2560, 1440], [844, 390]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto(BASE + '#5');
    await ready(page);
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => {
      const b = document.getElementById('stage').getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom, ratio: b.width / b.height };
    });
    const inside = r.l >= -0.5 && r.t >= -0.5 && r.r <= w + 0.5 && r.b <= h + 0.5;
    check(`${w}x${h}: 16:9 stage fits the screen`, inside && Math.abs(r.ratio - 16 / 9) < 0.01, JSON.stringify(r));
    await page.close();
  }
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.goto(BASE);
    await page.waitForTimeout(800);
    const info = await page.evaluate(() => ({
      doc: document.documentElement.classList.contains('doc-mode'),
      scroll: document.documentElement.scrollHeight > innerHeight * 3,
      wide: document.documentElement.scrollWidth <= innerWidth + 1
    }));
    check('phone portrait: readable document layout, no sideways scrolling', info.doc && info.scroll && info.wide, JSON.stringify(info));
    await page.close();
  }

  // ---------- 5. Fallbacks ----------
  console.log('Fallbacks');
  {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(BASE);
    const ok = await page.evaluate(() => {
      const slides = [...document.querySelectorAll('.slide')];
      return slides.length === 8 && slides.every((s) => getComputedStyle(s).opacity === '1' && getComputedStyle(s).visibility === 'visible');
    });
    check('without JavaScript every slide is readable as a document', ok);
    check('without JavaScript the static network image is shown', await page.evaluate(() => getComputedStyle(document.querySelector('.fallback-bg')).display === 'block'));
    await ctx.close();
  }
  {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const errors = [];
    watchErrors(page, errors);
    await page.goto(BASE);
    await ready(page);
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
    check('reduced motion: works without errors', errors.length === 0 && (await state(page)).slide > 0, errors.join(' | '));
    await ctx.close();
  }
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
    const page = await ctx.newPage();
    const errors = [];
    watchErrors(page, errors);
    await page.goto(BASE);
    await ready(page);
    await page.keyboard.press('ArrowRight');
    const ok = await page.evaluate(() => document.documentElement.classList.contains('no-canvas') && window.AIP.deck.state().slide === 1);
    check('no canvas support: static background, slides still work', ok && errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  {
    // A slow computer: throttle the CPU and expect the automatic switch to light mode.
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 8 });
    await page.goto(BASE);
    await ready(page);
    const switched = await page.waitForFunction(() => document.documentElement.classList.contains('lite'), null, { timeout: 15000 })
      .then(() => true, () => false);
    const msg = switched ? await page.textContent('#toast') : '';
    check('slow computer: switches to light mode by itself and says so', switched && /Light mode is on/.test(msg), msg);
    await page.close();
  }
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    watchErrors(page, errors);
    await page.goto(FILE_URL);
    await ready(page);
    await page.keyboard.press('ArrowRight');
    check('opens straight from a file (file://) without a server', (await state(page)).slide === 1 && errors.length === 0, errors.join(' | '));
    await page.close();
  }

  await browser.close();
  server.close();
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
