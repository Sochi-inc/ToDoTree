// Google Tasks two-way sync test. Google sign-in and Google Tasks are in-memory fakes (Playwright routes); the page is
// served from an https origin, as Google sign-in needs.
const { launch } = require('./browser');
const fs = require('fs'), nodePath = require('path');
const html = fs.readFileSync(nodePath.resolve(__dirname, '..', 'index.html'), 'utf8');
const ORIGIN = 'https://todotree.test';
const CLIENT_ID = '1234567890-abcdef.apps.googleusercontent.com';

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

// ---- tiny in-memory Google Tasks: lists, and per list the order of the tasks under each parent ('' = top level) ----
function fakeTasks() {
  const st = { lists: new Map(), n: 1, calls: [], token: 'fake-token', reject401: 0 };
  const cors = { 'access-control-allow-origin': ORIGIN, 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  const json = (route, o, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: o == null ? '' : JSON.stringify(o) });
  const nf = route => json(route, { error: { code: 404, message: 'Not Found' } }, 404);
  const place = (l, t, parent, previous) => { const sib = l.order.get(parent) || []; l.order.set(parent, sib); sib.splice(previous ? sib.indexOf(previous) + 1 : 0, 0, t.id); t.parent = parent; };
  const unplace = (l, t) => { const sib = l.order.get(t.parent) || []; sib.splice(sib.indexOf(t.id), 1); };
  const out = (l, t) => ({ ...t, parent: t.parent || undefined, position: String((l.order.get(t.parent) || []).indexOf(t.id)).padStart(20, '0') });
  st.list = title => { const l = { id: 'L' + st.n++, title, tasks: new Map(), order: new Map() }; st.lists.set(l.id, l); return l; };
  st.add = (l, title, parent = '', previous = '', extra = {}) => { const t = { id: 'T' + st.n++, title, status: 'needsAction', notes: '', ...extra }; l.tasks.set(t.id, t); place(l, t, parent, previous); return t; };
  st.del = (l, t) => { unplace(l, t); l.tasks.delete(t.id); for (const k of [...l.tasks.values()]) if (k.parent === t.id) { unplace(l, k); l.tasks.delete(k.id); } };
  st.move = (l, t, parent = '', previous = '') => { unplace(l, t); place(l, t, parent, previous); };
  st.handler = async route => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname, m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (st.reject401 > 0) { st.reject401--; return json(route, { error: { message: 'unauthenticated' } }, 401); }
    if (req.headers()['authorization'] !== 'Bearer ' + st.token) return json(route, { error: { message: 'unauthenticated' } }, 401);
    st.calls.push(m + ' ' + p);
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    const q = url.searchParams;
    let mm;
    if (p === '/tasks/v1/users/@me/lists') {
      if (m === 'POST') return json(route, { id: st.list(body.title).id });
      return json(route, { items: [...st.lists.values()].map(l => ({ id: l.id, title: l.title })) });
    }
    if ((mm = p.match(/^\/tasks\/v1\/users\/@me\/lists\/([^/]+)$/))) {
      const l = st.lists.get(mm[1]); if (!l) return nf(route);
      if (m === 'PATCH') l.title = body.title;
      return json(route, { id: l.id, title: l.title });
    }
    if ((mm = p.match(/^\/tasks\/v1\/lists\/([^/]+)\/tasks(?:\/([^/]+))?(\/move)?$/))) {
      const l = st.lists.get(mm[1]); if (!l) return nf(route);
      const parent = q.get('parent') || '', previous = q.get('previous') || '';
      if (m === 'GET' && !mm[2]) {                               // pages of 3, to exercise pageToken
        if (q.get('showCompleted') !== 'true' || q.get('showHidden') !== 'true') return json(route, { error: { message: 'the test wants every task' } }, 400);
        const all = [...l.tasks.values()].map(t => out(l, t)), from = +(q.get('pageToken') || 0);
        return json(route, { items: all.slice(from, from + 3), ...(from + 3 < all.length ? { nextPageToken: String(from + 3) } : {}) });
      }
      if (m === 'POST' && !mm[2]) {
        if (parent && !l.tasks.has(parent) || previous && !l.tasks.has(previous)) return json(route, { error: { message: 'Invalid Value' } }, 400);
        const t = { id: 'T' + st.n++, ...body }; l.tasks.set(t.id, t); place(l, t, parent, previous); return json(route, out(l, t));
      }
      const t = l.tasks.get(mm[2]); if (!t) return nf(route);
      if (m === 'POST' && mm[3]) {
        if (parent && l.tasks.get(parent) && l.tasks.get(parent).parent) return json(route, { error: { message: 'Invalid Value: only one level of subtasks' } }, 400);
        unplace(l, t); place(l, t, parent, previous); return json(route, out(l, t));
      }
      if (m === 'PATCH') { Object.assign(t, body); return json(route, out(l, t)); }
      if (m === 'DELETE') { st.del(l, t); return json(route, null, 204); }
    }
    return json(route, { error: { message: 'unsupported ' + m + ' ' + p } }, 400);
  };
  // A list as Google Tasks shows it: [title, [subtask titles]] in order
  st.view = l => (l.order.get('') || []).map(id => [l.tasks.get(id).title, (l.order.get(id) || []).map(k => l.tasks.get(k).title)]);
  st.find = (l, title) => [...l.tasks.values()].find(t => t.title === title);
  return st;
}

