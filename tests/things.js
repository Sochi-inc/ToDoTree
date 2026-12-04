// Things 3 send test. Things is reached through its URL scheme (things:///json), which only the Things app handles:
// the test catches the link the page would open and reads the JSON in it.
const { launch, settle } = require('./browser');
const nodePath = require('path');
const FILE = 'file://' + nodePath.resolve(__dirname, '..', 'index.html');

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { window.__opened = []; window.__thingsOpen = u => window.__opened.push(u); });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(FILE); await page.waitForTimeout(400);

  const status = () => page.textContent('#s-status');
  const change = fn => page.evaluate(`(() => { const d = window.__trees.data, find = t => { let r = null; for (const tr of d.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r; }; (${fn})(d, find); window.__trees.render(); window.__trees.save(); })()`);
  const sent = async () => {
    const u = await page.evaluate(() => window.__opened[window.__opened.length - 1]);
    const m = /^things:\/\/\/json\?reveal=true&data=(.*)$/.exec(u || '');
    return m ? JSON.parse(decodeURIComponent(m[1])) : null;
  };
  const nodeAt = t => page.evaluate(t => { const el = [...document.querySelectorAll('.node')].find(e => e.querySelector('.txt').textContent === t); const r = el.getBoundingClientRect(); return { x: r.x + r.width * 0.62, y: r.y + r.height * 0.4 }; }, t);
  const select = async t => { await page.keyboard.press('Escape'); await page.click('#fit'); await settle(page); const p = await nodeAt(t); await page.mouse.click(p.x, p.y); };   // the whole tree in view first

  // ---- the sample tree: every child has tasks, so they become headings ----
  await change((d, find) => {
    Object.assign(find('Delivery'), { due: '2026-06-01', tags: ['launch', 'Q3'], note: 'Ship it' });
    find('Assembly').children.push({ id: 'deep1', text: 'Solder', done: true, collapsed: false, children: [{ id: 'deep2', text: 'Check joints', done: false, collapsed: false, children: [] }] });
  });
  await page.click('#sendBtn');
  await page.click('#s-things');
  let d = await sent();
  log(/^Sent to Things: the project "Process: product development" with 10 to-dos under 5 headings\. If nothing opened/.test(await status()), 'status: ' + await status());
  const P = d && d[0];
  log(P && P.type === 'project' && P.attributes.title === 'Process: product development', 'one link: a new project named after the branch');
  const items = P ? P.attributes.items : [];
  log(JSON.stringify(items.filter(x => x.type === 'heading').map(x => x.attributes.title)) === '["Requirements","Design","Prototype","Testing and validation","Release"]' &&
    items[0].type === 'heading' && items[1].type === 'to-do' && items[1].attributes.title === 'Gather needs',
    'the children become headings, their children the to-dos under them, in order');
  const del = items.find(x => x.attributes.title === 'Delivery'), asm = items.find(x => x.attributes.title === 'Assembly');
  log(del && del.attributes.deadline === '2026-06-01' && del.attributes.tags === 'launch,Q3' && del.attributes.notes === 'Ship it' && del.attributes.completed === false,
    'deadline, tags and notes go with the to-do');
  log(asm && JSON.stringify(asm.attributes['checklist-items'].map(c => [c.attributes.title, c.attributes.completed])) === '[["Solder",false],["Solder › Check joints",false]]',
    'what is under a to-do becomes its checklist, deeper nodes with the path in their title');
  log(items.find(x => x.attributes.title === 'Gather needs').attributes.completed === true, 'done tasks are sent completed');

  // ---- a branch with tasks of its own next to groups: to-dos with checklists ----
  await change((d, find) => { find('Release').children.push({ id: 'l1', text: 'Party', done: false, collapsed: false, children: [] }); });
  await page.keyboard.press('Escape');
  await select('Prototype');
  await page.click('#sendBtn'); await page.click('#s-things');
  d = await sent();
  log(d[0].type === 'project' && d[0].attributes.title === 'Prototype' && JSON.stringify(d[0].attributes.items.map(x => x.type + ':' + x.attributes.title)) === '["to-do:Order components","to-do:Assembly"]',
    'a branch whose children are not all groups: they are to-dos (the selected branch only)');
  await page.keyboard.press('Escape');
  await select('Party');
  await page.click('#sendBtn'); await page.click('#s-things');
  d = await sent();
  log(d.length === 1 && d[0].type === 'to-do' && d[0].attributes.title === 'Party' && /the to-do "Party"/.test(await status()), 'a single task goes as a to-do');

  // ---- limits ----
  await page.keyboard.press('Escape');
  await change((d, find) => { const r = find('Party'); for (let i = 0; i < 251; i++) r.children.push({ id: 'b' + i, text: 'Box ' + i, done: false, collapsed: false, children: [] }); });
  await select('Party');
  const before = await page.evaluate(() => window.__opened.length);
  await page.click('#sendBtn'); await page.click('#s-things');
  log(/at most 250 to-dos at a time/.test(await status()) && await page.evaluate(() => window.__opened.length) === before, 'more than 250 to-dos: nothing is sent, the dialog says why');
  await page.keyboard.press('Escape');
  await change((d, find) => { const r = find('Party'); r.children = [{ id: 'c0', text: 'Crates', done: false, collapsed: false, children: r.children.slice(0, 120) }, { id: 'c1', text: 'Tape', done: false, collapsed: false, children: [] }]; });
  await select('Party');
  await page.click('#sendBtn'); await page.click('#s-things');
  d = await sent();
  log(d[0].attributes.items[0].attributes['checklist-items'].length === 100 && /checklists cut at 100 items/.test(await status()), 'a checklist longer than Things takes is cut, and the status says so');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll Things checks passed');
  process.exit(failed ? 1 : 0);
})();
