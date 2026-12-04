// Obsidian and Logseq two-way sync test. The File System Access API (save and open pickers, file handles with
// permissions) is replaced by an in-memory file system in the page, which the test edits as Obsidian or Logseq would.
const { launch } = require('./browser');
const nodePath = require('path');
const FILE = 'file://' + nodePath.resolve(__dirname, '..', 'index.html');

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

// The pickers and file handles, in memory: window.__files maps a file name to its text
const FAKE_FS = () => {
  window.__files = {}; window.__writes = 0; window.__reads = 0; window.__perm = 'granted'; window.__allow = true; window.__asked = 0;
  class FakeFile {
    constructor(name) { this.name = name; this.kind = 'file'; }
    async getFile() {
      window.__reads++;
      if (!(this.name in window.__files)) throw new DOMException('A requested file could not be found', 'NotFoundError');
      if (window.__sneak && window.__reads === window.__sneak.at) { window.__files[this.name] += window.__sneak.text; window.__sneak = null; }
      const t = window.__files[this.name];
      return { text: async () => t };
    }
    async createWritable() { let buf = ''; const n = this.name; return { write: async d => { buf += d; }, close: async () => { window.__files[n] = buf; window.__writes++; }, abort: async () => {} }; }
    async queryPermission() { return window.__perm; }
    async requestPermission() { window.__asked++; if (window.__allow) window.__perm = 'granted'; return window.__perm; }
  }
  window.showSaveFilePicker = async o => { const n = window.__saveAs || o.suggestedName; if (!(n in window.__files)) window.__files[n] = ''; return new FakeFile(n); };
  window.showOpenFilePicker = async () => [new FakeFile(window.__openName)];
};

