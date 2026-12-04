// Phones: the top bar keeps the tree, search, View and Agenda; the main actions are in a dock at the bottom and the
// rest in the More sheet, whose buttons press the ones of the top bar. Wider screens never show the dock.
const { launch, settle } = require('./browser');
const nodePath = require('path');
const FILE = 'file://' + nodePath.resolve(__dirname, '..', 'index.html');

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(FILE); await settle(page);
  const box = sel => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; }, sel);
  const nodes = () => page.$$eval('.node', ns => ns.length);

  // ---- layout ----
  const bar = await box('#bar');
  log(bar.r <= 390 && await page.evaluate(() => document.querySelector('#bar').scrollWidth <= document.querySelector('#bar').clientWidth + 1), 'the top bar fits the screen, nothing to scroll sideways');
  log(await page.isVisible('#treeChip') && await page.isVisible('#search') && await page.isVisible('#showBtn') && await page.isVisible('#lookBtn') && await page.isVisible('#agendaBtn'), 'it keeps the tree, search, Show, Appearance and Agenda');
  log(!(await page.isVisible('#undo')) && !(await page.isVisible('#saveBtn')) && !(await page.isVisible('#sendBtn')) && !(await page.isVisible('#tools')), 'the other buttons leave the top bar, the canvas tools are in the dock');
  const small = await page.$$eval('#bar button, #bar select', bs => bs.filter(b => { const r = b.getBoundingClientRect(); return r.width && r.height < 44; }).length);
  log(small === 0, 'the controls of the top bar are 44 px tall');
  const dock = await box('#dock');
  log(await page.isVisible('#dock') && dock.b <= 844 && dock.b > 800 && dock.x >= 0 && dock.r <= 390, 'the dock sits at the bottom, inside the screen');
  for (const s of ['#dock .dbtn', '#sheet .tile']) {
    const small = await page.$$eval(s, bs => bs.filter(b => { const r = b.getBoundingClientRect(); return r.width && (r.width < 44 || r.height < 44); }).length);
    log(small === 0, 'touch targets of ' + s + ' are at least 44 px');
  }

  // ---- the dock ----
  const n0 = await nodes();
  const onScreen = await page.evaluate(() => { const i = [...document.querySelectorAll('.node:not(.root)')].findIndex(n => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0; }); return i; });
  await page.click('.node:not(.root) >> nth=' + Math.max(0, onScreen)); await page.keyboard.press('Tab');   // a node that is on the screen await page.keyboard.type('From the phone'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
  await settle(page);
  log(await nodes() === n0 + 1 && !(await page.isDisabled('#dock [data-proxy="#undo"]')), 'after a change the dock\'s Undo is enabled');
  await page.tap('#dock [data-proxy="#undo"]'); await settle(page);
  log(await nodes() === n0 && !(await page.isDisabled('#dock [data-proxy="#redo"]')), 'Undo in the dock undoes, and Redo becomes available');
  await page.tap('#dock [data-proxy="#redo"]'); await settle(page);
  log(await nodes() === n0 + 1, 'Redo in the dock redoes');
  await page.tap('#dock [data-proxy="#fit"]'); await settle(page);
  const root = await box('.node.root');
  log(root.y > bar.b && root.b < dock.y, 'Fit keeps the tree between the top bar and the dock');
  await page.tap('#dockSync'); await page.waitForTimeout(100);
  log(await page.isVisible('#snd'), 'the dock\'s Sync button opens Sync and send');
  const nav = await box('#s-nav');
  log(nav.h < 70 && nav.w <= 390, 'on a phone the list of services becomes a row');
  await page.keyboard.press('Escape');

  // ---- the More sheet ----
  await page.tap('#moreBtn');
  log(await page.isVisible('#sheet') && await page.getAttribute('#moreBtn', 'aria-expanded') === 'true' && /^(Saved|Saving)/.test(await page.textContent('#sheetSaved')), 'More opens the sheet, with the save state');
  await page.tap('#sheet [data-proxy="#drive"]'); await page.waitForTimeout(100);
  log(await page.isHidden('#sheet') && await page.isVisible('#drv'), 'a tile closes the sheet and opens what it stands for (Google Drive)');
  await page.keyboard.press('Escape');
  await page.tap('#moreBtn'); await page.tap('#sheet [data-proxy="#theme"]');
  log(await page.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'the Theme tile switches the theme');
  await page.tap('#moreBtn'); await page.keyboard.press('Escape');
  log(await page.isHidden('#sheet'), 'Esc closes the sheet');
  await page.tap('#moreBtn'); await page.mouse.click(195, 100);
  log(await page.isHidden('#sheet'), 'tapping outside closes it too');
  await page.evaluate(() => window.__trees.barState(document.querySelector('#drive'), 'ok'));
  log(await page.evaluate(() => document.querySelector('#sheet [data-proxy="#drive"]').classList.contains('ok')), 'the backup tiles show the same state dot as the buttons they stand for');

  // ---- the View menu and the font picker fit a phone ----
  for (const [btn, pop, name] of [['#showBtn', '#showPop', 'Show'], ['#lookBtn', '#lookPop', 'Appearance']]) {
    await page.tap(btn);
    const b = await box(pop);
    log(await page.isVisible(pop) && b.x >= 0 && b.r <= 390 && b.b <= 844, 'the ' + name + ' menu fits the screen');
    await page.keyboard.press('Escape');
  }
  await page.keyboard.press('Escape');
  await page.tap('#search'); await page.keyboard.type('Design');
  log((await box('#search')).w > 120 && (await box('#bar')).r <= 390, 'search opens wide when tapped, inside the bar');
  await page.keyboard.press('Escape');

  // ---- wider screens never show the dock ----
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(100);
  log(!(await page.isVisible('#dock')) && await page.isVisible('#undo') && await page.isVisible('#sendBtn'), 'on a wider screen the dock is gone and the full top bar is back');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll phone checks passed');
  process.exit(failed ? 1 : 0);
})();
