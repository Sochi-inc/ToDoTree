// The screenshots of the README (assets/screenshots/), taken from a realistic workspace:
//   node tools/screenshots.js
// Nothing leaves the machine: every request to another site is blocked, and the clock is fixed so dates look the same.
const { launch, settle } = require('../tests/browser');
const fs = require('fs'), nodePath = require('path');

const ROOT = nodePath.resolve(__dirname, '..'), OUT = nodePath.join(ROOT, 'assets', 'screenshots');
const FILE = 'file://' + nodePath.join(ROOT, 'index.html');
const NOW = new Date('2026-03-02T09:00:00Z');

const t = (id, text, more = {}, children = []) => ({ id, text, done: false, collapsed: false, ...more, children });
const done = (id, text, more = {}) => t(id, text, { done: true, ...more });
const DATA = {
  rev: 1, current: 'site', all: true, numbers: true, theme: 'light', style: 'studio', templates: [],
  trees: [
    { id: 'site', root: t('r-site', 'Website relaunch', {}, [
      t('disc', 'Discovery', {}, [done('d1', 'Stakeholder interviews'), done('d2', 'Analytics audit'), done('d3', 'Competitor review')]),
      t('design', 'Design', {}, [
        done('g1', 'Information architecture'),
        done('g2', 'Wireframes', { items: ['Home', 'Product', 'Pricing', 'Blog', 'Docs', 'Contact'].map(x => ({ t: x, d: true })) }),
        t('visual', 'Visual design', { prio: 3, due: '2026-02-27', tags: ['design'] }),
        t('review', 'Design review', { due: '2026-03-04', deps: ['visual'] })]),
      t('build', 'Build', {}, [
        t('front', 'Front end', {}, [
          t('fe', 'Components', { prio: 2, due: '2026-03-13', items: ['Header', 'Footer', 'Cards', 'Forms', 'Tables', 'Modals', 'Tabs', 'Toasts'].map((x, i) => ({ t: x, d: i < 3 })) }),
          done('resp', 'Responsive grid'),
          t('dark', 'Dark mode', { prio: 1, tags: ['frontend'] })]),
        t('back', 'Back end', {}, [
          t('cms', 'CMS setup', { start: '2026-03-02', due: '2026-03-10', tags: ['backend'] }),
          t('search', 'Search index', { due: '2026-03-16' }),
          t('img', 'Image pipeline', { note: 'Resize on upload, serve WebP.' })]),
        t('content', 'Content migration', {}, [
          t('urls', 'Map old URLs', { prio: 2, note: 'Before moving the posts.' }),
          t('posts', 'Move 120 blog posts', { deps: ['urls'] })]),
        t('a11y', 'Accessibility pass', {}, [t('audit', 'Audit with a screen reader', { deps: ['fe'] }), t('fixes', 'Fix contrast and focus')])]),
      t('launch', 'Launch', {}, [
        t('qa', 'QA and browser testing', { due: '2026-03-18' }),
        t('seo', 'SEO redirects', { prio: 1 }),
        t('live', 'Go live', { prio: 3, due: '2026-03-24', deps: ['qa'] }),
        t('blog', 'Announce on the blog', { due: '2026-03-25' }),
        t('watch', 'Watch the analytics', { rep: 'd', start: '2026-03-24' })])]) },
    { id: 'rhythm', root: t('r-rhythm', 'Team rhythm', {}, [
      t('weekly', 'Every week', {}, [
        t('w1', 'Monday planning', { rep: 'w', due: '2026-03-02' }),
        t('w2', 'Design critique', { rep: 'w', due: '2026-03-05' }),
        t('w3', 'Retrospective', { rep: 'w', due: '2026-03-06' })]),
      t('monthly', 'Every month', {}, [
        t('m1', 'Release notes', { rep: 'm', due: '2026-03-31' }),
        t('m2', 'Budget review', { rep: 'm', due: '2026-03-27', prio: 2 })])]) }]
};
// two synced branches: Build with Linear, the team rhythm with Todoist (no request is made: syncing is off)
const SYNC = { auto: false, svc: { linear: { token: 'lin_api_demo' }, todoist: { token: '0'.repeat(40) } }, links: [
  { id: 'l1', svc: 'linear', node: 'build', remote: 'demo-project', base: {}, title: { l: 'Build', r: 'Build' }, cursor: '' },
  { id: 'l2', svc: 'todoist', node: 'r-rhythm', remote: 'demo-project', base: {}, title: { l: 'Team rhythm', r: 'Team rhythm' }, cursor: '' }] };

