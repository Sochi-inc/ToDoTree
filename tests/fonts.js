// Fonts: the View menu opens the font picker, the catalogue and the font files come from Fontsource / jsDelivr (here
// fake routes serving tests/fixtures/pacifico-latin-400.woff2), the chosen font is used on the page and kept in
// IndexedDB, so it is still there after a reload without network.
const { launch, settle } = require('./browser');
const fs = require('fs'), nodePath = require('path');
const FILE = 'file://' + nodePath.resolve(__dirname, '..', 'index.html');
const WOFF2 = fs.readFileSync(nodePath.join(__dirname, 'fixtures', 'pacifico-latin-400.woff2'));
const LIST = [
  { id: 'pacifico', family: 'Pacifico', subsets: ['latin', 'latin-ext'], weights: [400], styles: ['normal'], category: 'handwriting', license: 'OFL-1.1' },
  { id: 'pacific-serif', family: 'Pacific Serif', subsets: ['latin'], weights: [400, 700], styles: ['normal'], category: 'serif', license: 'OFL-1.1' },
  { id: 'noto-sans-jp', family: 'Noto Sans JP', subsets: ['japanese'], weights: [400], styles: ['normal'], category: 'sans-serif', license: 'OFL-1.1' },
  { id: 'material-icons', family: 'Material Icons', subsets: ['latin'], weights: [400], styles: ['normal'], category: 'icons', license: 'Apache-2.0' },
  { id: 'broken-font', family: 'Broken Font', subsets: ['latin'], weights: [400], styles: ['normal'], category: 'sans-serif', license: 'OFL-1.1' },
  ...Array.from({ length: 70 }, (_, i) => ({ id: 'sans-' + i, family: 'Sample Sans ' + String(i).padStart(2, '0'), subsets: ['latin'], weights: [400], styles: ['normal'], category: 'sans-serif', license: 'OFL-1.1' }))
];

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
  let online = true, apiCalls = 0, fileCalls = [];
  await ctx.route('https://api.fontsource.org/**', rt => { apiCalls++; return online ? rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(LIST) }) : rt.abort(); });
  await ctx.route('https://cdn.jsdelivr.net/fontsource/**', rt => {
    const u = rt.request().url(); fileCalls.push(u);
    if (!online) return rt.abort();
    if (/broken-font/.test(u)) return rt.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: 'no' });
    return rt.fulfill({ contentType: 'font/woff2', headers: { 'access-control-allow-origin': '*' }, body: WOFF2 });
  });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(FILE); await settle(page);

  const status = () => page.textContent('#fo-status');
  const rootWidth = () => page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('.node.root .txt')); return r.getBoundingClientRect().width; });   // the title's own width (the node may keep its maximum width and wrap)
  const nodeFont = () => page.evaluate(() => getComputedStyle(document.querySelector('.node')).fontFamily);
  const bodyFont = () => page.evaluate(() => getComputedStyle(document.body).fontFamily);

  // ---- the default look and the entry in the View menu ----
  log(await page.evaluate(() => document.documentElement.dataset.style) === 'studio', 'a new start uses the Studio style');
  await page.click('#lookBtn');
  log(await page.textContent('#fontName') === 'IBM Plex Sans', 'the Appearance menu shows the font in use (the built-in IBM Plex Sans)');
  await page.click('#fontBtn');
  log(await page.isVisible('#fontd') && await page.isHidden('#lookPop'), 'Font opens the font picker and closes the menu');
  await page.waitForFunction(() => /All fonts/.test(document.querySelector('#fo-list').textContent));
  const featured = await page.$$eval('#fo-list .fopt', os => os.length);
  log(/Featured/.test(await page.textContent('#fo-list')) && featured >= 12 + 60 && /All fonts · 73/.test(await page.textContent('#fo-list')),
    'featured fonts first, then the catalogue: only fonts with Latin letters, no icon fonts (73), 60 at a time');
  log(await page.isVisible('#fo-more') && /Show 13 more/.test(await page.textContent('#fo-more')), 'a button shows the next ones');
  await page.click('#fo-more');
  log(await page.$$eval('#fo-list .fopt', os => os.length) === 12 + 73 && !(await page.$('#fo-more')), 'and then every font is listed');
  log(apiCalls === 1, 'the catalogue is downloaded once');

  await page.fill('#fo-q', 'pacif');
  await page.waitForFunction(() => /2 fonts/.test(document.querySelector('#fo-list').textContent));
  log(JSON.stringify(await page.$$eval('#fo-list .fn', ns => ns.map(n => n.textContent))) === '["Pacific Serif","Pacifico"]', 'search finds fonts by name (no featured list while searching)');
  await page.click('#fo-cats [data-c=handwriting]');
  log(JSON.stringify(await page.$$eval('#fo-list .fn', ns => ns.map(n => n.textContent))) === '["Pacifico"]' && await page.getAttribute('#fo-cats [data-c=handwriting]', 'aria-pressed') === 'true',
    'the kind of font narrows the list');
  await page.fill('#fo-q', 'zzz'); await page.waitForFunction(() => /No font matches/.test(document.querySelector('#fo-list').textContent));
  log(true, 'no match: the list says so');
  await page.fill('#fo-q', 'pacifico'); await page.click('#fo-cats [data-c=""]');
  await page.waitForSelector('.fopt[data-id=pacifico]');

  // ---- choose and use it ----
  const before = await rootWidth();
  await page.click('.fopt[data-id=pacifico]');
  log(await page.textContent('#fo-name') === 'Pacifico' && /Handwriting · 1 weight · OFL-1.1/.test(await page.textContent('#fo-meta')) && await page.getAttribute('.fopt[data-id=pacifico]', 'aria-pressed') === 'true',
    'clicking a font shows its preview and details');
  log(!(await page.isDisabled('#fo-apply')) && await page.isDisabled('#fo-reset'), 'it can be applied; there is nothing to reset yet');
  fileCalls = [];
  await page.click('#fo-apply');
  await page.waitForFunction(() => /in use/.test(document.querySelector('#fo-status').textContent));
  log(/^Pacifico is in use, and kept for offline use/.test(await status()) && fileCalls.length === 1 && /pacifico@latest\/latin-400-normal\.woff2$/.test(fileCalls[0]),
    'Use this font downloads its file (the closest weight to each one the app uses, here only 400): ' + await status());
  await settle(page);
  log(/^Pacifico/.test(await nodeFont()) && /^Pacifico/.test(await bodyFont()) && await page.evaluate(() => document.fonts.check('16px Pacifico')), 'the whole app uses it');
  const after = await rootWidth();
  log(Math.abs(after - before) > 3, 'the nodes are measured again with the new font (root title ' + Math.round(before) + ' → ' + Math.round(after) + ' px)');
  log(await page.textContent('#fo-apply') === 'In use' && await page.isDisabled('#fo-apply') && /In use/.test(await page.textContent('.fopt[data-id=pacifico]')), 'the picker marks it as in use');
  await page.keyboard.press('Escape');
  log(await page.isHidden('#fontd'), 'Esc closes the picker');
  await page.click('#lookBtn');
  log(await page.textContent('#fontName') === 'Pacifico' && /Whole app/.test(await page.textContent('#fontSub')), 'the View menu shows it');
  await page.keyboard.press('Escape');

  // ---- offline: the stored file is used ----
  online = false; fileCalls = [];
  await page.reload(); await settle(page);
  await page.waitForFunction(() => document.fonts.check('16px Pacifico'), null, { timeout: 5000 }).catch(() => {});
  await settle(page);
  log(await page.evaluate(() => document.fonts.check('16px Pacifico')) && /^Pacifico/.test(await nodeFont()) && Math.abs(await rootWidth() - after) < 1 && !fileCalls.length,
    'after a reload without network the font comes from the browser, not from the server');

  // ---- nodes only ----
  online = true;
  await page.click('#lookBtn'); await page.click('#fontBtn');
  await page.click('#fo-scope [data-s=nodes]');
  log(!(await page.isDisabled('#fo-apply')), 'changing where it is used can be applied');
  await page.click('#fo-apply'); await page.waitForFunction(() => /on the nodes/.test(document.querySelector('#fo-status').textContent));
  await settle(page);
  log(/^Pacifico/.test(await nodeFont()) && !/Pacifico/.test(await bodyFont()), '"Nodes only": the nodes use it, the rest of the app keeps the built-in font');

  // ---- a download that fails ----
  await page.fill('#fo-q', 'broken'); await page.waitForSelector('.fopt[data-id=broken-font]'); await page.click('.fopt[data-id=broken-font]');
  await page.click('#fo-apply'); await page.waitForFunction(() => /Could not/.test(document.querySelector('#fo-status').textContent));
  log(/Could not download Broken Font: the font server answered 404/.test(await status()) && await page.evaluate(() => window.__trees.data.font.id) === 'pacifico',
    'a font that cannot be downloaded is not used, and the dialog says why');

  // ---- back to the built-in font ----
  await page.click('#fo-reset');
  await settle(page);
  const stored = () => page.evaluate(() => new Promise(res => { const r = indexedDB.open('todotree-fonts'); r.onsuccess = () => { const q = r.result.transaction('files').objectStore('files').getAllKeys(); q.onsuccess = () => { r.result.close(); res(q.result.length); }; }; }));
  let keys = -1; for (let i = 0; i < 20 && keys !== 0; i++) { keys = await stored(); if (keys) await page.waitForTimeout(100); }
  log(await page.evaluate(() => window.__trees.data.font) === null && !/Pacifico/.test(await nodeFont()) && keys === 0 && /Back to the built-in font/.test(await status()),
    'Use the built-in font goes back to it and deletes the stored files');
  await page.keyboard.press('Escape');

  // ---- offline catalogue ----
  online = false;
  await page.reload(); await settle(page);
  await page.click('#lookBtn'); await page.click('#fontBtn');
  await page.waitForFunction(() => /needs a connection/.test(document.querySelector('#fo-list').textContent));
  log(await page.$$eval('#fo-list .fopt', os => os.length) === 12, 'offline the full list needs a connection, the featured fonts are still listed');
  await page.click('.fopt[data-id=fraunces]'); await page.click('#fo-apply');
  await page.waitForFunction(() => /Could not/.test(document.querySelector('#fo-status').textContent));
  log(/no connection/.test(await status()) && await page.evaluate(() => window.__trees.data.font) === null, 'and choosing one offline says there is no connection');
  await page.keyboard.press('Escape');

  // ---- data that comes from elsewhere ----
  const bad = await page.evaluate(() => window.__trees.normalize ? [window.__trees.normalize({ trees: [], font: { id: '../x', family: 'X', category: 'serif' } }).font,
    window.__trees.normalize({ trees: [], font: { id: 'lora', family: 'Lo"ra', category: 'serif', weights: [400, 9999, 'x'], scope: 'odd' } }).font] : null);
  log(bad && bad[0] === null && JSON.stringify(bad[1]) === '{"id":"lora","family":"Lora","category":"serif","weights":[400],"scope":"all"}', 'an invalid font in saved data is dropped or cleaned');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll font checks passed');
  process.exit(failed ? 1 : 0);
})();
