// Trello two-way sync test. The Trello API (boards, lists, cards, checklists, labels) and its token page are
// in-memory fakes (Playwright routes).
const { launch } = require('./browser');
const fs = require('fs'), nodePath = require('path');
const html = fs.readFileSync(nodePath.resolve(__dirname, '..', 'index.html'), 'utf8');
const ORIGIN = 'https://todotree.test';
const KEY = '0123456789abcdef0123456789abcdef';
const TOKEN = 'ATTA' + 'a1b2c3d4'.repeat(9);

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

// ---- tiny in-memory Trello ----
function fakeTrello() {
  const st = { boards: new Map(), lists: new Map(), cards: new Map(), checklists: new Map(), labels: new Map(), n: 1, calls: [], busy: 0, token: TOKEN };
  const COLORS = ['green', 'yellow', 'orange', 'red', 'purple', 'blue', 'sky', 'lime', 'pink', 'black'];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Accept, Content-Type', 'access-control-allow-methods': 'GET, PUT, POST, DELETE', 'access-control-expose-headers': 'retry-after' };
  const id = () => (st.n++).toString(16).padStart(24, '0');
  const json = (route, o, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, contentType: 'application/json', body: JSON.stringify(o) });
  const text = (route, s, status) => route.fulfill({ status, headers: cors, contentType: 'text/plain', body: s });
  const nf = route => text(route, 'The requested resource was not found.', 404);
  const sibs = (m, k, v) => [...m.values()].filter(x => x[k] === v && !x.closed);
  const place = (pos, list) => {                                 // Trello's pos: a number, "top" or "bottom"
    if (typeof pos === 'number' && pos > 0) return pos;
    const ps = list.map(x => x.pos);
    if (pos === 'top') return ps.length ? Math.min(...ps) / 2 : 16384;
    if (pos === 'bottom' || pos == null) return (ps.length ? Math.max(...ps) : 0) + 16384;
    throw new Error('invalid value for pos');
  };
  st.board = name => { const b = { id: id(), name, closed: false }; st.boards.set(b.id, b); return b; };
  st.list = (b, name, extra = {}) => { const l = { id: id(), idBoard: b.id, name, closed: false, ...extra }; l.pos = place(extra.pos, sibs(st.lists, 'idBoard', b.id)); st.lists.set(l.id, l); return l; };
  st.card = (l, name, extra = {}) => { const c = { id: id(), idBoard: l.idBoard, idList: l.id, name, desc: '', due: null, dueComplete: false, idLabels: [], closed: false, ...extra }; c.pos = place(extra.pos, sibs(st.cards, 'idList', l.id)); st.cards.set(c.id, c); return c; };
  st.checklist = (c, name = 'Checklist') => { const cl = { id: id(), idCard: c.id, idBoard: c.idBoard, name, checkItems: [] }; cl.pos = place('bottom', sibs(st.checklists, 'idCard', c.id)); st.checklists.set(cl.id, cl); return cl; };
  st.item = (cl, name, done = false) => { const it = { id: id(), name, state: done ? 'complete' : 'incomplete', idChecklist: cl.id }; it.pos = place('bottom', cl.checkItems); cl.checkItems.push(it); return it; };
  st.label = (b, name, color = 'green') => { const l = { id: id(), idBoard: b.id, name, color }; st.labels.set(l.id, l); return l; };
  const pick = (o, ks) => Object.fromEntries(ks.filter(k => k in o).map(k => [k, o[k]]));
  const only = (body, ks) => { const bad = Object.keys(body).filter(k => !ks.includes(k)); if (bad.length) throw new Error('invalid parameter ' + bad.join()); };
  st.handler = async route => {
    const req = route.request(), url = new URL(req.url()), m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const auth = req.headers()['authorization'] || '';
    if (!auth.includes('oauth_consumer_key="' + KEY + '"')) return text(route, 'invalid key', 401);
    if (!auth.includes('oauth_token="' + st.token + '"')) return text(route, 'invalid token', 401);
    if (url.searchParams.has('token') || url.searchParams.has('key')) return text(route, 'the token is in the address', 400);
    if (st.busy > 0) { st.busy--; return text(route, 'API_TOKEN_LIMIT_EXCEEDED', 429); }
    const p = url.pathname.replace(/^\/1/, '');
    st.calls.push(m + ' ' + p);
    let body = {};
    if (m === 'POST' || m === 'PUT') {
      if (!/application\/json/.test(req.headers()['content-type'] || '')) return text(route, 'expected JSON', 400);
      body = JSON.parse(req.postData() || '{}');
    }
    let mm;
    try {
      if (p === '/members/me/boards') return json(route, [...st.boards.values()].filter(b => !b.closed).map(b => pick(b, ['id', 'name'])));
      if (p === '/boards' && m === 'POST') { only(body, ['name', 'defaultLists']); if (body.defaultLists !== false) throw new Error('expected no default lists'); return json(route, st.board(body.name)); }
      if ((mm = p.match(/^\/boards\/([0-9a-f]{24})(\/\w+)?$/))) {
        const b = st.boards.get(mm[1]); if (!b) return nf(route);
        const sub = mm[2] || '';
        if (!sub) { if (m === 'PUT') { only(body, ['name']); b.name = body.name; } return json(route, pick(b, ['id', 'name', 'closed'])); }
        if (sub === '/lists') return json(route, sibs(st.lists, 'idBoard', b.id).map(l => pick(l, ['id', 'name', 'pos'])));
        if (sub === '/cards') return json(route, sibs(st.cards, 'idBoard', b.id).map(c => pick(c, ['id', 'name', 'desc', 'due', 'dueComplete', 'idList', 'idLabels', 'pos'])));
        if (sub === '/checklists') return json(route, [...st.checklists.values()].filter(cl => cl.idBoard === b.id).map(cl => ({ id: cl.id, idCard: cl.idCard, pos: cl.pos, checkItems: cl.checkItems.map(i => pick(i, ['id', 'name', 'state', 'pos'])) })));
        if (sub === '/labels' && m === 'GET') return json(route, [...st.labels.values()].filter(l => l.idBoard === b.id).map(l => pick(l, ['id', 'name'])));
        if (sub === '/labels' && m === 'POST') { only(body, ['name', 'color']); if (!COLORS.includes(body.color)) throw new Error('invalid color'); return json(route, st.label(b, body.name, body.color)); }
      }
      if (p === '/lists' && m === 'POST') { only(body, ['name', 'idBoard', 'pos']); const b = st.boards.get(body.idBoard); if (!b) return nf(route); return json(route, st.list(b, body.name, { pos: body.pos })); }
      if ((mm = p.match(/^\/lists\/([0-9a-f]{24})$/)) && m === 'PUT') {
        const l = st.lists.get(mm[1]); if (!l) return nf(route); only(body, ['name', 'pos', 'closed']);
        if ('pos' in body) l.pos = place(body.pos, sibs(st.lists, 'idBoard', l.idBoard).filter(x => x !== l));
        Object.assign(l, pick(body, ['name', 'closed'])); return json(route, l);
      }
      const cardIn = b => {
        const c = {};
        if ('idLabels' in b) { if (typeof b.idLabels !== 'string') throw new Error('idLabels: a comma-separated string'); c.idLabels = b.idLabels ? b.idLabels.split(',') : []; }
        if ('due' in b) { if (b.due !== null && isNaN(new Date(b.due))) throw new Error('invalid due'); c.due = b.due; }
        return { ...pick(b, ['name', 'desc', 'dueComplete', 'closed', 'idList']), ...c };
      };
      if (p === '/cards' && m === 'POST') {
        only(body, ['name', 'desc', 'due', 'dueComplete', 'idLabels', 'idList', 'pos']);
        const l = st.lists.get(body.idList); if (!l) return nf(route);
        return json(route, st.card(l, body.name, { ...cardIn(body), pos: body.pos }));
      }
      if ((mm = p.match(/^\/cards\/([0-9a-f]{24})$/)) && m === 'PUT') {
        const c = st.cards.get(mm[1]); if (!c) return nf(route); only(body, ['name', 'desc', 'due', 'dueComplete', 'idLabels', 'idList', 'pos', 'closed']);
        Object.assign(c, cardIn(body));
        if (body.idList) c.idList = body.idList;
        if ('pos' in body) c.pos = place(body.pos, sibs(st.cards, 'idList', c.idList).filter(x => x !== c));
        return json(route, c);
      }
      if (p === '/checklists' && m === 'POST') { only(body, ['idCard', 'name']); const c = st.cards.get(body.idCard); if (!c) return nf(route); const cl = st.checklist(c, body.name); return json(route, { id: cl.id, idCard: c.id, pos: cl.pos, checkItems: [] }); }
      if ((mm = p.match(/^\/checklists\/([0-9a-f]{24})\/checkItems$/)) && m === 'POST') {
        const cl = st.checklists.get(mm[1]); if (!cl) return nf(route); only(body, ['name', 'checked', 'pos']);
        const it = { id: id(), name: body.name, state: body.checked ? 'complete' : 'incomplete', idChecklist: cl.id, pos: place(body.pos, cl.checkItems) };
        cl.checkItems.push(it); return json(route, it);
      }
      if ((mm = p.match(/^\/cards\/([0-9a-f]{24})\/checkItem\/([0-9a-f]{24})$/))) {
        const cls = [...st.checklists.values()].filter(cl => cl.idCard === mm[1]), cl = cls.find(x => x.checkItems.some(i => i.id === mm[2]));
        if (!cl) return nf(route);
        const it = cl.checkItems.find(i => i.id === mm[2]);
        if (m === 'DELETE') { cl.checkItems.splice(cl.checkItems.indexOf(it), 1); return json(route, {}); }
        if (m === 'PUT') {
          only(body, ['name', 'state', 'pos']);
          if ('state' in body && !['complete', 'incomplete'].includes(body.state)) throw new Error('invalid state');
          Object.assign(it, pick(body, ['name', 'state']));
          if ('pos' in body) it.pos = place(body.pos, cl.checkItems.filter(x => x !== it));
          return json(route, it);
        }
      }
    } catch (e) { return text(route, e.message, 400); }
    return text(route, 'unsupported ' + m + ' ' + p, 400);
  };
  // A board as Trello shows it: "list: card [item, item]; card […]", in order
  const byPos = a => [...a].sort((x, y) => x.pos - y.pos);
  st.items = c => byPos([...st.checklists.values()].filter(cl => cl.idCard === c.id)).flatMap(cl => byPos(cl.checkItems));
  st.view = b => byPos(sibs(st.lists, 'idBoard', b.id)).map(l => l.name + ': ' + byPos(sibs(st.cards, 'idList', l.id)).map(c => c.name + ' [' + st.items(c).map(i => i.name).join(', ') + ']').join('; '));
  st.findList = (b, name) => sibs(st.lists, 'idBoard', b.id).find(l => l.name === name);
  st.findCard = (b, name) => sibs(st.cards, 'idBoard', b.id).find(c => c.name === name);
  st.findItem = (b, name) => { for (const c of sibs(st.cards, 'idBoard', b.id)) { const i = st.items(c).find(x => x.name === name); if (i) return i; } return null; };
  st.labelNames = c => c.idLabels.map(x => st.labels.get(x)).filter(l => l && l.name).map(l => l.name).sort();
  return st;
}

