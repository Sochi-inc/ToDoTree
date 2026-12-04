// Visual regression: screenshots of the main screens compared pixel by pixel with the reference images in
// tests/visual/*.png. Fonts and anti-aliasing differ between machines, so the references come from the Playwright
// container that CI uses (mcr.microsoft.com/playwright, see .github/workflows/test.yml):
//   node tests/visual.js            compare; differences are written to tests/visual/__out__/ (name.actual.png, name.diff.png)
//   node tests/visual.js --update   write the references from this machine (do it in the same container)
// CI uploads __out__ when the job fails: when a change of the look is wanted, the .actual.png files there are the
// new references (copy them over tests/visual/<name>.png).
const pw = require('playwright');
const fs = require('fs'), nodePath = require('path');
const { PNG } = require('pngjs');
const FILE = 'file://' + nodePath.resolve(__dirname, '..', 'index.html');
const DIR = nodePath.join(__dirname, 'visual'), OUT = nodePath.join(DIR, '__out__');
const UPDATE = process.argv.includes('--update');
const TOLERANCE = 0.002;                  // share of pixels that may differ (anti-aliasing noise)
const FONTS = [
  { id: 'inter', family: 'Inter', subsets: ['latin'], weights: [400, 500, 600, 700], styles: ['normal'], category: 'sans-serif', license: 'OFL-1.1' },
  { id: 'lora', family: 'Lora', subsets: ['latin'], weights: [400, 700], styles: ['normal'], category: 'serif', license: 'OFL-1.1' }
];

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

async function shot(page, name) {
  await page.waitForFunction(() => window.__trees && !window.__trees.busy, null, { timeout: 5000, polling: 'raf' });
  await page.waitForTimeout(250);
  const buf = await page.screenshot({ animations: 'disabled', caret: 'hide' });
  const ref = nodePath.join(DIR, name + '.png');
  if (UPDATE) { fs.writeFileSync(ref, buf); console.log('wrote ' + nodePath.relative(process.cwd(), ref)); return; }
  fs.mkdirSync(OUT, { recursive: true });
  if (!fs.existsSync(ref)) { fs.writeFileSync(nodePath.join(OUT, name + '.actual.png'), buf); log(false, name + ': no reference image yet (run with --update)'); return; }
  const a = PNG.sync.read(fs.readFileSync(ref)), b = PNG.sync.read(buf);
  if (a.width !== b.width || a.height !== b.height) { fs.writeFileSync(nodePath.join(OUT, name + '.actual.png'), buf); log(false, name + ': size changed'); return; }
  const { default: pixelmatch } = await import('pixelmatch');
  const diff = new PNG({ width: a.width, height: a.height });
  const n = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.1 });
  const share = n / (a.width * a.height), ok = share <= TOLERANCE;
  if (!ok) { fs.writeFileSync(nodePath.join(OUT, name + '.actual.png'), buf); fs.writeFileSync(nodePath.join(OUT, name + '.diff.png'), PNG.sync.write(diff)); }
  log(ok, name + ' (' + (share * 100).toFixed(3) + '% of the pixels differ)');
}

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  const browser = await pw.chromium.launch();                     // Playwright's own Chromium, the same everywhere
  const scenes = async (w, h, theme, prefix, steps) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, colorScheme: theme, reducedMotion: 'reduce',
      locale: 'en-US', timezoneId: 'UTC', hasTouch: w < 500 });
    // nothing from the network: the font list is a fixed one, everything else fails (font previews fall back)
    await ctx.route(/^https?:\/\//, rt => /api\.fontsource\.org/.test(rt.request().url())
      ? rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(FONTS) }) : rt.abort());
    const page = await ctx.newPage();
    await page.clock.setFixedTime(new Date('2026-03-02T09:00:00Z'));
    await page.goto(FILE);
    for (const [name, fn] of steps) { if (fn) await fn(page); await shot(page, prefix + '-' + name); }
    await ctx.close();
  };
  const esc = p => p.keyboard.press('Escape');
  await scenes(1280, 800, 'light', 'desktop-light', [
    ['app', null],
    ['appearance-menu', p => p.click('#lookBtn')],
    ['save-menu', async p => { await esc(p); await p.click('#saveBtn'); }],
    ['export', async p => { await p.click('#expBtn'); await p.waitForTimeout(200); }],
    ['sync', async p => { await esc(p); await p.click('#sendBtn'); }],
    ['drive', async p => { await esc(p); await p.click('#saveBtn'); await p.click('#drive'); }],
    ['fonts', async p => { await esc(p); await p.click('#lookBtn'); await p.click('#fontBtn'); await p.waitForSelector('.fopt[data-id=lora]'); await p.click('.fopt[data-id=lora]'); }],
    ['card', async p => { await esc(p); await p.dblclick('.node:not(.root) .txt'); }]
  ]);
  await scenes(1280, 800, 'dark', 'desktop-dark', [['app', null], ['sync', p => p.click('#sendBtn')]]);
  await scenes(390, 844, 'light', 'phone-light', [['app', null], ['more', p => p.tap('#moreBtn')], ['sync', async p => { await esc(p); await p.tap('#dockSync'); }]]);
  await browser.close();
  console.log(UPDATE ? '\nReference images written' : failed ? '\n' + failed + ' FAILED (see tests/visual/__out__)' : '\nEvery screen looks as expected');
  process.exit(failed ? 1 : 0);
})();