(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });

  // ---- a browser that cannot open files ----
  const np = await ctx.newPage();
  await np.goto(FILE); await np.waitForTimeout(300);
  await np.evaluate(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await np.click('#sendBtn');
  log(/needs Chrome, Edge/.test(await np.textContent('#s-vinfo')) && await np.isDisabled('#s-vlink') && await np.isDisabled('#s-vimport'), 'without file access the dialog says which browsers can do it');
  await np.close();

  await ctx.addInitScript(FAKE_FS);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(FILE); await page.waitForTimeout(400);

  const status = () => page.textContent('#s-status');
  const waitStatus = re => page.waitForFunction(r => new RegExp(r).test(document.querySelector('#s-status').textContent), re.source, { timeout: 10000 });
  const fileText = n => page.evaluate(n => window.__files[n], n);
  const setFile = (n, t) => page.evaluate(([n, t]) => { window.__files[n] = t; }, [n, t]);
  const writes = () => page.evaluate(() => window.__writes);
  const syncNow = () => page.evaluate(() => window.__trees.sync());
  const change = fn => page.evaluate(`(() => { const d = window.__trees.data, find = t => { let r = null; for (const tr of d.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r; }; (${fn})(d, find); window.__trees.render(); window.__trees.save(); })()`);
  const node = t => page.evaluate(t => { let r = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r && JSON.parse(JSON.stringify(r)); }, t);
  // The outline here and in the file: "text" per item, indented by depth
  const here = rootText => page.evaluate(t => {
    let root = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t && !root) root = n; n.children.forEach(w); })(tr.root);
    const out = []; (function w(n, d) { n.children.forEach(k => { out.push('  '.repeat(d) + k.text + (k.children.length ? '' : k.done ? ' ✓' : '')); w(k, d + 1); }); })(root, 0); return out;
  }, rootText);
  const there = (text, fmt) => text.split('\n').filter(l => /^\t*- /.test(l)).map(l => {
    const d = /^\t*/.exec(l)[0].length; let t = l.replace(/^\t*- /, '');
    const done = fmt === 'logseq' ? /^(DONE|CANCELED) /.test(t) : /^\[[xX-]\]/.test(t);
    t = fmt === 'logseq' ? t.replace(/^(TODO|DONE|LATER|NOW|CANCELED) /, '').replace(/ \[#[ABC]\]/, '') : t.replace(/^\[.\] /, '').replace(/ \^[\w-]+$/, '');
    t = t.replace(/ (#\[\[[^\]]+\]\]|#\S+|[📅🔁⏫🔼🔽✅].*)/gu, '').trim();
    return { d, t, done };
  });
  const same = async (msg, rootText, name, fmt = 'obsidian') => {
    const h = await here(rootText), f = there(await fileText(name), fmt);
    const leaves = new Set(f.filter((x, i) => !(f[i + 1] && f[i + 1].d > x.d)).map(x => x.t));
    const v = f.map(x => '  '.repeat(x.d) + x.t + (leaves.has(x.t) ? (x.done ? ' ✓' : '') : ''));
    const a = JSON.stringify(h), b = JSON.stringify(v);
    log(a === b, msg + (a === b ? '' : '\n  here  ' + a + '\n  there ' + b));
  };

  // ---- link the sample tree to a new Obsidian file ----
  await page.click('#sendBtn');
  await page.click('#s-sauto');                                  // syncs only when the test asks
  await change((d, find) => {
    Object.assign(find('Delivery'), { due: '2026-06-01', rep: 'w', tags: ['launch', 'Q3'], note: 'Ship it\n\n- not a child', prio: 3 });
    find('Assembly').children.push({ id: 'deep1', text: 'Solder', done: false, collapsed: false, children: [{ id: 'deep2', text: 'Check joints', done: false, collapsed: false, children: [] }] });
  });
  await page.selectOption('#s-vfmt', 'obsidian');
  await page.click('#s-vlink'); await waitStatus(/^(Synced|Could not)/);
  const F = 'Process product development.md';
  log(/^Synced with Obsidian: Process product development\.md now follows this branch/.test(await status()), 'status: ' + await status());
  let text = await fileText(F);
  await same('the branch becomes a nested list in the file, done ones ticked', 'Process: product development', F);
  const dline = text.split('\n').find(l => /Delivery/.test(l));
  log(/^\t- \[ \] Delivery #launch #Q3 ⏫ 🔁 every week 📅 2026-06-01 \^tdt-[a-z0-9]{6}$/.test(dline), 'Tasks format: tags, priority, repeat, due date and a block ID (' + dline + ')');
  log(text.includes('\n\t  Ship it\n\n\t  \\- not a child\n'), 'the note goes under its item, a line that looks like an item escaped');
  let w = await writes();
  await syncNow();
  log(await writes() === w, 'syncing again without changes does not write the file');

  // ---- edited in Obsidian ----
  text = await fileText(F);
  const lines = text.split('\n');
  const at = t => lines.findIndex(l => l.includes(t));
  lines[at('Requirements')] = lines[at('Requirements')].replace('Requirements', 'Requirements (final)');
  lines[at('Order components')] = lines[at('Order components')].replace('[ ]', '[x]').replace(/ \^/, ' ✅ 2026-12-01 ^');
  lines.splice(at('Documentation'), 1);                         // deleted
  lines.splice(at('Delivery'), 0, '\t- [ ] Press release 📅 2026-07-01 #idea 🔽', '\t  Draft first');   // added, no ID yet
  const tp = lines.splice(at('Test plan'), 1)[0]; lines.splice(at('Release') + 1, 0, tp);   // moved under Release
  const des = lines.splice(at('Design'), 3); lines.splice(0, 0, ...des);                       // Design (and its two items) first
  await setFile(F, '---\ntags: plan\n---\n# Plan\n\n' + lines.join('\n').trimEnd() + '\n\nWritten in Obsidian.\n');
  await syncNow();
  await same('renamed, ticked, added, deleted, moved and reordered in the file: the tree follows', 'Process: product development', F);
  const pr = await node('Press release');
  log(pr && pr.due === '2026-07-01' && pr.prio === 1 && JSON.stringify(pr.tags) === '["idea"]' && pr.note === 'Draft first', 'a new item with its due date, priority, tag and note');
  text = await fileText(F);
  log(/Press release.*\^tdt-[a-z0-9]{6}\n/.test(text) && text.startsWith('---\ntags: plan\n---\n# Plan\n\n- ') && text.endsWith('\n\nWritten in Obsidian.\n'),
    'the new item gets its ID; what is before and after the list stays');
  log((await node('Assembly')).done === false && (await node('Order components')).done && /Order components ⏫ 📅 \S+ ✅ 2026-12-01 \^/.test(text), 'the done date of the Tasks plugin is kept');
  w = await writes(); await syncNow();
  log(await writes() === w, 'and nothing goes back and forth');

  // ---- changed here ----
  await change((d, find) => {
    const root = find('Process: product development');
    find('Order components').done = false;
    find('Prototype').text = 'Prototype v2';
    Object.assign(find('Press release'), { done: true, prio: 2, rep: 'm' });
    root.children.push({ id: 'n1', text: 'Marketing', done: false, collapsed: false, tags: ['promo'], children: [{ id: 'n2', text: 'Photos', done: true, collapsed: false, children: [] }] });
    find('Release').children = find('Release').children.filter(k => k.text !== 'Delivery');
    root.children.reverse();
  });
  await syncNow();
  await same('done, reopened, renamed, added, deleted and reordered here: the file follows', 'Process: product development', F);
  text = await fileText(F);
  log(/- \[ \] Order components ⏫ 📅 [\d-]+ \^/.test(text) && /- \[x\] Press release #idea 🔼 🔁 every month 📅 2026-07-01 \^/.test(text) && !/Delivery/.test(text) && /- \[x\] Marketing #promo \^tdt-/.test(text),
    'reopened without its done date; priority and repeat changed; a deleted item is gone');
  log(text.startsWith('---\ntags: plan\n---\n# Plan\n\n') && text.endsWith('Written in Obsidian.\n'), 'still around the list: front matter, heading, text');

  // ---- both at once, and the file changing while it is written ----
  await change((d, find) => { find('Marketing').text = 'Marketing (here)'; });
  await setFile(F, (await fileText(F)).replace('Photos', 'Photos (there)'));
  await page.evaluate(() => { window.__sneak = { at: window.__reads + 2, text: '\nNot a list line any more' }; });   // between reading and writing
  await syncNow();
  log((await fileText(F)).endsWith('Not a list line any more') && !(await fileText(F)).includes('Marketing (here)'), 'a file changed while syncing is not overwritten');
  await syncNow();
  text = await fileText(F);
  log(text.includes('Marketing (here)') && text.includes('Photos (there)') && !!(await node('Photos (there)')) && text.includes('Not a list line any more'), 'the next sync merges both sides');

  // ---- access to the file ----
  await page.evaluate(() => { window.__perm = 'prompt'; window.__allow = false; });
  await syncNow();
  log(/allow the app to open the file again/.test(await page.textContent('#s-links')), 'without access to the file the synced branch says so');
  await page.evaluate(() => { window.__allow = true; });
  await page.click('#s-syncnow'); await waitStatus(/^(Everything|Could not)/);
  log(/^Everything is in sync/.test(await status()) && await page.evaluate(() => window.__asked) >= 2, '"Sync now" asks for access again');

  // ---- import a Logseq page ----
  const LS = ['title:: Home', '', '- TODO Kitchen [#A] #[[house work]]', '  id:: 11111111-1111-4111-8111-111111111111', '  SCHEDULED: <2026-05-01 Fri>',
    '  DEADLINE: <2026-05-03 Sun .+1w>', '  Paint first', '\t- DONE Paint', '\t- LATER Buy paint', '- Garden', '  collapsed:: true', '\t- NOW Mow', ''].join('\n');
  await setFile('Home.md', LS);
  await page.evaluate(() => { window.__openName = 'Home.md'; });
  await page.selectOption('#s-vfmt', 'logseq');
  await page.click('#s-vimport'); await waitStatus(/^(Imported|Could not)/);
  log(/^Imported "Home": 5 items/.test(await status()), 'status: ' + await status());
  await same('a Logseq page becomes a new tree', 'Home', 'Home.md', 'logseq');
  const k = await node('Kitchen');
  log(k.prio === 3 && JSON.stringify(k.tags) === '["house-work"]' && k.due === '2026-05-03' && k.rep === 'w' && k.note === 'Paint first' && (await node('Paint')).done && !(await node('Buy paint')).done,
    'marker, priority, tag, deadline with its repeat and note are read');
  text = await fileText('Home.md');
  log(text.startsWith('title:: Home\n\n- TODO Kitchen [#A] #[[house work]]\n  id:: 11111111-1111-4111-8111-111111111111\n  SCHEDULED: <2026-05-01 Fri>\n  DEADLINE: <2026-05-03 Sun .+1w>\n  Paint first\n') &&
    /\t- LATER Buy paint\n\t  id:: [0-9a-f-]{36}\n/.test(text) && /- Garden\n  id:: [0-9a-f-]{36}\n  collapsed:: true\n/.test(text),
    'blocks without an id get one; properties, SCHEDULED, markers and the page property stay');
  await change((d, find) => { find('Buy paint').done = true; find('Mow').text = 'Mow the lawn'; find('Kitchen').due = '2026-05-10'; });
  await syncNow();
  text = await fileText('Home.md');
  log(/\t- DONE Buy paint\n/.test(text) && /\t- NOW Mow the lawn\n/.test(text) && text.includes('DEADLINE: <2026-05-10 Sun .+1w>'), 'changes here go back in Logseq\'s format');
  await same('and the outline matches', 'Home', 'Home.md', 'logseq');

  // ---- the file deleted ----
  await page.evaluate(() => { delete window.__files['Home.md']; });
  await syncNow();
  log(/stopped: the file was moved or deleted/.test(await page.textContent('#s-links')) && !!(await node('Kitchen')), 'a deleted file stops its sync and keeps the tree here');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll Obsidian and Logseq checks passed');
  process.exit(failed ? 1 : 0);
})();
