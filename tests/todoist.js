// Todoist two-way sync test, from a file:// page. Todoist is an in-memory fake of its Sync API (Playwright route) that
// keeps projects and tasks with versions, so incremental syncs return only what changed, completed tasks with
// checked and deleted ones with is_deleted, like the real one.
const { launch, settle } = require('./browser');
const nodePath = require('path');
const url = require('url').pathToFileURL(nodePath.resolve(__dirname, '..', 'index.html')).href;
const TOKEN = '0123456789abcdef0123456789abcdef01234567';

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

// ---- tiny in-memory Todoist -------------------------------------------------------------------------------------
function fakeTodoist() {
  const st = { projects: new Map(), items: new Map(), v: 0, n: 1, commands: [], syncs: 0, fail: null };
  const touch = o => { o._v = ++st.v; return o; };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Content-Type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
  const json = (route, o, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(o) });
  const out = o => { const { _v, ...x } = o; return JSON.parse(JSON.stringify(x)); };
  const kids = id => [...st.items.values()].filter(i => i.parent_id === id && !i.is_deleted);
  const below = id => { const r = []; (function w(x) { for (const k of kids(x)) { r.push(k); w(k.id); } })(id); return r; };
  const nextOrder = (project, parent) => 1 + Math.max(0, ...[...st.items.values()].filter(i => i.project_id === project && (i.parent_id || null) === (parent || null) && !i.is_deleted).map(i => i.child_order));
  const due = d => !d ? null : d.string && /every/.test(d.string) ? { date: d.date || '2026-01-01', string: d.string, is_recurring: true, lang: 'en', timezone: null }
    : { date: d.date, string: d.date, is_recurring: false, lang: 'en', timezone: null };
  st.project = name => { const p = touch({ id: 'P' + st.n++, name, is_deleted: false, is_archived: false, inbox_project: false }); st.projects.set(p.id, p); return p; };
  st.add = (project, content, parent, extra = {}) => {
    const it = touch({ id: 'I' + st.n++, project_id: project, parent_id: parent || null, child_order: nextOrder(project, parent), content, description: '',
      priority: 1, labels: [], due: null, checked: false, is_deleted: false, ...extra });
    st.items.set(it.id, it); return it;
  };
  st.inbox = touch({ id: 'INBOX', name: 'Inbox', is_deleted: false, is_archived: false, inbox_project: true }); st.projects.set('INBOX', st.inbox);
  st.handler = async route => {
    const req = route.request(), u = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (req.headers()['authorization'] !== 'Bearer ' + TOKEN) return json(route, { error: 'Unauthorized' }, 401);
    if (u.pathname === '/api/v1/tasks/completed/by_completion_date') {
      const p = u.searchParams.get('project_id');
      return json(route, { items: [...st.items.values()].filter(i => i.project_id === p && i.checked && !i.is_deleted).map(out) });
    }
    if (u.pathname !== '/api/v1/sync') return json(route, { error: 'not found' }, 404);
    if (st.fail) { const f = st.fail; st.fail = null; return json(route, { error: f.msg }, f.status); }
    const q = new URLSearchParams(req.postData());
    if (q.has('commands')) {
      const cmds = JSON.parse(q.get('commands')), status = {}, map = {};
      const real = x => (x && map[x]) || x;
      for (const c of cmds) {
        st.commands.push(c.type);
        const a = c.args, it = a.id && st.items.get(real(a.id));
        const bad = msg => { status[c.uuid] = { error: msg, error_code: 20, http_code: 400 }; };
        if (c.type === 'project_add') { const p = st.project(a.name); map[c.temp_id] = p.id; status[c.uuid] = 'ok'; continue; }
        if (c.type === 'project_update') { const p = st.projects.get(a.id); if (!p) { bad('no project'); continue; } p.name = a.name; touch(p); status[c.uuid] = 'ok'; continue; }
        if (c.type === 'item_reorder') {
          if (a.items.some(x => !st.items.get(real(x.id)))) { bad('Item not found'); continue; }
          for (const x of a.items) touch(Object.assign(st.items.get(real(x.id)), { child_order: x.child_order }));
          status[c.uuid] = 'ok'; continue;
        }
        if (c.type === 'item_add') {
          const project = real(a.project_id), parent = a.parent_id ? real(a.parent_id) : null;
          if (!st.projects.has(project) || parent && !st.items.has(parent)) { bad('Invalid temporary id'); continue; }
          const n = st.add(project, a.content, parent, { description: a.description || '', priority: a.priority || 1, labels: a.labels || [], due: due(a.due) });
          map[c.temp_id] = n.id; status[c.uuid] = 'ok'; continue;
        }
        if (!it || it.is_deleted) { bad('Item not found'); continue; }
        if (c.type === 'item_update') {
          for (const [k, v] of Object.entries(a)) if (k !== 'id') it[k] = k === 'due' ? due(v) : v;
          touch(it);
        } else if (c.type === 'item_move') {
          if (a.parent_id) { const p = st.items.get(real(a.parent_id)); it.parent_id = p.id; it.project_id = p.project_id; }
          else { it.parent_id = null; it.project_id = a.project_id; }
          it.child_order = nextOrder(it.project_id, it.parent_id) ; touch(it);
          for (const k of below(it.id)) touch(Object.assign(k, { project_id: it.project_id }));
        } else if (c.type === 'item_complete') { for (const k of [it, ...below(it.id)]) touch(Object.assign(k, { checked: true })); }
        else if (c.type === 'item_uncomplete') { let x = it; while (x) { touch(Object.assign(x, { checked: false })); x = x.parent_id && st.items.get(x.parent_id); } }
        else if (c.type === 'item_delete') { for (const k of [it, ...below(it.id)]) touch(Object.assign(k, { is_deleted: true })); }
        else { bad('unknown command'); continue; }
        status[c.uuid] = 'ok';
      }
      return json(route, { sync_status: status, temp_id_mapping: map, sync_token: String(st.v) });
    }
    st.syncs++;
    const tok = q.get('sync_token'), types = JSON.parse(q.get('resource_types')), full = tok === '*';
    const pick = (m, live) => [...m.values()].filter(o => full ? live(o) : o._v > +tok).map(out);
    return json(route, { sync_token: String(st.v), full_sync: full,
      ...(types.includes('projects') ? { projects: pick(st.projects, p => !p.is_deleted && !p.is_archived) } : {}),
      ...(types.includes('items') ? { items: pick(st.items, i => !i.is_deleted && !i.checked) } : {}) });
  };
  // A project as Todoist shows it: [content, checked (leaves only), [subtasks…]], in order
  st.view = (project, parent = null) => [...st.items.values()].filter(i => i.project_id === project && (i.parent_id || null) === parent && !i.is_deleted)
    .sort((a, b) => a.child_order - b.child_order).map(i => { const k = st.view(project, i.id); return [i.content, k.length ? null : i.checked, k]; });
  st.find = (project, content) => [...st.items.values()].find(i => i.project_id === project && i.content === content && !i.is_deleted);
  st.reorder = (project, parent, ids) => ids.forEach((id, i) => touch(Object.assign(st.items.get(id), { child_order: i + 1 })));
  st.touch = touch;
  return st;
}

