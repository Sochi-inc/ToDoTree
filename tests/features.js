// Newer features, end to end: multiple selection, dependencies, focus, copy/paste, templates, agenda and reminders,
// exports and imports (OPML, FreeMind, Mermaid, calendar, images), storage in IndexedDB, two tabs at once, accessibility
// and, with Chromium, the installable offline app served by `npm start`.
const { launch, settle, name: browserName } = require('./browser');
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), nodePath = require('path');
const root = nodePath.resolve(__dirname, '..');
const fileUrl = require('url').pathToFileURL(nodePath.join(root, 'index.html')).href;

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const iso = days => new Date(Date.now() - new Date().getTimezoneOffset() * 60000 + days * 864e5).toISOString().slice(0, 10);
const tmp = name => nodePath.join(os.tmpdir(), 'todotree-' + process.pid + '-' + name);

// A fake Notification API: records what would be shown
const FAKE_NOTIFICATIONS = () => {
  window.__notes = [];
  window.Notification = class {
    constructor(title, o) { window.__notes.push({ title, body: o && o.body }); }
    close() {}
    static get permission() { return 'granted'; }
    static requestPermission() { return Promise.resolve('granted'); }
  };
};

function helpers(page) {
  const nodes = async () => (await settle(page), page.$$eval('.node', ns => ns.map(n => { const r = n.getBoundingClientRect(); return { id: n.dataset.id, t: n.querySelector('.txt').textContent, x: r.x, y: r.y, w: r.width, h: r.height }; })));
  const find = async text => (await nodes()).find(n => n.t === text);
  const model = text => page.evaluate(t => {
    for (const tr of window.__trees.data.trees) { const f = n => (n.text === t ? n : n.children.map(f).find(Boolean)); const r = f(tr.root); if (r) return JSON.parse(JSON.stringify(r)); }
    return null;
  }, text);
  const clear = async () => { await page.mouse.click(1390, 750); await page.waitForTimeout(60); };
  const onScreen = n => n && n.x > 0 && n.y > 110 && n.x + n.w < 1400 && n.y + n.h < 740;
  const click = async (text, mods) => {
    let n = await find(text);
    if (!onScreen(n)) { await page.click('#fit'); await page.waitForTimeout(250); n = await find(text); }   // bring it into view
    if (!n) throw new Error('node not on screen: ' + text);
    for (const m of mods || []) await page.keyboard.down(m);
    await page.mouse.click(n.x + n.w * 0.62, n.y + n.h * 0.4);
    for (const m of mods || []) await page.keyboard.up(m);
    await page.waitForTimeout(120);
  };
  const select = async text => { await clear(); await click(text); };
  const allIds = () => page.evaluate(() => { const ids = []; for (const t of window.__trees.data.trees) (function w(n) { ids.push(n.id); n.children.forEach(w); })(t.root); return ids; });
  const download = async (id, asBuffer) => {
    if (!(await page.isVisible('#exp'))) { await page.click('#saveBtn'); await page.click('#expBtn'); }
    await page.click('#' + id); await page.waitForTimeout(150);                 // the format: the preview shows what will be saved
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#e-dl')]);
    const p = await d.path(), buf = fs.readFileSync(p);
    return { name: d.suggestedFilename(), data: asBuffer ? buf : buf.toString('utf8') };
  };
  const importText = async (fileName, text) => { const p = tmp(fileName); fs.writeFileSync(p, text); await page.setInputFiles('#file', p); await page.waitForSelector('#impd:not([hidden])'); await page.click('#i-go'); await page.waitForTimeout(400); fs.unlinkSync(p); };
  return { nodes, find, model, clear, click, select, allIds, download, importText };
}