const GIS_STUB = `
window.google = { accounts: { oauth2: {
  initTokenClient(cfg) {
    return { requestAccessToken(o) {
      window.__gisReq = (window.__gisReq || 0) + 1;
      setTimeout(() => cfg.callback({ access_token: 'fake-token', expires_in: window.__gisLife || 3600 }), 5);
    } };
  },
  revoke(t, cb) { if (cb) cb({}); }
} } };`;

(async () => {
  const browser = await launch();
  const g = fakeTasks();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
  await ctx.route(ORIGIN + '/', r => r.fulfill({ contentType: 'text/html', body: html }));
  await ctx.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType: 'application/javascript', body: GIS_STUB }));
  await ctx.route('https://tasks.googleapis.com/**', g.handler);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(ORIGIN + '/'); await page.waitForTimeout(400);

  const status = () => page.textContent('#s-status');
  const waitStatus = re => page.waitForFunction(r => new RegExp(r).test(document.querySelector('#s-status').textContent), re.source, { timeout: 8000 });
  const writes = c => c.filter(x => !/^GET /.test(x));
  const syncNow = async () => { const c = g.calls.length; await page.evaluate(() => window.__trees.sync()); return g.calls.slice(c); };
  const change = fn => page.evaluate(`(() => { const d = window.__trees.data, find = t => { let r = null; for (const tr of d.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r; }; (${fn})(d, find); window.__trees.render(); window.__trees.save(); })()`);
  // What Google Tasks should show for a branch: its children, each with everything under it (one level there)
  const expected = rootText => page.evaluate(t => {
    let root = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t && !root) root = n; n.children.forEach(w); })(tr.root);
    const all = n => n.children.flatMap(k => [k.text, ...all(k)]);
    return root.children.map(c => [c.text, all(c)]);
  }, rootText);
  const leaves = rootText => page.evaluate(t => {
    let root = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t && !root) root = n; n.children.forEach(w); })(tr.root);
    const out = {}; (function w(n) { if (!n.children.length) out[n.text] = !!n.done; n.children.forEach(w); })(root); return out;
  }, rootText);
  const same = async (msg, rootText, l) => {
    const a = JSON.stringify(await expected(rootText)), b = JSON.stringify(g.view(l));
    const lv = await leaves(rootText), bad = Object.entries(lv).filter(([t, d]) => { const x = g.find(l, t); return !x || (x.status === 'completed') !== d; });
    log(a === b && !bad.length, msg + (a === b ? '' : '\n  here  ' + a + '\n  there ' + b) + (bad.length ? ' (done differs: ' + bad.map(x => x[0]).join(', ') + ')' : ''));
  };
  const node = t => page.evaluate(t => { let r = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r && JSON.parse(JSON.stringify(r)); }, t);

  // ---- sync the sample tree (with a branch deeper than Google Tasks can hold) ----
  await change((d, find) => { find('Assembly').children.push({ id: 'deep1', text: 'Solder', done: false, collapsed: false, children: [{ id: 'deep2', text: 'Check joints', done: false, collapsed: false, children: [] }] });
    find('Execution and report').due = '2026-06-01'; });
  await page.click('#sendBtn');
  await page.click('#s-sauto');                                  // syncs only when the test asks: no automatic sync racing with it
  await page.fill('#s-gcid', CLIENT_ID);
  log(await page.textContent('#s-gsign') === 'Sign in with Google' && !(await page.$eval('#sv-gtasks', e => e.classList.contains('is-conn'))), 'step 1 of the card: "Sign in with Google"');
  await page.click('#s-gsign'); await waitStatus(/^(Signed in|Could not)/);
  log(/^Signed in with Google/.test(await status()) && await page.textContent('#s-gsign') === 'Signed in with Google' && await page.$eval('#sv-gtasks', e => e.classList.contains('is-conn')) && /Connected/.test(await page.textContent('#sv-gtasks .pill')),
    'signing in on its own: the button, the first step and the pill say so');
  await page.click('#s-gtasks'); await waitStatus(/^(Synced|Could not)/);
  log(/^Synced with Google Tasks: the list "Process: product development"/.test(await status()), 'status: ' + await status());
  const L = [...g.lists.values()][0];
  log(g.lists.size === 1 && L.title === 'Process: product development', 'a task list named after the branch');
  await same('its children are tasks, everything under them their subtasks, in order, with done ones completed', 'Process: product development', L);
  const er = g.find(L, 'Execution and report');
  log(er.due === '2026-06-01T00:00:00.000Z' && er.notes === 'Record the results and any non-conformities.', 'due date and note are carried over');
  let calls = await syncNow();
  log(writes(calls).length === 0, 'syncing again without changes writes nothing (' + calls.length + ' reads)');

  // ---- changes made in Google Tasks come here ----
  g.find(L, 'Test plan').status = 'completed';
  g.find(L, 'Design').title = 'Design and drawings';
  g.add(L, 'Buy solder', g.find(L, 'Prototype').id, '', { notes: 'from the shop' });
  g.add(L, 'Retrospective', '', g.find(L, 'Release').id, { due: '2026-07-01T00:00:00.000Z' });
  g.del(L, g.find(L, 'Gather needs'));
  g.move(L, g.find(L, 'Documentation'), g.find(L, 'Testing and validation').id);
  g.move(L, g.find(L, 'Release'), '', g.find(L, 'Requirements').id);
  L.title = 'Product development';
  calls = await syncNow();
  await same('completed, renamed, added, deleted, moved and reordered in Google Tasks: the tree follows', 'Product development', L);
  log((await node('Buy solder')).note === 'from the shop' && (await node('Retrospective')).due === '2026-07-01', 'notes and dates come back');
  log(JSON.stringify((await node('Assembly')).children.map(c => c.text)) === '["Solder"]' && JSON.stringify((await node('Solder')).children.map(c => c.text)) === '["Check joints"]',
    'nodes deeper than Google Tasks can hold keep their place here');
  log(writes(calls).length === 0, 'taking the changes writes nothing back (' + writes(calls).join(', ') + ')');
  // a node deeper than Google Tasks can hold, moved there: its place here cannot follow, so the tree order goes back there
  g.move(L, g.find(L, 'Check joints'), g.find(L, 'Prototype').id);
  await syncNow();
  calls = await syncNow();
  await same('a flattened subtask moved there goes back to the tree order', 'Product development', L);
  log(writes(calls).length === 0 && JSON.stringify((await node('Solder')).children.map(c => c.text)) === '["Check joints"]', '…once, and it stays where it is here');

  // ---- changes made here go there ----
  await change((d, find) => {
    find('Layout and detail').done = true;
    find('Assembly').text = 'Assembly and wiring';
    find('Release').children.unshift({ id: 'new1', text: 'Press kit', done: false, collapsed: false, children: [] });
    find('Requirements').children.push({ id: 'new2', text: 'Review with the client', done: false, collapsed: false, children: [{ id: 'new3', text: 'Book a room', done: false, collapsed: false, children: [] }] });
    const tv = find('Testing and validation'); tv.children = tv.children.filter(k => k.text !== 'Execution and report');
    const pr = find('Prototype'); const bs = pr.children.find(k => k.text === 'Buy solder'); pr.children = pr.children.filter(k => k !== bs); find('Design and drawings').children.push(bs);
    find('Product development').children.reverse();
    find('Solder').note = 'lead-free';
  });
  await syncNow();
  await same('done, renamed, added, deleted, moved and reordered here: Google Tasks follows', 'Product development', L);
  log(g.find(L, 'Solder').notes === 'lead-free', 'a change to a flattened node goes there too');

  // ---- both sides at once ----
  g.find(L, 'Book a room').status = 'completed';
  g.add(L, 'Added there');
  g.find(L, 'Press kit').title = 'Press kit (there)';
  await change((d, find) => { find('Press kit').text = 'Press kit (here)'; find('Release').children.push({ id: 'new4', text: 'Added here', done: false, collapsed: false, children: [] }); });
  await syncNow();
  await same('changes on both sides at once are merged (this app wins on the same task)', 'Product development', L);
  log((await node('Book a room')).done && !!(await node('Added there')), 'what changed only there is kept');

  // ---- the sign-in expires: background syncs wait, "Sync now" signs in again ----
  await page.evaluate(() => { window.__gisLife = 3600; });
  g.reject401 = 1; g.add(L, 'While signed out');
  await page.evaluate(() => window.__trees.sync());
  log(/Sign in to Google again/.test(await page.textContent('#s-links')), 'an expired sign-in is shown on the synced branch');
  const req = await page.evaluate(() => window.__gisReq);
  await page.click('#s-syncnow'); await waitStatus(/^(Everything|Could not)/);
  log(/^Everything is in sync/.test(await status()) && await page.evaluate(() => window.__gisReq) === req + 1 && !!(await node('While signed out')), '"Sync now" signs in again and syncs');

  // ---- import a list ----
  const H = g.list('Home'); const k = g.add(H, 'Kitchen'); g.add(H, 'Paint the walls', k.id); g.add(H, 'Garden', '', k.id, { status: 'completed' });
  await page.click('#s-gimport'); await waitStatus(/^(Choose|No other|Could not)/);
  log(JSON.stringify(await page.$$eval('#s-glist option', o => o.map(x => x.textContent))) === '["Home"]', 'the lists to import leave out the ones already synced');
  await page.click('#s-gdo'); await waitStatus(/^(Imported|Could not)/);
  log(/^Imported "Home": 3 tasks/.test(await status()), 'status: ' + await status());
  await same('the imported list becomes a new tree with the same tasks', 'Home', H);

  // ---- the list deleted there ----
  g.lists.delete(H.id);
  await syncNow();
  log(/stopped: the Google Tasks list was deleted/.test(await page.textContent('#s-links')) && !!(await node('Kitchen')), 'a list deleted in Google Tasks stops its sync and keeps the tree here');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll Google Tasks checks passed');
  process.exit(failed ? 1 : 0);
})();
