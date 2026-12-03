// "Send" test for Google Calendar (Google Tasks syncs: tests/gtasks.js): Google sign-in and Calendar are in-memory fakes
// (Playwright routes), so the real code of the app runs end to end without credentials or network access.
const { launch } = require('./browser');
const fs = require('fs'), nodePath = require('path');
const indexPath = nodePath.resolve(__dirname, '..', 'index.html');
const html = fs.readFileSync(indexPath, 'utf8');
const ORIGIN = 'https://todotree.test';
const CLIENT_ID = '1234567890-abcdef.apps.googleusercontent.com';

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

// ---- tiny in-memory Google Tasks and Google Calendar ---------------------------------------------------------
function fakeGoogle() {
  const st = { lists: new Map(), cals: new Map(), n: 1, token: 'fake-token', calls: [], reject401: 0 };
  const cors = { 'access-control-allow-origin': ORIGIN, 'access-control-allow-headers': 'authorization,content-type',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  const json = (route, o, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: o == null ? '' : JSON.stringify(o) });
  const nf = route => json(route, { error: { code: 404, message: 'Not Found' } }, 404);
  // Google Tasks keeps the order of the siblings under each parent ('' = top level)
  const place = (l, t, parent, previous) => {
    const sib = l.order.get(parent) || []; l.order.set(parent, sib);
    sib.splice(previous ? sib.indexOf(previous) + 1 : 0, 0, t.id); t.parent = parent;
  };
  const unplace = (l, t) => { const sib = l.order.get(t.parent) || []; sib.splice(sib.indexOf(t.id), 1); };
  st.handler = async route => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname, m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (st.reject401 > 0) { st.reject401--; return json(route, { error: { message: 'unauthenticated' } }, 401); }
    if (req.headers()['authorization'] !== 'Bearer ' + st.token) return json(route, { error: { message: 'unauthenticated' } }, 401);
    st.calls.push(m + ' ' + p);
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    let mm;
    if (url.host === 'tasks.googleapis.com') {
      if (m === 'POST' && p === '/tasks/v1/users/@me/lists') {
        const l = { id: 'L' + st.n++, title: body.title, tasks: new Map(), order: new Map() }; st.lists.set(l.id, l); return json(route, { id: l.id });
      }
      if ((mm = p.match(/^\/tasks\/v1\/users\/@me\/lists\/([^/]+)$/)) && m === 'PATCH') {
        const l = st.lists.get(mm[1]); if (!l) return nf(route); l.title = body.title; return json(route, { id: l.id });
      }
      if ((mm = p.match(/^\/tasks\/v1\/lists\/([^/]+)\/tasks(?:\/([^/]+))?(\/move)?$/))) {
        const l = st.lists.get(mm[1]); if (!l) return nf(route);
        const parent = url.searchParams.get('parent') || '', previous = url.searchParams.get('previous') || '';
        if (m === 'POST' && !mm[2]) {
          const t = { id: 'T' + st.n++, ...body }; l.tasks.set(t.id, t); place(l, t, parent, previous); return json(route, t);
        }
        const t = l.tasks.get(mm[2]); if (!t) return nf(route);
        if (m === 'POST' && mm[3]) { unplace(l, t); place(l, t, parent, previous); return json(route, t); }
        if (m === 'PATCH') { Object.assign(t, body); return json(route, t); }
        if (m === 'DELETE') {                                       // a task goes away with its subtasks
          unplace(l, t); l.tasks.delete(t.id);
          for (const k of [...l.tasks.values()]) if (k.parent === t.id) { unplace(l, k); l.tasks.delete(k.id); }
          return json(route, null, 204);
        }
      }
    } else {
      if (m === 'POST' && p === '/calendar/v3/calendars') {
        const c = { id: 'C' + st.n++ + '@group.calendar.google.com', summary: body.summary, events: new Map() }; st.cals.set(c.id, c); return json(route, { id: c.id });
      }
      if ((mm = p.match(/^\/calendar\/v3\/calendars\/([^/]+)(\/events(?:\/([^/]+))?)?$/))) {
        const c = st.cals.get(decodeURIComponent(mm[1])); if (!c) return nf(route);
        if (!mm[2] && m === 'GET') return json(route, { id: c.id, summary: c.summary });
        if (m === 'POST' && !mm[3]) { const e = { id: 'e' + st.n++, ...body }; c.events.set(e.id, e); return json(route, e); }
        const e = c.events.get(mm[3]); if (!e) return json(route, { error: { message: 'Resource has been deleted' } }, 410);
        if (m === 'PUT') { c.events.set(e.id, { id: e.id, ...body }); return json(route, c.events.get(e.id)); }
        if (m === 'DELETE') { c.events.delete(e.id); return json(route, null, 204); }
      }
    }
    return json(route, { error: { message: 'unsupported ' + m + ' ' + p } }, 400);
  };
  // The list as Google Tasks shows it: [title, status, due, [subtask titles]] in order
  st.view = listId => {
    const l = st.lists.get(listId); if (!l) return null;
    return (l.order.get('') || []).map(id => { const t = l.tasks.get(id); return [t.title, t.status, t.due || null, (l.order.get(id) || []).map(k => l.tasks.get(k).title)]; });
  };
  return st;
}