async function newPage(ctx, errors, tag) {
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(tag + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(tag + ' console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  return page;
}

(async () => {
  const browser = await launch();
  const errors = [];

  // ================= main scenario =================
  {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 800 }, reducedMotion: 'reduce', acceptDownloads: true });
    await ctx.addInitScript(FAKE_NOTIFICATIONS);
    const page = await newPage(ctx, errors, 'main');
    const h = helpers(page);
    await page.goto(fileUrl); await page.waitForTimeout(400);
    await page.click('#fit'); await page.waitForTimeout(200);

    // ---------- accessibility ----------
    const aria = await page.evaluate(() => {
      const items = [...document.querySelectorAll('.node')], by = t => items.find(n => n.querySelector('.txt').textContent === t);
      return { tree: document.querySelector('#world').getAttribute('role'), all: items.every(n => n.getAttribute('role') === 'treeitem'),
        lvl: by('Requirements').getAttribute('aria-level'), exp: by('Requirements').getAttribute('aria-expanded'), leaf: by('Assembly').hasAttribute('aria-expanded'),
        pos: by('Design').getAttribute('aria-posinset') + '/' + by('Design').getAttribute('aria-setsize') };
    });
    log(aria.tree === 'tree' && aria.all && aria.lvl === '2' && aria.exp === 'true' && !aria.leaf && aria.pos === '2/5', 'accessibility: the canvas is a tree with levels, positions and expanded states');
    await h.select('Design');
    log(/Design/.test(await page.textContent('#sr')), 'accessibility: the selected node is announced');

    // ---------- multiple selection ----------
    await h.select('Requirements'); await h.click('Release', ['Shift']);
    const sel = await page.evaluate(() => ({ sel: document.querySelectorAll('.node.sel').length, msel: document.querySelectorAll('.node.msel').length, count: document.querySelector('#tbCount').textContent }));
    log(sel.sel === 1 && sel.msel === 1 && sel.count === '2 selected', 'Shift+click selects a second node (' + sel.count + ')');
    await page.keyboard.press('Delete'); await page.waitForTimeout(200);
    log(!(await h.find('Requirements')) && !(await h.find('Release')), 'Delete removes every selected branch');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
    log(!!(await h.find('Requirements')) && !!(await h.find('Release')), 'a single undo brings them all back');
    await h.select('Test plan'); await h.click('Documentation', ['Shift']);
    await page.keyboard.press('Space'); await page.waitForTimeout(150);
    log((await h.model('Test plan')).done && (await h.model('Documentation')).done, 'Space marks every selected node as done');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150);

    // ---------- the node toolbar: icons with a name and a shortcut, colours and More under the row ----------
    await h.select('Assembly');
    const tbInfo = await page.evaluate(() => {
      const b = [...document.querySelectorAll('#tb .row .tbi')].filter(x => !x.hidden);
      return { n: b.length, named: b.every(x => (x.getAttribute('aria-label') || x.querySelector('input')) && x.dataset.tip), w: document.querySelector('#tb').getBoundingClientRect().width };
    });
    log(tbInfo.n >= 10 && tbInfo.named && tbInfo.w < 520, 'the toolbar is a compact row of named icons (' + Math.round(tbInfo.w) + ' px)');
    await page.click('#tb [data-a=color]');
    log(await page.isVisible('#sw'), 'the colour button opens the colours');
    await page.click('#sw .sw:nth-child(3)'); await page.waitForTimeout(150);
    log(!!(await h.model('Assembly')).color && await page.isHidden('#sw'), 'picking one colours the node and closes them');
    await page.click('#tb [data-a=prio]'); await page.waitForTimeout(120);
    log((await h.model('Assembly')).prio === 1 && /Low/.test(await page.textContent('#tb [data-a=prio]')), 'the flag sets the priority and shows it');
    await page.fill('#due', '2026-12-31'); await page.waitForTimeout(150);
    log((await h.model('Assembly')).due === '2026-12-31' && /31/.test(await page.textContent('#dueLbl')), 'the calendar sets the due date and shows it');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
    await page.waitForTimeout(150);

    // ---------- dependencies ----------
    await h.select('Test plan');
    await page.click('#tb [data-a=link]');
    log(await page.evaluate(() => document.body.classList.contains('picking')), '"Wait for…" starts picking the other node');
    await h.click('Assembly'); await page.waitForTimeout(150);
    const asm = await h.model('Assembly');
    let tp = await h.model('Test plan');
    log(tp.deps && tp.deps[0] === asm.id, 'Test plan now waits for Assembly');
    const blk = await page.evaluate(() => { const el = [...document.querySelectorAll('.node')].find(n => n.querySelector('.txt').textContent === 'Test plan'); return { b: el.classList.contains('blocked'), chip: el.querySelector('.chip.blk') && el.querySelector('.chip.blk').textContent, arrows: document.querySelectorAll('#links path.dep:not(.ok)').length }; });
    log(blk.b && /waits for 1/.test(blk.chip) && blk.arrows === 1, 'the waiting node is marked and an arrow is drawn');
    // the arrow: it ends just outside the waiting node and runs straight into one of its sides, around the other nodes
    const arrow = await page.evaluate(() => {
      const p = document.querySelector('#links>path.dep'), L = p.getTotalLength(), m = p.getScreenCTM();
      const at = l => { const q = p.getPointAtLength(l); return { x: m.a * q.x + m.e, y: m.d * q.y + m.f }; };
      const rect = t => [...document.querySelectorAll('.node')].find(n => n.querySelector('.txt').textContent === t).getBoundingClientRect();
      const end = at(L), before = at(L - 4), r = rect('Test plan');
      const gap = Math.max(r.left - end.x, end.x - r.right, r.top - end.y, end.y - r.bottom);
      const others = [...document.querySelectorAll('.node')].filter(n => !['Test plan', 'Assembly'].includes(n.querySelector('.txt').textContent)).map(n => n.getBoundingClientRect());
      let crossed = 0;
      for (let i = 1; i < 100; i++) { const q = at(L * i / 100); if (others.some(o => q.x > o.left && q.x < o.right && q.y > o.top && q.y < o.bottom)) crossed++; }
      const head = () => { const h = getComputedStyle(document.querySelector('#m-dep path')); return h.stroke === 'none' && h.opacity === '1'; };
      const html = document.documentElement, style = html.dataset.style, clean = [head()];
      for (const s of ['brutal', 'bold']) { html.dataset.style = s; clean.push(head()); }
      html.dataset.style = style;
      return { gap, straight: Math.abs(end.x - before.x) < 0.5 || Math.abs(end.y - before.y) < 0.5, crossed, clean: clean.every(Boolean),
        ends: p.getAttribute('marker-start') + ' ' + p.getAttribute('marker-end') };
    });
    log(arrow.gap > 0 && arrow.gap < 6 && arrow.straight, 'the arrow ends just outside the waiting node, straight into its side (gap ' + arrow.gap.toFixed(1) + ')');
    log(arrow.crossed === 0, 'the arrow goes around the other nodes');
    log(arrow.clean && /m-dot/.test(arrow.ends) && /m-dep/.test(arrow.ends), 'a dot where it starts, a head where it ends, untouched by the styles of the tree links');
    log(await page.evaluate(() => { const r = [...document.querySelectorAll('.node')].find(n => n.querySelector('.txt').textContent === 'Test plan'); return /<marker[^>]*>.*<path/.test(window.__trees.sceneSvg().svg) && !!r; }), 'the picture export draws the arrow head too');
    await h.select('Assembly'); await page.click('#tb [data-a=link]'); await h.click('Test plan');
    log(!(await h.model('Assembly')).deps && /wait for each other/.test(await page.textContent('#toast')), 'a loop between two nodes is refused');
    await h.select('Assembly'); await page.click('#tb [data-a=link]'); await h.click('Prototype');
    log(!(await h.model('Assembly')).deps, 'waiting for a node of its own branch is refused');
    await h.select('Assembly'); await page.keyboard.press('Space'); await page.waitForTimeout(150);
    log(await page.evaluate(() => document.querySelectorAll('#links path.dep.ok').length === 1 && !document.querySelector('.node.blocked')), 'once Assembly is done the arrow turns green and nothing waits');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
    const tpN = await h.find('Test plan');
    await h.clear(); await page.mouse.dblclick(tpN.x + tpN.w * 0.62, tpN.y + tpN.h * 0.4); await page.waitForTimeout(200);
    log(/Assembly/.test(await page.textContent('#c-deps')), 'the card lists what the node waits for');
    await page.click('#c-deps button'); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    log(!(await h.model('Test plan')).deps, 'the card can remove a dependency');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
    log((await h.model('Test plan')).deps.length === 1, 'undo restores it');

    // ---------- focus ----------
    await h.select('Prototype'); await page.keyboard.press('f'); await page.waitForTimeout(300);
    let shown = (await h.nodes()).map(n => n.t).sort();
    log(shown.join() === ['Assembly', 'Order components', 'Prototype'].join(), 'F shows only the selected branch (' + shown.join(', ') + ')');
    log(await page.isVisible('#crumbs') && /Process: product development/.test(await page.textContent('#crumbs')), 'breadcrumbs show where the branch is');
    await page.keyboard.press('Shift+F'); await page.waitForTimeout(300);
    log((await h.nodes()).length === 16 && !(await page.isVisible('#crumbs')), 'Shift+F shows everything again');

    // ---------- copy, paste, duplicate ----------
    await h.select('Design'); await page.keyboard.press('ControlOrMeta+c'); await page.waitForTimeout(150);
    await h.select('Release'); await page.keyboard.press('ControlOrMeta+v'); await page.waitForTimeout(250);
    const rel = await h.model('Release'), ids = await h.allIds();
    log(rel.children.some(c => c.text === 'Design' && c.children.length === 2), 'copy + paste puts a copy of the branch under the selected node');
    log(new Set(ids).size === ids.length, 'the pasted nodes get new ids');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
    log(!(await h.model('Release')).children.some(c => c.text === 'Design'), 'undo removes the pasted branch');
    await h.select('Testing and validation'); await page.keyboard.press('ControlOrMeta+d'); await page.waitForTimeout(200);
    const top = await page.evaluate(() => window.__trees.data.trees[0].root.children.map(c => c.text));
    log(top.filter(t => t === 'Testing and validation').length === 2 && top.indexOf('Testing and validation') === 3 && top.lastIndexOf('Testing and validation') === 4, 'Ctrl+D duplicates next to the original');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
    await h.select('Release');
    await page.evaluate(() => {
      // Firefox ignores clipboardData in synthetic events and reads its own dataType/data fields instead
      const text = '- Pack\n  - Label\n- Ship', dt = new DataTransfer();
      dt.setData('text/plain', text);
      document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, dataType: 'text/plain', data: text, bubbles: true }));
    });
    await page.waitForTimeout(250);
    const rel2 = await h.model('Release');
    log(rel2.children.some(c => c.text === 'Pack' && c.children[0].text === 'Label') && rel2.children.some(c => c.text === 'Ship'), 'pasting a list from another app creates nodes');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150);

    // ---------- templates ----------
    await h.select('Prototype'); await page.click('#treeBtn'); await page.click('#tplBtn');
    await page.fill('#t-name', 'Prototype loop'); await page.click('#t-save');
    const tpl = await page.evaluate(() => window.__trees.data.templates);
    log(tpl.length === 1 && tpl[0].name === 'Prototype loop' && tpl[0].root.children.length === 2, 'a branch is saved as a template');
    await page.click('#t-close');
    await h.select('Release'); await page.click('#treeBtn'); await page.click('#tplBtn'); await page.click('#t-ins'); await page.waitForTimeout(250);
    const ins = (await h.model('Release')).children.find(c => c.text === 'Prototype');
    log(!!ins && ins.children.length === 2 && ins.children.every(c => !c.done), 'inserting a template adds a fresh copy under the selected node');
    const nTrees = await page.evaluate(() => window.__trees.data.trees.length);
    await page.click('#treeBtn'); await page.click('#tplBtn'); await page.click('#t-new'); await page.waitForTimeout(300);
    log(await page.evaluate(() => window.__trees.data.trees.length) === nTrees + 1, 'a template can start a new tree');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150);

    // ---------- agenda and reminders ----------
    await page.evaluate(d => {
      const A = window.__trees, f = (n, t) => (n.text === t ? n : n.children.map(c => f(c, t)).find(Boolean)), r = A.data.trees[0].root;
      f(r, 'Order components').due = d.late; f(r, 'Assembly').due = d.today; f(r, 'Test plan').due = d.soon; f(r, 'Documentation').due = d.later;
      f(r, 'Testing and validation').collapsed = true; A.render(); A.save();
    }, { late: iso(-2), today: iso(0), soon: iso(3), later: iso(20) });
    log(await page.textContent('#agendaN') === '2', 'the Agenda button counts what is late or due today');
    await page.click('#agendaBtn');
    const heads = await page.$$eval('#a-list h4', hs => hs.map(x => x.textContent));
    log(['Late', 'Today', 'Next 7 days', 'Later'].every(x => heads.includes(x)), 'the agenda groups the tasks (' + heads.join(', ') + ')');
    log(/2 days late/.test(await page.textContent('#a-list')), 'late tasks say by how much');
    await page.click('.arow:has-text("Test plan")'); await page.waitForTimeout(300);
    const selTxt = await page.evaluate(() => { const el = document.querySelector('.node.sel'); return el && el.querySelector('.txt').textContent; });
    log(selTxt === 'Test plan' && !(await h.model('Testing and validation')).collapsed, 'clicking a task opens its branch and selects it');
    await page.check('#a-remind'); await page.waitForTimeout(150);
    const notes = await page.evaluate(() => window.__notes);
    log(notes.length === 1 && /2 tasks/.test(notes[0].title) && /Order components/.test(notes[0].body), 'reminders: one notification for what is due (' + (notes[0] && notes[0].title) + ')');
    await page.evaluate(() => { window.__trees.render(); });
    await page.uncheck('#a-remind'); await page.check('#a-remind'); await page.waitForTimeout(100);
    log((await page.evaluate(() => window.__notes.length)) === 1, 'reminders: the same task is not notified twice on the same day');
    await page.click('#a-close');

    // a node with every field, to check the round trips
    await page.evaluate(() => {
      const A = window.__trees, r = A.data.trees[0].root, f = (n, t) => (n.text === t ? n : n.children.map(c => f(c, t)).find(Boolean));
      Object.assign(f(r, 'Layout and detail'), { start: '2026-12-01', due: '2026-12-09', prio: 3, rep: 'w', tags: ['client', 'q4'], note: 'Line one\nLine "two" & <three>', items: [{ t: 'Sketch', d: true }, { t: 'Review', d: false }] });
      A.render(); A.save();
    });
    const full = await h.model('Layout and detail');

    // ---------- exports ----------
    const json = JSON.parse((await h.download('expJson')).data);
    log(json.app === 'trees' && json.trees.length >= 1 && json.templates.length === 1, 'JSON backup includes the trees and the templates');
    const md = await h.download('expMd');
    log(/^- Process: product development/.test(md.data) && md.name.endsWith('.md'), 'Markdown export of the current tree');
    const opml = (await h.download('expOpml')).data;
    log(/<opml version="2.0">/.test(opml) && /text="Layout and detail"[^>]* due="2026-12-09"/.test(opml) && /type="checklist" text="Sketch" _complete="true"/.test(opml), 'OPML export with dates and checklist');
    const mm = (await h.download('expMm')).data;
    log(/^<map version="1.0.1">/.test(mm) && /<attribute NAME="due" VALUE="2026-12-09"\/>/.test(mm) && /richcontent TYPE="NOTE"/.test(mm), 'FreeMind / Freeplane export with attributes and note');
    const mmd = (await h.download('expMmd')).data;
    log(/^flowchart TD/.test(mmd) && /-\. before \.->/.test(mmd) && /#quot;two#quot;/.test(mmd) === false && /\["Process: product development"\]/.test(mmd), 'Mermaid export with tree links and dependencies');
    const ics = (await h.download('expIcs')).data;
    log(/^BEGIN:VCALENDAR\r\n/.test(ics) && /SUMMARY:Layout and detail\r\n/.test(ics) && /DTSTART;VALUE=DATE:20261201\r\nDTEND;VALUE=DATE:20261210/.test(ics) && /RRULE:FREQ=WEEKLY/.test(ics) && /END:VCALENDAR\r\n$/.test(ics),
      'calendar export: all-day events with the date range and the repeat');
    log(ics.split('\r\n').every(l => Buffer.byteLength(l) <= 75), 'calendar lines are folded at 75 bytes');
    const svg = (await h.download('expSvg')).data;
    const svgOk = await page.evaluate(s => { const d = new DOMParser().parseFromString(s, 'image/svg+xml'); return !d.querySelector('parsererror') && d.querySelectorAll('text').length; }, svg);
    log(svgOk >= 16 && !/foreignObject/.test(svg), 'SVG image: well formed, made of shapes and text (' + svgOk + ' texts)');
    const png = (await h.download('expPng', true)).data;
    log(png.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && png.length > 5000, 'PNG image (' + Math.round(png.length / 1024) + ' KB)');

    // ---------- imports ----------
    let before = await page.evaluate(() => window.__trees.data.trees.length);
    await h.importText('round.opml', opml);
    const afterOpml = await page.evaluate(() => window.__trees.data.trees.length);
    const viaOpml = await page.evaluate(() => { const t = window.__trees.data.trees[window.__trees.data.trees.length - 1]; const f = n => (n.text === 'Layout and detail' ? n : n.children.map(f).find(Boolean)); return JSON.parse(JSON.stringify(f(t.root) || null)); });
    log(afterOpml === before + before && viaOpml && viaOpml.due === full.due && viaOpml.start === full.start && viaOpml.prio === 3 && viaOpml.rep === 'w' && viaOpml.tags.join() === 'client,q4' && viaOpml.note === full.note && viaOpml.items.length === 2,
      'OPML import gives back every tree with all the fields');
    await h.importText('round.mm', mm);
    const viaMm = await page.evaluate(() => { const t = window.__trees.data.trees[window.__trees.data.trees.length - 1]; const f = n => (n.text === 'Layout and detail' ? n : n.children.map(f).find(Boolean)); return JSON.parse(JSON.stringify(f(t.root) || null)); });
    log(viaMm && viaMm.due === full.due && viaMm.prio === 3 && viaMm.rep === 'w' && viaMm.note === full.note && viaMm.items[0].d === true, 'FreeMind import gives back the fields');
    await h.importText('wf.opml', '<?xml version="1.0"?><opml version="2.0"><head><title>Shopping</title></head><body><outline text="Milk" _complete="true"/><outline text="Bread"><outline text="Whole grain" _note="from the bakery"/></outline></body></opml>');
    const wf = await page.evaluate(() => { const t = window.__trees.data.trees[window.__trees.data.trees.length - 1].root; return { text: t.text, kids: t.children.map(c => c.text), done: t.children[0].done, note: t.children[1].children[0].note }; });
    log(wf.text === 'Shopping' && wf.kids.join() === 'Milk,Bread' && wf.done && wf.note === 'from the bakery', 'an OPML from another outliner becomes one tree');
    before = (await h.allIds()).length;
    await h.importText('again.json', JSON.stringify(json));
    const ids2 = await h.allIds();
    log(ids2.length > before && new Set(ids2).size === ids2.length, 'importing the same backup twice never duplicates ids');
    const depsOk = await page.evaluate(() => {
      const A = window.__trees, t = A.data.trees[A.data.trees.length - 1].root, all = new Map();
      (function w(n) { all.set(n.id, n); n.children.forEach(w); })(t);
      const tp = [...all.values()].find(n => n.text === 'Test plan'), asm = [...all.values()].find(n => n.text === 'Assembly');
      return tp.deps && tp.deps[0] === asm.id;
    });
    log(depsOk, 'dependencies of an imported copy point at the imported nodes');

    log(errors.length === 0, 'no console errors (main)' + (errors.length ? ': ' + errors.join(' ; ') : ''));
    await ctx.close();
  }

  // ================= free nodes: detach, attach by pushing under a node, delete =================
  {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 800 }, reducedMotion: 'reduce', acceptDownloads: true });
    const errs = [];
    const page = await newPage(ctx, errs, 'free');
    const h = helpers(page);
    await page.goto(fileUrl); await page.waitForTimeout(400);
    await page.click('#fit'); await page.waitForTimeout(200);
    const treeCount = () => page.evaluate(() => window.__trees.data.trees.length);
    const isRootText = t => page.evaluate(t => window.__trees.data.trees.some(x => x.root.text === t), t);

    // detach: the toolbar's More menu and the D key
    await h.select('Prototype');
    const before = await h.find('Prototype');
    await page.click('#tb [data-a=more]');
    log(await page.isVisible('#tbMore') && await page.getAttribute('#tb [data-a=more]', 'aria-expanded') === 'true', 'the More button opens its menu under the toolbar');
    await page.click('#tb [data-a=detach]'); await page.waitForTimeout(300);
    log(await page.isHidden('#tbMore'), 'and the menu closes once an action is chosen');
    const after = await h.find('Prototype');
    log(await treeCount() === 2 && await isRootText('Prototype') && (await h.model('Prototype')).children.length === 2, 'Detach makes the branch a free node (a tree of its own) with its children');
    log(!!after && Math.abs(after.x - before.x) < 3 && Math.abs(after.y - before.y) < 3, 'the detached node stays where it was on the screen');
    log(!(await h.model('Process: product development')).children.some(c => c.text === 'Prototype'), 'and it is no longer a child of its old parent');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
    log(await treeCount() === 1 && (await h.model('Process: product development')).children.some(c => c.text === 'Prototype'), 'undo puts it back in the hierarchy');
    await h.select('Assembly'); await page.keyboard.press('d'); await page.waitForTimeout(300);
    log(await isRootText('Assembly'), 'the D key detaches too');
    await h.select('Assembly'); await page.click('#tb [data-a=more]');
    log(await page.isVisible('#tbMore') && await page.isHidden('#tb [data-a=detach]'), 'a free node has no Detach item');
    await page.keyboard.press('Escape');

    // attach a free node by pushing it under another node
    const pushUnder = async (what, under, extra = 0) => {
      await page.click('#fit'); await page.waitForTimeout(250);
      const a = await h.find(what), b = await h.find(under), gx = a.x + a.w * 0.62, gy = a.y + a.h * 0.4;
      await h.clear();
      await page.mouse.move(gx, gy); await page.mouse.down();
      const tx = b.x + b.w / 2 + (gx - a.x - a.w / 2);
      await page.mouse.move(tx, b.y + b.h + 70 + (gy - a.y), { steps: 10 });
      await page.mouse.move(tx, b.y + b.h + extra + (gy - a.y), { steps: 8 });
      const lit = await page.evaluate(() => { const el = document.querySelector('.node.drop'); return el && el.querySelector('.txt').textContent; });
      await page.mouse.up(); await page.waitForTimeout(300);
      return lit;
    };
    // a task with nothing under it
    let lit = await pushUnder('Assembly', 'Define specifications', 40);
    log(!lit && await isRootText('Assembly'), 'close under a node, but not touching it: nothing happens');
    lit = await pushUnder('Assembly', 'Define specifications', -4);
    log(lit === 'Define specifications', 'pushing it up against the bottom of a node marks that node as the target');
    log(!(await isRootText('Assembly')) && (await h.model('Define specifications')).children.some(c => c.text === 'Assembly'), 'released there, the free node becomes its child');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
    log(await isRootText('Assembly'), 'undo frees it again');

    // a whole tree can be attached the same way, and wait links inside the same branch go away
    await page.evaluate(() => {
      const A = window.__trees, d = A.data, f = (n, t) => (n.text === t ? n : n.children.map(c => f(c, t)).find(Boolean));
      const asm = d.trees.find(t => t.root.text === 'Assembly').root, tp = f(d.trees[0].root, 'Test plan');
      tp.deps = [asm.id]; A.render(); A.save();
    });
    await h.select('Test plan'); await page.keyboard.press('d'); await page.waitForTimeout(300);
    lit = await pushUnder('Assembly', 'Test plan', -4);
    const tp2 = await h.model('Test plan');
    log(lit === 'Test plan' && tp2.children.some(c => c.text === 'Assembly') && !tp2.deps, 'attaching drops a wait link that would point inside its own branch');
    log(/wait link/.test(await page.textContent('#toast')), 'and says so');

    // Delete works on free nodes and whole trees, and Ctrl+Z brings them back
    const n0 = await treeCount();
    await h.select('Test plan'); await page.keyboard.press('Delete'); await page.waitForTimeout(250);
    log(await treeCount() === n0 - 1 && !(await h.find('Test plan')) && !(await h.find('Assembly')), 'Delete on a free node removes it (with what is under it)');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(250);
    log(await treeCount() === n0 && !!(await h.find('Test plan')), 'Ctrl+Z brings it back');
    await h.select('Process: product development'); await page.keyboard.press('Backspace'); await page.waitForTimeout(250);
    log(!(await h.find('Process: product development')) && /Tree deleted/.test(await page.textContent('#toast')), 'Delete / Backspace on a root deletes its tree');
    await page.keyboard.press('ControlOrMeta+z'); await page.waitForTimeout(250);
    log(!!(await h.find('Process: product development')), 'and undo restores the whole tree');

    // deleting a node that another one waits for removes the wait link too
    await page.evaluate(() => {
      const A = window.__trees, f = (n, t) => (n.text === t ? n : n.children.map(c => f(c, t)).find(Boolean)), r = A.data.trees[0].root;
      f(r, 'Execution and report').deps = [f(r, 'Delivery').id]; A.render(); A.save();
    });
    await h.select('Delivery'); await page.keyboard.press('Delete'); await page.waitForTimeout(200);
    log(!(await h.model('Execution and report')).deps, 'deleting a node also removes the links of the nodes that waited for it');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
    log(((await h.model('Execution and report')).deps || []).length === 1, 'and undo brings the link back');

    // the date field of the toolbar gives the keyboard back to the tree
    await h.select('Documentation');
    await page.fill('#due', '2026-12-24'); await page.waitForTimeout(150);
    log(await page.evaluate(() => document.activeElement.id !== 'due'), 'after picking a due date in the toolbar the keys reach the tree again');
    await page.keyboard.press('Delete'); await page.waitForTimeout(200);
    log(!(await h.find('Documentation')), 'so Delete works right away');

    // an old "Undo" in a toast never undoes a later step
    await h.select('Delivery'); await page.keyboard.press('Delete'); await page.waitForTimeout(150);
    await h.select('Design'); await page.keyboard.press('Tab'); await page.keyboard.type('Fresh'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
    log(await page.isHidden('#toast button'), 'the "Undo" of an older toast goes away after another change');

    // calendar: semicolons are escaped
    await page.evaluate(() => { const A = window.__trees, f = (n, t) => (n.text === t ? n : n.children.map(c => f(c, t)).find(Boolean)), x = A.data.trees.map(t => f(t.root, 'Layout and detail')).find(Boolean); x.text = 'A; B, C'; x.due = '2026-12-20'; A.render(); });
    log(/SUMMARY:A\\; B\\, C/.test(await page.evaluate(() => window.__trees.toIcs().text)), 'calendar export escapes ";" and ","');

    log(errs.length === 0, 'no console errors (free nodes)' + (errs.length ? ': ' + errs.join(' ; ') : ''));
    await ctx.close();
  }

  // ================= storage: IndexedDB when localStorage is full =================
  {
    const errs = [];
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 800 }, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (k === 'trees:v1') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); };
    });
    const page = await newPage(ctx, errs, 'storage');
    const h = helpers(page);
    await page.goto(fileUrl); await page.waitForTimeout(400);
    await h.select('Assembly'); await page.keyboard.press('Tab'); await page.keyboard.type('Kept in IndexedDB'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => /browser database/.test(document.querySelector('#saved').textContent), null, { timeout: 4000 }).catch(() => {});
    log(/browser database/.test(await page.textContent('#saved')), 'localStorage full: the data is saved in IndexedDB (' + await page.textContent('#saved') + ')');
    await page.reload(); await page.waitForTimeout(800);
    log(!!(await h.find('Kept in IndexedDB')), 'after a reload the newer copy comes back from IndexedDB');
    log(errs.length === 0, 'no console errors (storage)' + (errs.length ? ': ' + errs.join(' ; ') : ''));
    await ctx.close();
  }

  // ================= two tabs at once =================
  {
    const errs = [];
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 800 }, reducedMotion: 'reduce' });
    const a = await newPage(ctx, errs, 'tabA'), b = await newPage(ctx, errs, 'tabB');
    const ha = helpers(a), hb = helpers(b);
    await a.goto(fileUrl); await a.waitForTimeout(400); await a.evaluate(() => window.__trees.save());
    await b.goto(fileUrl); await b.waitForTimeout(400);
    await ha.select('Assembly'); await a.keyboard.press('Tab'); await a.keyboard.type('From tab A'); await a.keyboard.press('Enter');
    await b.waitForFunction(() => [...document.querySelectorAll('.node .txt')].some(t => t.textContent === 'From tab A'), null, { timeout: 15000 }).catch(() => {});
    log(!!(await hb.find('From tab A')), 'an idle tab picks up what another tab saved');
    // tab B has a change of its own that is not saved yet when tab A saves again
    await b.evaluate(() => { const A = window.__trees; A.data.trees[0].root.children.push({ id: 'bnode', text: 'From tab B', done: false, collapsed: false, children: [] }); A.render(); });
    await ha.select('Delivery'); await a.keyboard.press('Tab'); await a.keyboard.type('Again from A'); await a.keyboard.press('Enter');
    await a.waitForFunction(() => /^Saved/.test(document.querySelector('#saved').textContent), null, { timeout: 15000 }).catch(() => {});   // A has written its last version
    await b.waitForSelector('#conflict:not([hidden])', { timeout: 15000 }).catch(() => {});
    log(await b.isVisible('#conflict'), 'a tab with unsaved changes asks instead of overwriting');
    await b.click('#k-mine');
    await a.waitForFunction(() => [...document.querySelectorAll('.node .txt')].some(t => t.textContent === 'From tab B'), null, { timeout: 15000 }).catch(() => {});
    log(!!(await ha.find('From tab B')) && !(await ha.find('Again from A')), '"Keep this version" saves it and the other tab follows');
    // and the other choice
    await a.evaluate(() => { const A = window.__trees; A.data.trees[0].root.children.push({ id: 'anode', text: 'Unsaved in A', done: false, collapsed: false, children: [] }); A.render(); });
    await hb.select('Delivery'); await b.keyboard.press('Tab'); await b.keyboard.type('Saved by B'); await b.keyboard.press('Enter');
    await b.waitForFunction(() => /^Saved/.test(document.querySelector('#saved').textContent), null, { timeout: 15000 }).catch(() => {});   // B has written its last version
    await a.waitForSelector('#conflict:not([hidden])', { timeout: 15000 }).catch(() => {});
    await a.click('#k-theirs'); await a.waitForTimeout(400);
    log(!!(await ha.find('Saved by B')) && !(await ha.find('Unsaved in A')), '"Load the other version" shows what the other tab saved');
    await a.keyboard.press('Control+z');
    await a.waitForFunction(() => [...document.querySelectorAll('.node .txt')].some(t => t.textContent === 'Unsaved in A'), null, { timeout: 15000 }).catch(() => {});
    const back = !!(await ha.find('Unsaved in A'));
    if (!back) console.log('  (focus on ' + await a.evaluate(() => document.activeElement.tagName + '#' + document.activeElement.id) + ', saved: ' + await a.textContent('#saved') + ')');
    log(back, 'and Ctrl+Z brings back what was on screen');
    log(errs.length === 0, 'no console errors (two tabs)' + (errs.length ? ': ' + errs.join(' ; ') : ''));
    await ctx.close();
  }

  // ================= installable offline app (served by npm start) =================
  if (browserName === 'chromium') {
    const PORT = 5197, URL_ = 'http://localhost:' + PORT + '/';
    const srv = spawn(process.execPath, [nodePath.join(root, 'tools', 'serve.js')], { env: { ...process.env, PORT: String(PORT), BACKUP_DIR: os.tmpdir() }, stdio: 'ignore' });
    try {
      for (let i = 0; i < 50; i++) { try { if ((await fetch(URL_)).ok) break; } catch (e) { await wait(100); } }
      const man = await (await fetch(URL_ + 'manifest.webmanifest')).json();
      log(man.name === 'ToDoTree' && man.icons.length === 1 && man.display === 'standalone', 'the server publishes a web app manifest');
      const ctx = await browser.newContext({ viewport: { width: 1400, height: 800 } });
      const page = await ctx.newPage();
      await page.goto(URL_);
      log(await page.evaluate(() => !!document.querySelector('link[rel=manifest]')), 'the page served by npm start links the manifest');
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.reload(); await page.waitForTimeout(300);
      log(await page.evaluate(() => !!navigator.serviceWorker.controller), 'the service worker controls the page');
      srv.kill(); await wait(300);
      await page.reload(); await page.waitForTimeout(500);
      log((await page.$$('.node')).length >= 16, 'with the server stopped the app still opens (offline copy)');
      await ctx.close();
    } finally { srv.kill(); }
  }

  await browser.close();
  if (failed) { console.log(failed + ' checks failed'); process.exit(1); }
})().catch(e => { console.error('TEST ERROR', e); process.exit(1); });
