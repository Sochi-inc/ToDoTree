// Accessibility: axe-core (WCAG 2.1 A and AA rules) on the app and on each dialog and menu, in light and dark, on a
// wide screen and on a phone. Serious and critical problems fail the suite; the others are listed.
const { launch, settle } = require('./browser');
const nodePath = require('path');
const FILE = 'file://' + nodePath.resolve(__dirname, '..', 'index.html');
const AXE = require.resolve('axe-core/axe.min.js');

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

async function check(page, name) {
  await page.addScriptTag({ path: AXE }).catch(() => {});
  const res = await page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }, resultTypes: ['violations'] });
    return r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map(n => n.target.join(' ') + (n.failureSummary ? ' — ' + n.failureSummary.split('\n').slice(1, 2).join(' ').trim() : '')) }));
  });
  const bad = res.filter(v => v.impact === 'serious' || v.impact === 'critical'), rest = res.filter(v => !bad.includes(v));
  log(!bad.length, name + (bad.length ? ': ' + bad.map(v => '\n    [' + v.impact + '] ' + v.id + ' (' + v.help + ')\n      ' + v.nodes.join('\n      ')).join('') : ''));
  for (const v of rest) console.log('     note [' + v.impact + '] ' + v.id + ': ' + v.nodes.join(' | '));
}

(async () => {
  const browser = await launch();
  for (const [w, h, theme] of [[1400, 900, 'light'], [1400, 900, 'dark'], [390, 844, 'light']]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce', colorScheme: theme });
    const page = await ctx.newPage();
    await page.goto(FILE); await settle(page);
    const tag = (w < 500 ? 'phone' : 'desktop') + ', ' + theme;
    await check(page, 'the app (' + tag + ')');
    const open = async (sel, name, how) => { await (how || (() => page.click(sel)))(); await page.waitForTimeout(150); await check(page, name + ' (' + tag + ')'); await page.keyboard.press('Escape'); await page.waitForTimeout(100); };
    await open('#showBtn', 'Show menu');
    await open('#lookBtn', 'Appearance menu');
    if (w < 500) {
      await open('#moreBtn', 'More sheet');
      await open('#dockSync', 'Sync and send');
      continue;
    }
    await open('#sendBtn', 'Sync and send');
    await open('#saveBtn', 'Save & share menu');
    await open('#treeBtn', 'Trees menu');
    await open(null, 'Import preview', async () => { const f = require('os').tmpdir() + '/a11y-import.md'; require('fs').writeFileSync(f, '# Trip\n- Book\n  - Pay\n'); await page.setInputFiles('#file', f); });
    for (const [id, name] of [['drive', 'Google Drive backup'], ['dropbox', 'Dropbox backup'], ['folder', 'Folder backup']])
      await open(null, name, async () => { await page.click('#saveBtn'); await page.click('#' + id); });
    await open(null, 'Export', async () => { await page.click('#saveBtn'); await page.click('#expBtn'); });
    await open(null, 'Templates', async () => { await page.click('#treeBtn'); await page.click('#tplBtn'); });
    await open('#agendaBtn', 'Agenda');
    await open(null, 'Fonts', async () => { await page.click('#lookBtn'); await page.click('#fontBtn'); });
    await open(null, 'Node card', async () => { await page.dblclick('.node:not(.root) .txt'); });
    await open(null, 'Node toolbar', async () => { await page.click('.node:not(.root) .txt'); });
    await ctx.close();
  }
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nNo serious accessibility problems');
  process.exit(failed ? 1 : 0);
})();