(async () => {
  const browser = await launch();
  const tr = fakeTrello();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
  await ctx.route(u => u.origin === ORIGIN, r => r.fulfill({ contentType: 'text/html', body: html }));
  await ctx.route('https://api.trello.com/**', tr.handler);
  await ctx.route('https://trello.com/**', r => r.fulfill({ contentType: 'text/html', body: '<p>You have granted access. Your token: <code>' + TOKEN + '</code></p>' }));
  const page = await ctx.newPage(), popups = [];
  ctx.on('page', p => popups.push(p));
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(ORIGIN + '/'); await page.waitForTimeout(400);

  const status = () => page.textContent('#s-status');
  const waitStatus = re => page.waitForFunction(r => new RegExp(r).test(document.querySelector('#s-status').textContent), re.source, { timeout: 10000 });
  const writes = c => c.filter(x => !/^GET /.test(x));
  const syncNow = async () => { const c = tr.calls.length; await page.evaluate(() => window.__trees.sync()); return tr.calls.slice(c); };
  const change = fn => page.evaluate(`(() => { const d = window.__trees.data, find = t => { let r = null; for (const tr of d.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r; }; (${fn})(d, find); window.__trees.render(); window.__trees.save(); })()`);
  // What Trello should show for a branch: its children as lists, theirs as cards, everything under a card as its items
  const expected = rootText => page.evaluate(t => {
    let root = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t && !root) root = n; n.children.forEach(w); })(tr.root);
    const all = n => n.children.flatMap(k => [k.text, ...all(k)]);
    return root.children.map(l => l.text + ': ' + l.children.map(c => c.text + ' [' + all(c).join(', ') + ']').join('; '));
  }, rootText);
  const leaves = rootText => page.evaluate(t => {
    let root = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t && !root) root = n; n.children.forEach(w); })(tr.root);
    const out = {}; root.children.forEach(l => l.children.forEach(function w(n) { if (!n.children.length) out[n.text] = !!n.done; n.children.forEach(w); })); return out;
  }, rootText);
  const same = async (msg, rootText, b) => {
    const a = JSON.stringify(await expected(rootText)), v = JSON.stringify(tr.view(b));
    const bad = Object.entries(await leaves(rootText)).filter(([t, d]) => {
      const c = tr.findCard(b, t), i = tr.findItem(b, t);
      return c ? c.dueComplete !== d : i ? (i.state === 'complete') !== d : true;
    });
    log(a === v && !bad.length, msg + (a === v ? '' : '\n  here  ' + a + '\n  there ' + v) + (bad.length ? ' (done differs: ' + bad.map(x => x[0]).join(', ') + ')' : ''));
  };
  const node = t => page.evaluate(t => { let r = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r && JSON.parse(JSON.stringify(r)); }, t);
  const order = t => node(t).then(n => n.children.map(c => c.text));
  const localDay = s => { const d = new Date(s); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  // ---- the dialog: a key, then a token from Trello's page ----
  await page.click('#sendBtn');
  await page.click('#s-sauto');                                  // syncs only when the test asks: no automatic sync racing with it
  log(await page.isVisible('#s-rkey'), 'without the host\'s key the dialog asks for one');
  await page.fill('#s-rkey', 'not-a-key'); await page.click('#s-rget');
  log(/32 letters and digits/.test(await status()) && !popups.length, 'a key of the wrong shape is refused');
  await page.fill('#s-rkey', KEY); await page.click('#s-rget');
  await page.waitForTimeout(300);
  const tokPage = popups[0], tq = tokPage && new URL(tokPage.url()).searchParams;
  log(!!tokPage && tq.get('key') === KEY && tq.get('scope') === 'read,write' && tq.get('expiration') === 'never' && tq.get('response_type') === 'token',
    '"Get a token…" opens Trello\'s page that grants a token for the key (' + (tokPage && tokPage.url()) + ')');
  await page.click('#s-rlink');
  log(/Paste your Trello token first/.test(await status()) && !tr.calls.length, 'no sync without a token');

  // ---- sync the sample tree (with a branch deeper than Trello can hold) ----
  await change((d, find) => {
    find('Assembly').children.push({ id: 'deep1', text: 'Solder', done: false, collapsed: false, children: [{ id: 'deep2', text: 'Check joints', done: false, collapsed: false, children: [] }] });
    Object.assign(find('Delivery'), { due: '2026-06-01', tags: ['launch', 'Q3'], note: 'Ship it' });
    find('Execution and report').children.push({ id: 'deep3', text: 'Write report', done: false, collapsed: false, children: [] });
  });
  await page.fill('#s-rtok', TOKEN);
  await page.click('#s-rlink'); await waitStatus(/^(Synced|Could not|Trello|Paste)/);
  log(/^Synced with Trello: the board "Process: product development"/.test(await status()), 'status: ' + await status());
  const B = [...tr.boards.values()].find(b => b.name === 'Process: product development');
  log(!!B, 'a Trello board named after the branch');
  await same('its children are lists, theirs cards, deeper nodes the items of their card, in order and with done ones ticked', 'Process: product development', B);
  const dl = tr.findCard(B, 'Delivery');
  log(dl && localDay(dl.due) === '2026-06-01' && new Date(dl.due).getHours() === 12 && dl.desc === 'Ship it' && JSON.stringify(tr.labelNames(dl)) === '["Q3","launch"]',
    'due date (local noon), description and labels are carried over');
  log(tr.findCard(B, 'Gather needs').dueComplete && !!tr.findItem(B, 'Check joints') && tr.findItem(B, 'Write report').state === 'incomplete', 'done cards are complete; deeper nodes are items');
  let calls = await syncNow();
  log(writes(calls).length === 0, 'syncing again without changes writes nothing (' + calls.length + ' reads)');

  // ---- changes made in Trello come here ----
  tr.findCard(B, 'Gather needs').name = 'Gather needs (final)';
  tr.findCard(B, 'Assembly').dueComplete = true;
  tr.findItem(B, 'Write report').name = 'Write the report';
  tr.findList(B, 'Release').name = 'Launch';
  const unnamed = tr.label(B, '', 'red'), team = tr.label(B, 'Team work', 'blue');
  const nc = tr.card(tr.findList(B, 'Design'), 'Review', { desc: 'Bring notes', due: '2026-07-01T22:00:00.000Z', idLabels: [unnamed.id, team.id] });
  tr.item(tr.checklist(nc), 'Book a room');
  tr.findCard(B, 'Define specifications').closed = true;
  const tp = tr.findCard(B, 'Test plan'); tp.idList = tr.findList(B, 'Prototype').id; tp.pos = 1;   // moved to the top of another list
  const lyt = tr.findCard(B, 'Layout and detail'); lyt.pos = 1;                                       // to the top of its list
  B.name = 'Product development';
  calls = await syncNow();
  await same('renamed, completed, added, archived and moved in Trello: the tree follows', 'Product development', B);
  const rv = await node('Review');
  log(rv && rv.note === 'Bring notes' && rv.due === localDay('2026-07-01T22:00:00.000Z') && JSON.stringify(rv.tags) === '["Team-work"]' && JSON.stringify(rv.children.map(c => c.text)) === '["Book a room"]',
    'a new card with its description, due date (as the local day), named labels and checklist comes here');
  log(!(await node('Define specifications')) && JSON.stringify(await order('Prototype')) === '["Test plan","Order components","Assembly"]' && JSON.stringify(await order('Design'))  === '["Layout and detail","Schema and architecture","Review"]',
    'an archived card is deleted here; moves and the order there are followed');
  log((await node('Layout and detail')).prio === 2, 'a priority (Trello has none) stays here');
  const back = writes(calls);
  log(back.length === 2 && back.every(x => /^PUT \/cards\/\w+\/checkItem\//.test(x)) && tr.findItem(B, 'Solder').state === 'complete' && tr.findItem(B, 'Check joints').state === 'complete',
    'the only writes back: a card completed there ticks what is under it here, and those ticks go there too (' + back.join(', ') + ')');
  // labels: a tag changed here keeps the card's unnamed labels
  await change((d, find) => { find('Review').tags = ['Team-work', 'urgent']; find('Requirements').note = 'kept here'; });
  calls = await syncNow();
  log(JSON.stringify(tr.labelNames(nc)) === '["Team work","urgent"]' && nc.idLabels.includes(unnamed.id) && writes(calls).filter(x => /labels/.test(x)).length === 1,
    'a new tag makes one label; the card keeps its unnamed (colour-only) label');
  calls = await syncNow();
  log(writes(calls).length === 0 && (await node('Requirements')).note === 'kept here', 'a note on a list stays here (a list has none there) and nothing goes back and forth');

  // ---- changes made here go there ----
  await change((d, find) => {
    const root = find('Product development');
    find('Write the report').done = true;
    find('Prototype').text = 'Prototype v2';
    find('Review').children.push({ id: 'new1', text: 'Print slides', done: false, collapsed: false, children: [] });
    root.children.push({ id: 'new2', text: 'Marketing', done: false, collapsed: false, children: [{ id: 'new3', text: 'Press kit', done: false, collapsed: false, due: '2026-08-10', tags: ['launch'], children: [{ id: 'new4', text: 'Photos', done: false, collapsed: false, children: [] }] }] });
    const lay = find('Layout and detail'); find('Design').children = find('Design').children.filter(k => k !== lay); find('Requirements').children.push(lay);   // a card to another list
    const sa = find('Schema and architecture'); find('Design').children = find('Design').children.filter(k => k !== sa); find('Review').children.push(sa);     // a card under a card
    const tv = find('Testing and validation'); root.children = root.children.filter(k => k !== tv); find('Launch').children.push(tv);                         // a list under a list
    const br = find('Book a room'); find('Review').children = find('Review').children.filter(k => k !== br); find('Requirements').children.push(br);         // an item out to a list
    find('Documentation').due = '2026-06-05';
    find('Delivery').children.push({ id: 'new5', text: 'Pack', done: false, collapsed: false, children: [] });
    find('Delivery').children.push({ id: 'new6', text: 'Ship', done: false, collapsed: false, children: [] });
    root.children.reverse();
  });
  calls = await syncNow();
  await same('done, renamed, added, moved, made deeper and reordered here: Trello follows', 'Product development', B);
  const layCard = tr.findCard(B, 'Layout and detail');
  log(layCard && layCard.idList === tr.findList(B, 'Requirements').id && calls.some(x => x === 'PUT /cards/' + layCard.id), 'a card moved to another list stays the same card');
  log(!!tr.findItem(B, 'Schema and architecture') && !!tr.findCard(B, 'Testing and validation') && !!tr.findItem(B, 'Execution and report') && tr.findItem(B, 'Write the report').state === 'complete' && !!tr.findCard(B, 'Book a room') &&
    [...tr.lists.values()].find(l => l.name === 'Testing and validation').closed, 'a node that changes kind is made again there (the old list is archived)');
  log(localDay(tr.findCard(B, 'Documentation').due) === '2026-06-05' && JSON.stringify(tr.labelNames(tr.findCard(B, 'Press kit'))) === '["launch"]', 'a due date and the label of a new card are sent');
  log(calls.filter(x => /^PUT \/lists\//.test(x)).length <= 6, 'reversing the lists moves as few as it can (' + calls.filter(x => /^PUT \/lists\//.test(x)).length + ' list writes)');
  calls = await syncNow();
  log(writes(calls).length === 0, 'and the next sync has nothing to do (' + writes(calls).join(', ') + ')');
  await change((d, find) => { const l = find('Launch'); l.children = l.children.filter(k => k.text !== 'Delivery'); const r = find('Product development'); r.children = r.children.filter(k => k.text !== 'Marketing'); });
  calls = await syncNow();
  log(tr.cards.get(dl.id).closed && [...tr.lists.values()].find(l => l.name === 'Marketing').closed && writes(calls).length === 2, 'a card and a list deleted here are archived there (' + writes(calls).join(', ') + ')');

  // ---- both sides at once ----
  tr.findItem(B, 'Print slides').state = 'complete';
  tr.card(tr.findList(B, 'Launch'), 'Added there');
  tr.findCard(B, 'Review').name = 'Review (there)';
  await change((d, find) => { find('Review').text = 'Review (here)'; find('Launch').children.push({ id: 'new7', text: 'Added here', done: false, collapsed: false, children: [] }); });
  await syncNow();
  await same('changes on both sides at once are merged (this app wins on the same card)', 'Product development', B);
  log((await node('Print slides')).done && !!(await node('Added there')) && !!(await node('Review (here)')), 'what changed only there is kept');

  // ---- a revoked token, a rate limit ----
  tr.token = 'ATTA' + 'ffff0000'.repeat(9);
  await syncNow();
  log(/Trello did not accept the token/.test(await page.textContent('#s-links')), 'a token Trello refuses is shown on the synced branch');
  await page.fill('#s-rtok', tr.token); await page.dispatchEvent('#s-rtok', 'change');
  tr.busy = 1; tr.card(tr.findList(B, 'Launch'), 'After the new token');
  await syncNow();
  log(!!(await node('After the new token')) && !/did not accept/.test(await page.textContent('#s-links')), 'with a new token it syncs again, waiting out a 429');

  // ---- import a board ----
  const H = tr.board('Home'), kl = tr.list(H, 'Kitchen'), paint = tr.card(kl, 'Paint');
  tr.item(tr.checklist(paint, 'First'), 'Buy paint'); const second = tr.checklist(paint, 'Second'); tr.item(second, 'Walls', true); tr.item(second, 'Ceiling');
  tr.card(kl, 'Lights', { dueComplete: true }); tr.list(H, 'Garden');
  const closedB = tr.board('Old'); closedB.closed = true;
  await page.click('#s-rimport'); await waitStatus(/^(Choose|No other|Could not)/);
  const opts = await page.$$eval('#s-rboard option', o => o.map(x => x.textContent));
  log(JSON.stringify(opts) === '["Home"]', 'the boards to import leave out the ones already synced and the closed ones (' + opts.join(', ') + ')');
  await page.click('#s-rdo'); await waitStatus(/^(Imported|Could not)/);
  log(/^Imported "Home": 7 items/.test(await status()), 'status: ' + await status());
  await same('the imported board becomes a new tree: lists, cards, and the items of all their checklists in order', 'Home', H);

  // ---- the board closed or deleted there ----
  H.closed = true;
  await syncNow();
  log(/stopped: the Trello board was closed/.test(await page.textContent('#s-links')) && !!(await node('Kitchen')), 'a board closed in Trello stops its sync and keeps the tree here');
  tr.boards.delete(B.id);
  await syncNow();
  log(/stopped: the Trello board was deleted/.test(await page.textContent('#s-links')), 'a deleted board too');

  // ---- forget ----
  await page.click('#s-rforget');
  log(/removed from this browser/.test(await status()) && (await page.inputValue('#s-rtok')) === '' && (await page.inputValue('#s-rkey')) === '', 'Forget removes the key and the token');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll Trello checks passed');
  process.exit(failed ? 1 : 0);
})();