async function page(browser, { width = 1600, height = 1000, theme = 'light', scale = 2, touch = false, extra = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: theme, reducedMotion: 'reduce', hasTouch: touch });
  await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await ctx.addInitScript(([d, s]) => {
    if (!localStorage.getItem('trees:v1')) { localStorage.setItem('trees:v1', JSON.stringify(d)); localStorage.setItem('trees:sync', JSON.stringify(s)); }
  }, [{ ...DATA, theme, ...extra }, SYNC]);
  const p = await ctx.newPage();
  await p.clock.setFixedTime(NOW);
  await p.goto(FILE); await settle(p);
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300); await settle(p);
  if (width > 700) {                                            // the second tree goes in the free space under the first one, as if dragged there
    await p.evaluate(() => {
      const A = window.__trees, k = A.data.view.k, box = t => [...document.querySelectorAll('.node')].find(n => n.querySelector('.txt').textContent === t).getBoundingClientRect();
      const r = box('Team rhythm'), left = box('Discovery'), row = box('Front end');
      const root = A.data.trees[1].root; root.dx = (left.left - r.left) / k; root.dy = (row.top - r.top) / k;
      A.render({ instant: true });
    });
    await settle(p);
    await p.evaluate(() => {                                    // then line up its leftmost node (not its root) with the first tree
      const A = window.__trees, k = A.data.view.k, els = [...document.querySelectorAll('.node')];
      const mine = ['Team rhythm', 'Every week', 'Monday planning', 'Design critique', 'Retrospective', 'Every month', 'Release notes', 'Budget review'];
      const minL = Math.min(...els.filter(n => mine.includes(n.querySelector('.txt').textContent)).map(n => n.getBoundingClientRect().left));
      const disc = els.find(n => n.querySelector('.txt').textContent === 'Discovery').getBoundingClientRect().left;
      A.data.trees[1].root.dx += (disc - minL) / k; A.render({ instant: true }); A.save();
    });
    await settle(p);
  }
  if (width > 700) await p.evaluate(() => {                     // fill the space right of the rail and under the bar
    const A = window.__trees, v = A.data.view, ns = [...document.querySelectorAll('.node')].map(n => n.getBoundingClientRect());
    const x0 = Math.min(...ns.map(r => r.left)), x1 = Math.max(...ns.map(r => r.right)), y0 = Math.min(...ns.map(r => r.top)), y1 = Math.max(...ns.map(r => r.bottom));
    const L = document.querySelector('#rail').getBoundingClientRect().right + 40, T = document.querySelector('#bar').getBoundingClientRect().bottom + 50, B = innerHeight - 90;
    const f = Math.min(1.3 / v.k, (innerWidth - 40 - L) / (x1 - x0), (B - T) / (y1 - y0));
    v.k *= f; v.x = L + (innerWidth - 40 - L - (x1 - x0) * f) / 2 - (x0 - v.x) * f; v.y = T - (y0 - v.y) * f;
    A.save();
  });
  if (width > 700) { await p.reload(); await settle(p); await p.evaluate(() => document.fonts.ready); await settle(p); }   // the app opens on the saved view
  return p;
}
const select = async (p, text) => {
  const b = await p.evaluate(text => { const r = [...document.querySelectorAll('.node')].find(n => n.querySelector('.txt').textContent === text).getBoundingClientRect(); return { x: r.x + r.width * 0.7, y: r.y + r.height / 2 }; }, text);
  await p.mouse.click(b.x, b.y); await p.waitForTimeout(200);
};
const shot = async (p, name) => { await p.screenshot({ path: nodePath.join(OUT, name + '.jpg'), type: 'jpeg', quality: 78 }); console.log('wrote assets/screenshots/' + name + '.jpg'); };   // JPEG: a fifth of the PNG's weight, the same on screen

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await launch();
  let p = await page(browser);
  await shot(p, 'hero');
  await p.click('#agendaBtn'); await p.waitForTimeout(300); await shot(p, 'agenda');
  await p.click('#agendaBtn');
  await select(p, 'Build'); await p.click('#sendBtn'); await p.waitForTimeout(300);
  await p.click('#s-nav [data-go="sv-linear"]'); await p.waitForTimeout(800); await shot(p, 'sync');
  await p.keyboard.press('Escape');
  await select(p, 'Front end'); await p.click('#saveBtn'); await p.click('#expBtn'); await p.waitForTimeout(400); await shot(p, 'export');
  await p.keyboard.press('Escape'); await p.mouse.click(1200, 900);
  await p.click('#lookBtn'); await p.waitForTimeout(300); await shot(p, 'look');
  await p.context().close();
  p = await page(browser, { theme: 'dark' }); await shot(p, 'dark'); await p.context().close();
  p = await page(browser, { width: 390, height: 844, scale: 2, touch: true, extra: { all: false, focus: 'launch' } }); await shot(p, 'phone');   // one branch in focus, as on a phone await p.context().close();
  await browser.close();
})();