const GIS_STUB = `
window.google = { accounts: { oauth2: {
  initTokenClient(cfg) {
    window.__gisScope = cfg.scope;
    return { requestAccessToken(o) {
      window.__gisReq = (window.__gisReq || 0) + 1;
      setTimeout(() => cfg.callback({ access_token: window.__gisToken || 'fake-token', expires_in: 3600 }), 5);
    } };
  },
  revoke(t, cb) { window.__revoked = t; if (cb) cb({}); }
} } };`;

(async () => {
  const browser = await launch();
  const errors = [];

  // ---------- 1) from a file:// page the dialog explains why sign-in is unavailable ----------
  {
    const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
    page.on('pageerror', e => errors.push('pageerror(file): ' + e.message));
    await page.goto(require('url').pathToFileURL(indexPath).href); await page.waitForTimeout(300);
    await page.click('#sendBtn');
    log(await page.isVisible('#snd') && /file:\/\//.test(await page.textContent('#s-ginfo')) && await page.isDisabled('#s-gtasks') && await page.isDisabled('#s-gimport') && await page.isDisabled('#s-gcal'),
      'file:// page: the Send dialog explains the limitation and the Google buttons are disabled');
    await page.keyboard.press('Escape');
    log(!(await page.isVisible('#snd')), 'Esc closes the Send dialog');
    await page.close();
  }

  // ---------- 2) https page with fake Google ----------
  const g = fakeGoogle();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 800 }, reducedMotion: 'reduce' });
  await ctx.route(ORIGIN + '/', r => r.fulfill({ contentType: 'text/html', body: html }));
  await ctx.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType: 'application/javascript', body: GIS_STUB }));
  await ctx.route('https://tasks.googleapis.com/**', g.handler);
  await ctx.route('https://www.googleapis.com/calendar/**', g.handler);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(ORIGIN + '/'); await page.waitForTimeout(400);

  const status = () => page.textContent('#s-status');
  const waitStatus = (re, t = 5000) => page.waitForFunction(r => new RegExp(r).test(document.querySelector('#s-status').textContent), re.source, { timeout: t });
  const model = fn => page.evaluate(fn);
  const change = (fn, arg) => page.evaluate(`(() => { const arg = ${JSON.stringify(arg)}; const d = window.__trees.data, find = t => { let r = null; (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(d.trees.find(x => x.id === d.current).root); return r; }; (${fn})(d, find); window.__trees.render(); })()`);
  const sendCal = async () => { const before = g.calls.length; await page.click('#s-gcal'); await waitStatus(/^(Sent|Could not|Nothing)|again/); return g.calls.slice(before); };
  const stored = () => model(() => JSON.parse(localStorage.getItem('trees:send')));

  await page.click('#sendBtn');
  log(/Process: product development/.test(await page.textContent('#s-what')) && /current tree/.test(await page.textContent('#s-what')),
    'with nothing selected the dialog sends the current tree');
  await page.fill('#s-gcid', 'nope'); await page.click('#s-gcal');
  log(/valid OAuth client ID/.test(await status()) && g.calls.length === 0, 'an invalid client ID is refused before talking to Google');

  // ---- Google Calendar ----
  const soon = await model(() => new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10));
  await change((d, find) => {
    find('Delivery').due = '2027-01-20'; find('Delivery').start = '2027-01-18'; find('Delivery').rep = 'w';
    find('Documentation').due = '2027-01-10';
    find('Gather needs').due = '2027-01-05';                    // done: no event
    delete find('Order components').due;
    find('Design').children.push({ id: 'new1', text: 'Review', children: [] });
  });
  await page.fill('#s-gcid', CLIENT_ID);
  await sendCal();
  const scope = await page.evaluate(() => window.__gisScope);
  log(/auth\/tasks\b/.test(scope) && /calendar\.app\.created/.test(scope) && !/auth\/calendar(\s|$)/.test(scope),
    'sign-in asks only for Google Tasks and for the calendars the app creates (' + scope + ')');
  let st = await stored(), calls;
  const cal = g.cals.get(st.gcal.calId), evs = () => [...cal.events.values()];
  log(cal && cal.summary === 'ToDoTree' && g.cals.size === 1, 'a "ToDoTree" calendar is created');
  log(evs().length === 2 && /2 events/.test(await status()), 'open tasks with dates become events, done ones do not (' + evs().map(e => e.summary).join(', ') + ')');
  const del = evs().find(e => e.summary === 'Delivery');
  log(del && del.start.date === '2027-01-18' && del.end.date === '2027-01-21' && del.recurrence[0] === 'RRULE:FREQ=WEEKLY',
    'all-day event over the start–due range, with the repeat');
  calls = await sendCal();
  log(!calls.some(c => /^(POST|PUT|DELETE) .*events/.test(c)), 'sending again without changes touches no event');
  await change((d, find) => { find('Delivery').due = '2027-01-22'; find('Documentation').done = true; find('Review').due = arg; }, soon);
  await sendCal();
  log(evs().length === 2 && evs().find(e => e.summary === 'Delivery').end.date === '2027-01-23' && !evs().some(e => e.summary === 'Documentation') &&
    evs().some(e => e.summary === 'Review' && e.start.date === soon), 'changed dates are updated, done tasks removed, new ones added');
  await change((d, find) => { const r = find('Release'); r.children = r.children.filter(c => c.text !== 'Delivery'); });
  await sendCal();
  log(evs().length === 1 && evs()[0].summary === 'Review', 'the event of a deleted node is removed');
  g.cals.clear();
  await sendCal();
  st = await stored();
  log(g.cals.size === 1 && g.cals.get(st.gcal.calId).events.size === 1, 'a calendar deleted in Google is created again');

  // ---- expired sign-in, then disconnect ----
  const reqBefore = await page.evaluate(() => window.__gisReq);
  g.reject401 = 1;
  await sendCal();
  log(/Sign in to Google again/.test(await status()), 'an expired sign-in is reported');
  await sendCal();
  log(/^Sent to Google Calendar/.test(await status()) && await page.evaluate(() => window.__gisReq) === reqBefore + 1, 'the next click signs in again and sends');
  await page.click('#s-gdisc');
  log(await page.evaluate(() => window.__revoked) === 'fake-token' && /Disconnected/.test(await status()) && await page.isDisabled('#s-gdisc'),
    'Disconnect revokes the token');
  st = await stored();
  log(st.google.clientId === CLIENT_ID && st.google.connected === false && Object.keys(st.gcal.items).length > 0, 'after Disconnect the ids stay, so a later send updates the same events');

  // ---- the dialog keeps keys away from the tree ----
  const nodesBefore = await page.$$eval('.node', n => n.length);
  await page.focus('#s-gcid'); await page.keyboard.press('Delete');
  await page.keyboard.press('Escape');
  log(!(await page.isVisible('#snd')) && await page.$$eval('.node', n => n.length) === nodesBefore, 'keys typed in the dialog do not reach the tree');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll send checks passed');
  process.exit(failed ? 1 : 0);
})();
