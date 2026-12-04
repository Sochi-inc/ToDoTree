// Microsoft To Do two-way sync test. The Microsoft sign-in (authorize page and token endpoint, with PKCE) and
// Microsoft Graph are in-memory fakes (Playwright routes); the page is served from an https origin, as the sign-in needs.
const { launch } = require('./browser');
const crypto = require('crypto');
const fs = require('fs'), nodePath = require('path');
const html = fs.readFileSync(nodePath.resolve(__dirname, '..', 'index.html'), 'utf8');
const ORIGIN = 'https://todotree.test';
const APP_ID = '0f1e2d3c-4b5a-6978-8a9b-acbdcedf0123';
const LOGIN = 'https://login.microsoftonline.com/common/oauth2/v2.0';

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
const b64url = b => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// ---- the Microsoft sign-in: codes bound to a PKCE challenge, access and refresh tokens ----
function fakeLogin() {
  const st = { codes: new Map(), access: '', refresh: '', n: 1, grants: [], deny: false, authorizes: 0 };
  const cors = { 'access-control-allow-origin': ORIGIN };
  st.authorize = route => {
    const q = new URL(route.request().url()).searchParams;
    st.authorizes++;
    const ok = q.get('client_id') === APP_ID && q.get('response_type') === 'code' && q.get('code_challenge_method') === 'S256' &&
      /Tasks\.ReadWrite/.test(q.get('scope')) && /offline_access/.test(q.get('scope')) && q.get('redirect_uri') === ORIGIN + '/';
    const back = new URL(q.get('redirect_uri') || ORIGIN + '/');
    back.searchParams.set('state', q.get('state') || '');
    if (!ok || st.deny) back.searchParams.set('error', st.deny ? 'access_denied' : 'invalid_request');
    else { const code = 'code-' + st.n++; st.codes.set(code, q.get('code_challenge')); back.searchParams.set('code', code); }
    return route.fulfill({ contentType: 'text/html', body: '<p>Signing in…</p><script>setTimeout(() => location.replace(' + JSON.stringify(back.href) + '), 30)</script>' });
  };
  const tokens = () => { st.access = 'acc-' + st.n++; st.refresh = 'ref-' + st.n++; return { token_type: 'Bearer', access_token: st.access, refresh_token: st.refresh, expires_in: 3600 }; };
  st.token = route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-methods': 'POST' } });
    const f = new URLSearchParams(req.postData() || ''), bad = d => route.fulfill({ status: 400, headers: cors, contentType: 'application/json', body: JSON.stringify({ error: 'invalid_grant', error_description: d + '\r\nTrace ID: 1' }) });
    st.grants.push(f.get('grant_type'));
    if (f.get('client_id') !== APP_ID || /secret/.test(req.postData())) return bad('AADSTS700016: wrong client');
    if (f.get('grant_type') === 'authorization_code') {
      const ch = st.codes.get(f.get('code')); st.codes.delete(f.get('code'));
      if (!ch || b64url(crypto.createHash('sha256').update(f.get('code_verifier') || '').digest()) !== ch || f.get('redirect_uri') !== ORIGIN + '/') return bad('AADSTS50148: the code_verifier does not match');
    } else if (f.get('grant_type') !== 'refresh_token' || f.get('refresh_token') !== st.refresh) return bad('AADSTS700084: the refresh token has expired');
    return route.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify(tokens()) });
  };
  return st;
}