(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
  const td = fakeTodoist();
  await ctx.route('https://api.todoist.com/**', td.handler);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url); await settle(page);

  const status = () => page.textContent('#s-status');
  const waitStatus = re => page.waitForFunction(r => new RegExp(r).test(document.querySelector('#s-status').textContent), re.source, { timeout: 8000 });
  const cfg = () => page.evaluate(() => JSON.parse(localStorage.getItem('trees:sync') || '{}'));
  const syncNow = async () => { const c = td.commands.length; await page.evaluate(() => window.__trees.sync()); return td.commands.slice(c); };
  const change = (fn, arg) => page.evaluate(`(() => { const arg = ${JSON.stringify(arg)}; const d = window.__trees.data, find = t => { let r = null; for (const tr of d.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r; }; (${fn})(d, find); window.__trees.render(); window.__trees.save(); })()`);
  // A branch as [text, done (leaves only), [children…]]
  const local = rootText => page.evaluate(t => {
    let root = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t && !root) root = n; n.children.forEach(w); })(tr.root);
    const v = n => [n.text, n.children.length ? null : !!n.done, n.children.map(v)];
    return root ? root.children.map(v) : null;
  }, rootText);
  const same = async (msg, rootText, project) => {
    const a = JSON.stringify(await local(rootText)), b = JSON.stringify(td.view(project));
    log(a === b, msg + (a === b ? '' : '\n  here  ' + a + '\n  there ' + b));
  };
  const node = t => page.evaluate(t => { let r = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r && JSON.parse(JSON.stringify(r)); }, t);

  await page.click('#sendBtn');
  await page.click('#s-tlink');
  log(/API token first/.test(await status()) && !td.commands.length, 'without a token nothing happens');
  await page.fill('#s-ttok', 'nope'); await page.click('#s-tlink');
  log(/40 letters and digits/.test(await status()), 'a token of the wrong shape is refused');

  // ---- link the sample tree to a new project ----
  await change((d, find) => { const a = find('Order components'); a.tags = ['shop', 'urgent']; a.note = 'Two suppliers'; const t = find('Delivery'); t.due = '2026-03-02'; t.rep = 'w'; });
  await page.fill('#s-ttok', TOKEN);
  await page.click('#s-tlink'); await waitStatus(/^(Synced|Could not)/);
  log(/^Synced with Todoist: the project "Process: product development"/.test(await status()), 'status: ' + await status());
  const P = [...td.projects.values()].find(p => p.name === 'Process: product development');
  log(!!P, 'a Todoist project named after the branch');
  await same('every task is there, nested and in order, with done ones completed', 'Process: product development', P.id);
  const oc = td.find(P.id, 'Order components'), dl = td.find(P.id, 'Delivery'), lay = td.find(P.id, 'Layout and detail');
  log(oc.priority === 4 && lay.priority === 3 && oc.labels.join() === 'shop,urgent' && oc.description === 'Two suppliers' && /^\d{4}-\d{2}-\d{2}$/.test(oc.due.date),
    'priority, labels, note and due date are carried over');
  log(dl.due.is_recurring && dl.due.string === 'every week' && dl.due.date === '2026-03-02', 'a repeating task repeats in Todoist too');
  log(/Synced branches/.test(await page.textContent('#snd')) && /⇄ Todoist "Process: product development" · synced just now/.test(await page.textContent('#s-links')), 'the dialog lists the synced branch');

  // ---- nothing changed: nothing is written ----
  let cmds = await syncNow();
  log(cmds.length === 0, 'syncing again without changes writes nothing');

  // ---- changes made in Todoist come here ----
  td.touch(Object.assign(td.find(P.id, 'Test plan'), { checked: true }));                           // completed
  td.touch(Object.assign(td.find(P.id, 'Design'), { content: 'Design and drawings' }));            // renamed
  td.add(P.id, 'Buy solder', td.find(P.id, 'Prototype').id, { priority: 4, labels: ['shop'] });     // new subtask
  const ret = td.add(P.id, 'Retrospective', null, { due: { date: '2026-04-01', string: 'Apr 1', is_recurring: false } });
  td.add(P.id, 'Notes for next time', ret.id);                                                       // a new task with a subtask
  for (const k of [td.find(P.id, 'Gather needs')]) td.touch(Object.assign(k, { is_deleted: true }));   // deleted
  td.touch(Object.assign(td.find(P.id, 'Documentation'), { parent_id: td.find(P.id, 'Testing and validation').id, child_order: 9 }));   // moved
  const rel = td.find(P.id, 'Release'), tv = td.find(P.id, 'Testing and validation');
  td.touch(Object.assign(rel, { child_order: 3 })); td.touch(Object.assign(tv, { child_order: 4 }));                 // reordered
  td.touch(Object.assign(td.find(P.id, 'Prototype'), { child_order: 5 }));
  td.touch(Object.assign(td.find(P.id, 'Assembly'), { due: { date: '2026-05-05', string: 'May 5', is_recurring: false }, priority: 2 }));
  td.touch(Object.assign(P, { name: 'Product development' }));                                       // project renamed
  cmds = await syncNow();
  await same('completed, renamed, added, deleted, moved and reordered in Todoist: the tree follows', 'Product development', P.id);
  const asm = await node('Assembly'), buy = await node('Buy solder'), retro = await node('Retrospective');
  log(asm.due === '2026-05-05' && asm.prio === 1 && buy.prio === 3 && buy.tags.join() === 'shop' && retro.due === '2026-04-01', 'dates, priority and labels come back as dates, priority and tags');
  log(!!(await node('Product development')), 'renaming the project renames the branch');
  log(cmds.length === 0, 'taking the changes sends nothing back (' + cmds.join(', ') + ')');

  // ---- changes made here go there ----
  await change((d, find) => {
    find('Layout and detail').done = true;                                       // done
    find('Assembly').text = 'Assembly and wiring';                                // renamed
    find('Release').children.unshift({ id: 'new1', text: 'Press kit', done: false, collapsed: false, children: [], prio: 2 });   // at the start
    find('Requirements').children.push({ id: 'new2', text: 'Review with the client', done: false, collapsed: false, children: [{ id: 'new3', text: 'Book a room', done: false, collapsed: false, children: [] }] });
    const tv = find('Testing and validation'); const ex = tv.children.find(k => k.text === 'Execution and report'); tv.children = tv.children.filter(k => k !== ex);   // deleted
    const pr = find('Prototype'); const bs = pr.children.find(k => k.text === 'Buy solder'); pr.children = pr.children.filter(k => k !== bs); find('Design and drawings').children.push(bs);   // moved
    const r = find('Product development'); r.children.reverse();                 // reordered
    find('Delivery').due = '2026-03-09';                                          // a repeating task done here moves its date
  });
  cmds = await syncNow();
  await same('done, renamed, added (at the start too), deleted, moved and reordered here: Todoist follows', 'Product development', P.id);
  log(td.find(P.id, 'Press kit').priority === 3 && td.find(P.id, 'Delivery').due.date === '2026-03-09' && td.find(P.id, 'Delivery').due.is_recurring,
    'new task with its priority; the repeating one has its next date and still repeats');
  log(cmds.filter(c => c === 'item_add').length === 3 && cmds.filter(c => c === 'item_delete').length === 1, 'only what changed is written (' + cmds.join(', ') + ')');

  // ---- both sides at once ----
  td.touch(Object.assign(td.find(P.id, 'Book a room'), { checked: true }));
  td.add(P.id, 'Added there', null);
  td.touch(Object.assign(td.find(P.id, 'Press kit'), { content: 'Press kit (there)' }));
  await change((d, find) => { find('Press kit').text = 'Press kit (here)'; find('Define specifications').text = 'Define the specifications'; find('Release').children.push({ id: 'new4', text: 'Added here', done: false, collapsed: false, children: [] }); });
  await syncNow();
  await same('changes on both sides at once are merged', 'Product development', P.id);
  log(!!(await node('Press kit (here)')) && td.find(P.id, 'Press kit (here)'), 'the same task changed on both sides: this app wins');
  log((await node('Book a room')).done === true && !!(await node('Added there')), 'and what changed only there is kept');

  // ---- deleting the parent there removes the branch here; undo puts it back there ----
  td.touch(Object.assign(td.find(P.id, 'Review with the client'), { is_deleted: true }));
  td.touch(Object.assign(td.find(P.id, 'Book a room'), { is_deleted: true }));
  await syncNow();
  log(!(await node('Review with the client')) && !(await node('Book a room')), 'a task deleted in Todoist (with its subtasks) is deleted here');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100);
  log(!!(await node('Review with the client')), 'Ctrl+Z undoes what a sync changed');
  await page.evaluate(() => window.__trees.save());
  await syncNow();
  await same('…and the next sync puts it back in Todoist', 'Product development', P.id);

  // ---- automatic sync after a change ----
  await change((d, find) => { find('Added here').done = true; });
  const t0 = Date.now(); while (!td.find(P.id, 'Added here').checked && Date.now() - t0 < 8000) await page.waitForTimeout(100);
  log(td.find(P.id, 'Added here').checked, 'a change here reaches Todoist by itself a few seconds later');

  // ---- a lost sync token: a full read, with the completed tasks asked for separately ----
  await page.evaluate(() => { const c = JSON.parse(localStorage.getItem('trees:sync')); c.links[0].cursor = ''; localStorage.setItem('trees:sync', JSON.stringify(c)); });
  cmds = await syncNow();
  log(cmds.length === 0 && (await node('Added here')).done === true && (await node('Test plan')).done === true, 'after a full read completed tasks stay completed and nothing is deleted');
  await same('…and both sides still match', 'Product development', P.id);

  // ---- import a project ----
  const H = td.project('Home');
  const k1 = td.add(H.id, 'Kitchen'); td.add(H.id, 'Paint the walls', k1.id); td.add(H.id, 'New lamp', k1.id, { checked: false });
  td.add(H.id, 'Garden', null, { labels: ['weekend'] });
  if (!(await page.isVisible('#snd'))) await page.click('#sendBtn');
  await page.click('#s-timport'); await waitStatus(/^(Choose|No other|Could not)/);
  const opts = await page.$$eval('#s-tproj option', o => o.map(x => x.textContent));
  log(opts.join() === 'Home', 'the projects to import leave out the Inbox and the ones already synced (' + opts.join() + ')');
  await page.click('#s-tdo'); await waitStatus(/^(Imported|Could not)/);
  log(/^Imported "Home": 4 tasks/.test(await status()), 'status: ' + await status());
  await same('the imported project becomes a new tree with the same tasks', 'Home', H.id);
  td.add(H.id, 'Garage');
  await change((d, find) => { find('Garden').text = 'Garden and terrace'; });
  await syncNow();
  await same('and from then on it syncs both ways', 'Home', H.id);
  log((await cfg()).links.length === 2, 'two synced branches');

  // ---- the project deleted there, errors, stop ----
  td.touch(Object.assign(H, { is_deleted: true }));
  await syncNow();
  log(/stopped: the Todoist project was deleted/.test(await page.textContent('#s-links')) && !!(await node('Garden and terrace')), 'a project deleted in Todoist stops the sync and keeps the tree here');
  td.fail = { status: 503, msg: 'Service Unavailable' };
  await page.click('#s-syncnow'); await waitStatus(/^(Could not|Everything)/);
  log(/Could not sync: Todoist answered 503/.test(await status()), 'an error is reported: ' + await status());
  await page.click('#s-syncnow'); await waitStatus(/^(Could not sync|Everything)/);
  await page.waitForFunction(() => !/Could not sync: Todoist answered/.test(document.querySelector('#s-status').textContent));
  const rows = await page.$$('#s-links .slink');
  await (await rows[1].$('button')).click();
  log((await cfg()).links.length === 1 && /Not synced any more/.test(await status()), 'Stop syncing removes the link and keeps both copies');
  await page.click('#s-tforget');
  log(!(await cfg()).svc.todoist && await page.inputValue('#s-ttok') === '', 'Forget removes the token');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll Todoist checks passed');
  process.exit(failed ? 1 : 0);
})();