// ---- tiny in-memory Microsoft To Do: lists of tasks, a task holds its steps (checklistItems) ----
function fakeTodo(login) {
  const st = { lists: new Map(), n: 1, calls: [], noExpand: false, busy: 0 };
  const cors = { 'access-control-allow-origin': ORIGIN, 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'access-control-expose-headers': 'retry-after' };
  const json = (route, o, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, contentType: 'application/json', body: o == null ? '' : JSON.stringify(o) });
  const nf = route => json(route, { error: { code: 'ErrorItemNotFound', message: 'The specified object was not found in the store.' } }, 404);
  st.list = (name, extra = {}) => { const l = { id: 'AQMkL' + st.n++ + '/=', displayName: name, tasks: new Map(), ...extra }; st.lists.set(l.id, l); return l; };
  st.add = (l, title, extra = {}) => { const t = { id: 'AAMkT' + st.n++ + '+=', title, status: 'notStarted', importance: 'normal', body: { content: '', contentType: 'text' }, categories: [], checklistItems: [], ...extra }; l.tasks.set(t.id, t); return t; };
  st.step = (t, name, isChecked = false) => { const c = { id: 'S' + st.n++, displayName: name, isChecked }; t.checklistItems.push(c); return c; };
  const out = (t, steps) => { const o = { ...t }; if (steps) o.checklistItems = t.checklistItems.map(c => ({ ...c })); else delete o.checklistItems; return o; };
  st.handler = async route => {
    const req = route.request(), url = new URL(req.url()), m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (req.headers()['authorization'] !== 'Bearer ' + login.access) return json(route, { error: { code: 'InvalidAuthenticationToken', message: 'Access token has expired' } }, 401);
    if (st.busy > 0) { st.busy--; return json(route, { error: { code: 'TooManyRequests', message: 'slow down' } }, 429, { 'retry-after': '1' }); }
    const raw = url.pathname.replace(/^\/v1\.0/, ''), q = url.searchParams;
    const p = raw.split('/').map(x => decodeURIComponent(x).replace(/\//g, '%2F')).join('/');   // ids may hold "/": kept encoded
    st.calls.push(m + ' ' + p);
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    let mm;
    if (p === '/me/todo/lists') {
      if (m === 'POST') return json(route, (({ tasks, ...x }) => x)(st.list(body.displayName)), 201);
      return json(route, { value: [...st.lists.values()].map(({ tasks, ...x }) => x) });
    }
    if ((mm = p.match(/^\/me\/todo\/lists\/([^/]+)(?:\/tasks(?:\/([^/]+)(?:\/checklistItems(?:\/([^/]+))?)?)?)?$/))) {
      const id = x => x && decodeURIComponent(x);
      const l = st.lists.get(id(mm[1])); if (!l) return nf(route);
      const tail = p.slice(('/me/todo/lists/' + mm[1]).length);
      if (!tail) {
        if (m === 'PATCH') l.displayName = body.displayName;
        return json(route, { id: l.id, displayName: l.displayName, wellknownListName: l.wellknownListName || 'none' });
      }
      if (tail === '/tasks') {
        if (m === 'POST') {
          if (body.recurrence && !body.dueDateTime) return json(route, { error: { message: 'a repeating task needs a due date' } }, 400);
          if ('recurrence' in body && body.recurrence === null || 'dueDateTime' in body && body.dueDateTime === null) return json(route, { error: { message: 'null in a new task' } }, 400);
          return json(route, out(st.add(l, body.title, { ...body, checklistItems: [] }), false), 201);
        }
        const exp = q.get('$expand');
        if (exp && (st.noExpand || exp !== 'checklistItems')) return json(route, { error: { code: 'BadRequest', message: 'Expand is not supported' } }, 400);
        const all = [...l.tasks.values()], from = +(q.get('$skip') || 0);        // pages of 3, to follow @odata.nextLink
        const next = new URL(url.href); next.searchParams.set('$skip', String(from + 3));
        return json(route, { value: all.slice(from, from + 3).map(t => out(t, !!exp)), ...(from + 3 < all.length ? { '@odata.nextLink': next.href } : {}) });
      }
      const t = l.tasks.get(id(mm[2])); if (!t) return nf(route);
      if (!mm[3] && !/checklistItems$/.test(tail)) {
        if (m === 'DELETE') { l.tasks.delete(t.id); return json(route, null, 204); }
        if (m === 'PATCH') { for (const k in body) { if (body[k] === null) delete t[k]; else t[k] = body[k]; } }
        return json(route, out(t, false));
      }
      if (!mm[3]) {
        if (m === 'POST') return json(route, st.step(t, body.displayName, !!body.isChecked), 201);
        return json(route, { value: t.checklistItems.map(c => ({ ...c })) });
      }
      const c = t.checklistItems.find(x => x.id === id(mm[3])); if (!c) return nf(route);
      if (m === 'DELETE') { t.checklistItems.splice(t.checklistItems.indexOf(c), 1); return json(route, null, 204); }
      if (m === 'PATCH') Object.assign(c, body);
      return json(route, { ...c });
    }
    return json(route, { error: { message: 'unsupported ' + m + ' ' + p } }, 400);
  };
  // A list as To Do shows it, without order (To Do has none an app can set): "task [step, step]" sorted
  st.view = l => [...l.tasks.values()].map(t => t.title + ' [' + t.checklistItems.map(c => c.displayName).sort().join(', ') + ']').sort();
  st.find = (l, title) => [...l.tasks.values()].find(t => t.title === title);
  st.findStep = (l, name) => { for (const t of l.tasks.values()) { const c = t.checklistItems.find(x => x.displayName === name); if (c) return c; } return null; };
  return st;
}

(async () => {
  const browser = await launch();
  const login = fakeLogin(), td = fakeTodo(login);
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
  await ctx.route(u => u.origin === ORIGIN, r => r.fulfill({ contentType: 'text/html', body: html }));
  await ctx.route(LOGIN + '/authorize**', login.authorize);
  await ctx.route(LOGIN + '/token', login.token);
  await ctx.route('https://graph.microsoft.com/**', td.handler);
  const page = await ctx.newPage(), popups = [];
  ctx.on('page', p => popups.push(p));
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(ORIGIN + '/'); await page.waitForTimeout(400);

  const status = () => page.textContent('#s-status');
  const waitStatus = re => page.waitForFunction(r => new RegExp(r).test(document.querySelector('#s-status').textContent), re.source, { timeout: 10000 });
  const writes = c => c.filter(x => !/^GET /.test(x));
  const syncNow = async () => { const c = td.calls.length; await page.evaluate(() => window.__trees.sync()); return td.calls.slice(c); };
  const change = fn => page.evaluate(`(() => { const d = window.__trees.data, find = t => { let r = null; for (const tr of d.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r; }; (${fn})(d, find); window.__trees.render(); window.__trees.save(); })()`);
  // What To Do should show for a branch: its children as tasks, everything under each as its steps
  const expected = rootText => page.evaluate(t => {
    let root = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t && !root) root = n; n.children.forEach(w); })(tr.root);
    const all = n => n.children.flatMap(k => [k.text, ...all(k)]);
    return root.children.map(c => c.text + ' [' + all(c).sort().join(', ') + ']').sort();
  }, rootText);
  const leaves = rootText => page.evaluate(t => {
    let root = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t && !root) root = n; n.children.forEach(w); })(tr.root);
    const out = {}; (function w(n) { if (!n.children.length) out[n.text] = !!n.done; n.children.forEach(w); })(root); return out;
  }, rootText);
  const same = async (msg, rootText, l) => {
    const a = JSON.stringify(await expected(rootText)), b = JSON.stringify(td.view(l));
    const lv = await leaves(rootText), bad = Object.entries(lv).filter(([t, d]) => {
      const x = td.find(l, t), c = td.findStep(l, t);
      return x ? (x.status === 'completed') !== d : c ? c.isChecked !== d : true;
    });
    log(a === b && !bad.length, msg + (a === b ? '' : '\n  here  ' + a + '\n  there ' + b) + (bad.length ? ' (done differs: ' + bad.map(x => x[0]).join(', ') + ')' : ''));
  };
  const node = t => page.evaluate(t => { let r = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r && JSON.parse(JSON.stringify(r)); }, t);
  const order = t => node(t).then(n => n.children.map(c => c.text));

  // ---- the dialog without an app ID ----
  await page.click('#sendBtn');
  await page.click('#s-sauto');                                  // syncs only when the test asks: no automatic sync racing with it
  log(await page.isVisible('#s-mcid') && (await page.textContent('#s-mredir')) === ORIGIN + '/', 'without the host\'s app ID the dialog asks for one and shows the redirect URI to register');
  await page.fill('#s-mcid', 'not-an-id'); await page.click('#s-mlink');
  log(/application \(client\) ID/.test(await status()) && !login.authorizes, 'an app ID of the wrong shape is refused before any window opens');

  // ---- sign in and sync the sample tree (with a branch deeper than To Do can hold) ----
  await change((d, find) => {
    find('Assembly').children.push({ id: 'deep1', text: 'Solder', done: false, collapsed: false, children: [{ id: 'deep2', text: 'Check joints', done: false, collapsed: false, children: [] }] });
    Object.assign(find('Release'), { due: '2026-06-01', rep: 'w', tags: ['launch'], note: 'Ship it' });
  });
  await page.fill('#s-mcid', APP_ID);
  await page.click('#s-msign'); await waitStatus(/^(Signed in|Could not|Microsoft|The Microsoft)/);
  log(/^Signed in with Microsoft/.test(await status()) && await page.textContent('#s-msign') === 'Signed in with Microsoft' && await page.$eval('#sv-mstodo', e => e.classList.contains('is-conn')),
    'step 1 of the card: "Sign in with Microsoft" on its own');
  await page.click('#s-mlink'); await waitStatus(/^(Synced|Could not|Microsoft|The Microsoft)/);
  log(/^Synced with Microsoft To Do: the list "Process: product development"/.test(await status()), 'status: ' + await status());
  log(login.grants.join() === 'authorization_code', 'one sign-in: an authorization code checked against its PKCE challenge, no secret');
  const signInWin = popups[0];
  log(!!signInWin && signInWin.isClosed(), 'the sign-in window closed itself');
  const L = [...td.lists.values()].find(l => l.displayName === 'Process: product development');
  log(!!L, 'a To Do list named after the branch');
  await same('its children are tasks, everything under them their steps, with done ones ticked', 'Process: product development', L);
  const rel = td.find(L, 'Release'), ly = td.findStep(L, 'Layout and detail'), oc = td.findStep(L, 'Order components');
  const relDue = new Date(rel.dueDateTime.dateTime + 'Z');
  log(rel.recurrence && rel.recurrence.pattern.type === 'weekly' && rel.recurrence.pattern.daysOfWeek.length === 1 && rel.dueDateTime.timeZone === 'UTC' &&
    relDue.getFullYear() + '-' + String(relDue.getMonth() + 1).padStart(2, '0') + '-' + String(relDue.getDate()).padStart(2, '0') === '2026-06-01' &&
    rel.categories.join() === 'launch' && rel.body.content === 'Ship it', 'due date (local midnight), weekly repeat, category and note are carried over');
  log(!!ly && !!oc, 'deeper nodes are steps');
  let calls = await syncNow();
  log(writes(calls).length === 0, 'syncing again without changes writes nothing (' + calls.length + ' reads)');

  // ---- changes made in To Do come here ----
  td.find(L, 'Requirements').title = 'Requirements (final)';
  td.find(L, 'Testing and validation').status = 'completed';
  td.findStep(L, 'Test plan').isChecked = true;
  td.findStep(L, 'Documentation').displayName = 'User guide';
  td.step(td.find(L, 'Prototype'), 'Buy solder');
  td.add(L, 'Retrospective', { importance: 'high', categories: ['team', 'Q3 review'], dueDateTime: { dateTime: '2026-07-01T22:00:00.0000000', timeZone: 'UTC' }, body: { content: '<p>Bring <b>notes</b></p>', contentType: 'html' } });
  td.find(L, 'Design').importance = 'low';
  const pr = td.find(L, 'Prototype'); pr.checklistItems = pr.checklistItems.filter(c => c.displayName !== 'Assembly');
  td.find(L, 'Release').recurrence = { pattern: { type: 'daily', interval: 1 }, range: { type: 'noEnd', startDate: '2026-06-01' } };
  L.displayName = 'Product development';
  calls = await syncNow();
  await same('renamed, completed, ticked, added and deleted in To Do: the tree follows', 'Product development', L);
  const retro = await node('Retrospective'), d7 = new Date('2026-07-01T22:00:00Z');
  log(retro && retro.prio === 3 && retro.tags.join() === 'team,Q3-review' && retro.note === 'Bring notes' &&
    retro.due === d7.getFullYear() + '-' + String(d7.getMonth() + 1).padStart(2, '0') + '-' + String(d7.getDate()).padStart(2, '0'), 'importance, categories, an HTML note and a due date (as the local day) come back');
  log((await node('Design')).prio === 1 && (await node('Release')).rep === 'd', 'low importance and a new repeat come back');
  log((await node('Layout and detail')).prio === 2, 'a Medium priority sent as "high" stays Medium here');
  log(!(await node('Assembly')) && JSON.stringify(await order('Prototype')) === '["Order components","Solder","Buy solder"]' && JSON.stringify(await order('Solder')) === '["Check joints"]',
    'a step deleted there is deleted here; the steps that were under it here stay, under its parent');
  const back = writes(calls);
  log(back.length === 1 && /^PATCH .*\/checklistItems\//.test(back[0]) && td.findStep(L, 'Execution and report').isChecked,
    'the only write back: a task completed there ticks its steps here, and those ticks go there too (' + back.join(', ') + ')');
  // what was synced as a step keeps its other fields here
  await change((d, find) => { find('Order components').note = 'two suppliers'; });
  calls = await syncNow(); calls = calls.concat(await syncNow());
  log(writes(calls).length === 0 && (await node('Order components')).note === 'two suppliers', 'a note on a step stays here (a step has no note there) and nothing goes back and forth');

  // ---- changes made here go there ----
  const before = await order('Product development');
  await change((d, find) => {
    find('User guide').done = true;
    find('Prototype').text = 'Prototype v2';
    find('Retrospective').children.push({ id: 'new1', text: 'Book a room', done: false, collapsed: false, children: [] });
    find('Product development').children.push({ id: 'new2', text: 'Marketing', done: false, collapsed: false, prio: 3, due: '2026-08-10', children: [{ id: 'new3', text: 'Press kit', done: false, collapsed: false, children: [] }] });
    const root = find('Product development'), des = find('Design');
    root.children = root.children.filter(k => k !== des); find('Testing and validation').children.push(des);   // a task under another
    const bs = find('Buy solder'); find('Prototype v2').children = find('Prototype v2').children.filter(k => k !== bs); root.children.push(bs);   // a step out
    find('Release').children = find('Release').children.filter(k => k.text !== 'Delivery');
    find('Release').due = '2026-06-05';
    root.children.reverse();
  });
  calls = await syncNow();
  await same('done, renamed, added, deleted and moved here: To Do follows', 'Product development', L);
  const mk = td.find(L, 'Marketing');
  log(mk && mk.importance === 'high' && !!mk.dueDateTime && !td.find(L, 'Design') && !!td.findStep(L, 'Schema and architecture') && !!td.find(L, 'Buy solder'),
    'a new task with its fields; a task moved under another and a step moved out are made again in their new place');
  log(td.find(L, 'Release').recurrence.pattern.type === 'daily', 'a new due date keeps the repeat');
  const after = await order('Product development'), want = [...before.filter(x => x !== 'Design').map(x => x === 'Prototype' ? 'Prototype v2' : x), 'Marketing', 'Buy solder'].reverse();
  log(JSON.stringify(after) === JSON.stringify(want), 'the order here is kept (To Do has none to follow)');
  calls = await syncNow();
  log(writes(calls).length === 0, 'and the next sync has nothing to do (' + writes(calls).join(', ') + ')');

  // ---- both sides at once ----
  td.findStep(L, 'Book a room').isChecked = true;
  td.add(L, 'Added there');
  td.find(L, 'Marketing').title = 'Marketing (there)';
  await change((d, find) => { find('Marketing').text = 'Marketing (here)'; find('Release').children.push({ id: 'new4', text: 'Added here', done: false, collapsed: false, children: [] }); });
  await syncNow();
  await same('changes on both sides at once are merged (this app wins on the same task)', 'Product development', L);
  log((await node('Book a room')).done && !!(await node('Added there')) && !!(await node('Marketing (here)')), 'what changed only there is kept');

  // ---- tokens: an expired access token is renewed without a window; an expired refresh token needs a sign-in ----
  login.access = 'revoked';
  td.add(L, 'After renewal');
  await syncNow();
  log(!!(await node('After renewal')) && login.grants.slice(-1)[0] === 'refresh_token' && popups.length === 1, 'an expired access token is renewed with the refresh token, without a window');
  login.access = 'revoked'; login.refresh = 'gone';
  td.add(L, 'While signed out');
  await syncNow();
  log(/Sign in with Microsoft again/.test(await page.textContent('#s-links')) && !(await node('While signed out')), 'an expired sign-in is shown on the synced branch');
  await page.click('#s-syncnow'); await waitStatus(/^(Everything|Could not)/);
  log(/^Everything is in sync/.test(await status()) && popups.length === 2 && !!(await node('While signed out')), '"Sync now" opens the sign-in window and syncs');

  // ---- Graph without $expand, and a 429 ----
  td.noExpand = true; td.busy = 1;
  td.step(td.find(L, 'Marketing (here)'), 'Slides');
  await syncNow();
  log(!!(await node('Slides')) && (await node('Slides')) && JSON.stringify(await order('Marketing (here)')).includes('Slides'), 'without $expand the steps are read task by task, and a 429 waits and retries');
  td.noExpand = false;

  // ---- import a list ----
  const H = td.list('Home'); const k = td.add(H, 'Kitchen'); td.step(k, 'Paint the walls'); td.add(H, 'Garden', { status: 'completed' });
  td.list('Flagged email', { wellknownListName: 'flaggedEmails' });
  await page.click('#s-mimport'); await waitStatus(/^(Choose|No other|Could not)/);
  const opts = await page.$$eval('#s-mlist option', o => o.map(x => x.textContent));
  log(JSON.stringify(opts) === '["Home"]', 'the lists to import leave out flagged email and the ones already synced (' + opts.join(', ') + ')');
  await page.click('#s-mdo'); await waitStatus(/^(Imported|Could not)/);
  log(/^Imported "Home": 3 tasks/.test(await status()), 'status: ' + await status());
  await same('the imported list becomes a new tree with the same tasks', 'Home', H);

  // ---- the list deleted there ----
  td.lists.delete(H.id);
  await syncNow();
  log(/stopped: the Microsoft To Do list was deleted/.test(await page.textContent('#s-links')) && !!(await node('Kitchen')), 'a list deleted in To Do stops its sync and keeps the tree here');

  // ---- a refused sign-in, then sign out ----
  await page.click('#s-mout');
  log(/Signed out of Microsoft/.test(await status()) && await page.isDisabled('#s-mout'), 'Sign out forgets the tokens');
  login.deny = true;
  await page.click('#s-mimport'); await waitStatus(/^(Microsoft did not|Could not|Choose)/);
  log(/^Microsoft did not sign you in: access_denied/.test(await status()), 'a refused sign-in is reported: ' + await status());

  // the sign-in window does not start the app
  const started = await page.evaluate(async origin => {
    const w = window.open(origin + '/?code=x&state=todotree-ms-test', 'probe');
    await new Promise(r => setTimeout(r, 600));
    const s = !!w.__trees; w.close(); return s;
  }, ORIGIN);
  log(!started, 'a page opened as the sign-in window does not start the app');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll Microsoft To Do checks passed');
  process.exit(failed ? 1 : 0);
})();
