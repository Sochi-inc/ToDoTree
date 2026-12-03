// Notion two-way sync test, from a file:// page (Notion needs only the user's integration secret, no sign-in and no
// server). The Notion API is an in-memory fake (Playwright route) that keeps pages and blocks in order, like Notion.
const { launch, settle } = require('./browser');
const nodePath = require('path');
const url = require('url').pathToFileURL(nodePath.resolve(__dirname, '..', 'index.html')).href;
const TOKEN = 'ntn_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6';
const HOME = '0123456789abcdef0123456789abcdef', HOME_ID = '01234567-89ab-cdef-0123-456789abcdef';
const HOME_LINK = 'https://www.notion.so/team/Projects-' + HOME + '?pvs=4';

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

// ---- tiny in-memory Notion -------------------------------------------------------------------------------------
function fakeNotion() {
  const st = { blocks: new Map(), n: 1, calls: [], shared: new Set([HOME_ID]), rateLimit: 0, versions: new Set(), age: 0 };
  const id = () => { const h = (st.n++).toString(16).padStart(32, '0'); return h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5'); };
  st.blocks.set(HOME_ID, { id: HOME_ID, type: 'child_page', title: 'Projects', kids: [], in_trash: false, edited: 0 });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Content-Type, Notion-Version',
    'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS', 'access-control-expose-headers': 'Retry-After' };
  const json = (route, o, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, contentType: 'application/json', body: JSON.stringify(o) });
  const err = (route, status, code, message) => json(route, { object: 'error', status, code, message }, status);
  const live = b => b && !b.in_trash;
  // what changes inside a page moves its last_edited_time (st.age: how many minutes ago, to test the reuse of the base)
  const pageOf = b => { while (b && b.type !== 'child_page') b = st.blocks.get(b.parent); return b; };
  st.edited = b => { const pg = pageOf(b); if (pg) pg.edited = Date.now() - st.age * 60000; };
  const plain = rt => rt.map(r => ({ ...r, plain_text: r.text ? r.text.content : r.mention ? (r.mention.date.start + (r.mention.date.end ? ' → ' + r.mention.date.end : '')) : '' }));
  const add = (parent, body) => {
    const b = { id: id(), type: body.type, parent: parent.id, kids: [], in_trash: false, ...(body.type === 'to_do' ? { to_do: body.to_do } : {}) };
    st.blocks.set(b.id, b); st.edited(b); return b;
  };
  const view = b => ({ object: 'block', id: b.id, type: b.type, has_children: b.kids.some(k => live(st.blocks.get(k))), in_trash: false,
    ...(b.type === 'to_do' ? { to_do: { ...b.to_do, rich_text: plain(b.to_do.rich_text) } } : {}) });
  st.handler = async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const h = req.headers();
    if (h['authorization'] !== 'Bearer ' + TOKEN) return err(route, 401, 'unauthorized', 'API token is invalid.');
    st.versions.add(h['notion-version']);
    if (st.rateLimit > 0) { st.rateLimit--; return json(route, { object: 'error', status: 429, code: 'rate_limited' }, 429, { 'Retry-After': '0' }); }
    st.calls.push(m + ' ' + p.replace(/[0-9a-f-]{36}/g, ':id'));
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    let mm;
    if (m === 'POST' && p === '/v1/pages') {
      const par = st.blocks.get(body.parent.page_id);
      if (!live(par) || !st.shared.has(par.id)) return err(route, 404, 'object_not_found', 'Could not find page with ID: ' + body.parent.page_id + '. Make sure the relevant pages and databases are shared with your integration.');
      const pg = add(par, { type: 'child_page' }); pg.title = body.properties.title.title[0].text.content; pg.icon = body.icon; par.kids.push(pg.id); st.shared.add(pg.id); st.edited(pg);
      return json(route, { object: 'page', id: pg.id, in_trash: false });
    }
    if ((mm = p.match(/^\/v1\/pages\/([^/]+)$/))) {
      const pg = st.blocks.get(mm[1]); if (!pg || pg.type !== 'child_page' || !st.shared.has(pg.id)) return err(route, 404, 'object_not_found', 'Could not find page');
      if (m === 'GET') return json(route, { object: 'page', id: pg.id, in_trash: pg.in_trash, last_edited_time: new Date(Math.floor(pg.edited / 60000) * 60000).toISOString(),
        properties: { title: { id: 'title', type: 'title', title: [{ type: 'text', text: { content: pg.title }, plain_text: pg.title }] } } });
      if (m === 'PATCH') { if (pg.in_trash) return err(route, 400, 'validation_error', 'Can\'t edit page that is in trash.'); pg.title = body.properties.title.title[0].text.content; st.edited(pg); return json(route, { object: 'page', id: pg.id }); }
    }
    if ((mm = p.match(/^\/v1\/blocks\/([^/]+)\/children$/))) {
      const par = st.blocks.get(mm[1]); if (!live(par)) return err(route, 404, 'object_not_found', 'Could not find block');
      if (m === 'GET') {                                             // pages of 3, whatever page_size says, to exercise the cursor
        const all = par.kids.map(k => st.blocks.get(k)).filter(live), from = +(u.searchParams.get('start_cursor') || 0);
        return json(route, { object: 'list', results: all.slice(from, from + 3).map(view), has_more: from + 3 < all.length, next_cursor: from + 3 < all.length ? String(from + 3) : null });
      }
      if (m === 'PATCH') {
        if ('after' in body) return err(route, 400, 'validation_error', 'body.after is not supported in this version');
        if (body.children.length > 100) return err(route, 400, 'validation_error', 'body.children.length should be ≤ 100');
        const made = body.children.map(c => add(par, c)), pos = body.position || { type: 'end' };
        let at = par.kids.length;
        if (pos.type === 'start') at = 0;
        else if (pos.type === 'after_block') { at = par.kids.indexOf(pos.after_block.id) + 1; if (!at) return err(route, 400, 'validation_error', 'after_block is not a child'); }
        par.kids.splice(at, 0, ...made.map(b => b.id));
        return json(route, { object: 'list', results: made.map(b => ({ object: 'block', id: b.id, type: b.type })), has_more: false, next_cursor: null });
      }
    }
    if ((mm = p.match(/^\/v1\/blocks\/([^/]+)$/))) {
      const b = st.blocks.get(mm[1]); if (!b) return err(route, 404, 'object_not_found', 'Could not find block');
      if (b.in_trash) return err(route, 400, 'validation_error', 'Can\'t edit block that is archived. You must unarchive the block before editing.');
      if (m === 'PATCH') { if (!body.to_do || b.type !== 'to_do') return err(route, 400, 'validation_error', 'wrong type'); b.to_do = body.to_do; st.edited(b); return json(route, { object: 'block', id: b.id }); }
      if (m === 'DELETE') { b.in_trash = true; st.edited(b); return json(route, { object: 'block', id: b.id, in_trash: true }); }
    }
    return err(route, 400, 'invalid_request_url', 'unsupported ' + m + ' ' + p);
  };
  const text = b => b.to_do.rich_text.filter(r => r.type !== 'mention' && !(r.annotations && r.annotations.color === 'gray')).map(r => r.text.content).join('').trim();
  // A page as Notion shows it: [text, checked (leaves only), [children…]] for each live to-do
  st.view = pageId => {
    const v = bid => st.blocks.get(bid).kids.map(k => st.blocks.get(k)).filter(b => live(b) && b.type === 'to_do')
      .map(b => { const k = v(b.id); return [text(b), k.length ? null : b.to_do.checked, k]; });
    return v(pageId);
  };
  st.pages = () => st.blocks.get(HOME_ID).kids.map(k => st.blocks.get(k)).filter(live);
  st.find = (pageId, t) => { let r = null; (function w(bid) { for (const k of st.blocks.get(bid).kids) { const b = st.blocks.get(k); if (live(b) && b.to_do && text(b) === t) r = b; w(k); } })(pageId); return r; };
  // what a user does in Notion
  st.todo = (parentId, t, at, extra = {}) => {
    const par = st.blocks.get(parentId), b = add(par, { type: 'to_do', to_do: { rich_text: [{ type: 'text', text: { content: t } }, ...(extra.rt || [])], checked: !!extra.checked } });
    par.kids.splice(at == null ? par.kids.length : at, 0, b.id); return b;
  };
  st.set = (b, fn) => { fn(b); st.edited(b); };
  st.trash = b => { b.in_trash = true; st.edited(b); };
  st.move = (b, parentId, at) => { const old = st.blocks.get(b.parent); old.kids.splice(old.kids.indexOf(b.id), 1); const par = st.blocks.get(parentId); par.kids.splice(at == null ? par.kids.length : at, 0, b.id); b.parent = parentId; st.edited(b); };
  st.rename = (b, t) => st.set(b, x => { x.to_do.rich_text[0] = { type: 'text', text: { content: t } }; });
  return st;
}

(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
  const nf = fakeNotion();
  await ctx.route('https://api.notion.com/**', nf.handler);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url); await settle(page);

  const status = () => page.textContent('#s-status');
  const waitStatus = re => page.waitForFunction(r => new RegExp(r).test(document.querySelector('#s-status').textContent), re.source, { timeout: 8000 });
  const writes = calls => calls.filter(c => !/^GET /.test(c));
  const syncNow = async () => { const c = nf.calls.length; await page.evaluate(() => window.__trees.sync()); return nf.calls.slice(c); };
  const cfg = () => page.evaluate(() => JSON.parse(localStorage.getItem('trees:sync') || '{}'));
  const change = (fn, arg) => page.evaluate(`(() => { const arg = ${JSON.stringify(arg)}; const d = window.__trees.data, find = t => { let r = null; for (const tr of d.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r; }; (${fn})(d, find); window.__trees.render(); window.__trees.save(); })()`);
  const local = rootText => page.evaluate(t => {
    let root = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t && !root) root = n; n.children.forEach(w); })(tr.root);
    const v = n => [n.text, n.children.length ? null : !!n.done, n.children.map(v)];
    return root ? root.children.map(v) : null;
  }, rootText);
  const same = async (msg, rootText, pid) => { const a = JSON.stringify(await local(rootText)), b = JSON.stringify(nf.view(pid)); log(a === b, msg + (a === b ? '' : '\n  here  ' + a + '\n  there ' + b)); };
  const node = t => page.evaluate(t => { let r = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r && JSON.parse(JSON.stringify(r)); }, t);

  await page.click('#sendBtn');
  log(!(await page.isDisabled('#s-notion')), 'file:// page: Notion works without a served page');
  await page.click('#s-notion');
  log(/integration secret first/.test(await status()) && !nf.calls.length, 'without a secret nothing is sent');
  await page.fill('#s-ntok', 'hello'); await page.click('#s-notion');
  log(/starts with ntn_/.test(await status()) && !nf.calls.length, 'a secret of the wrong shape is refused');
  await page.fill('#s-ntok', TOKEN); await page.fill('#s-npage', 'https://example.com/nothing'); await page.click('#s-notion');
  log(/link of a Notion page/.test(await status()) && !nf.calls.length, 'a link that is not a Notion page is refused');
  await page.fill('#s-npage', 'https://www.notion.so/Other-ffffffffffffffffffffffffffffffff'); await page.click('#s-notion'); await waitStatus(/^Could not/);
  log(/cannot see that page.*Connections/.test(await status()), 'a page not shared with the integration: ' + await status());

  // ---- sync the sample tree ----
  await page.fill('#s-npage', HOME_LINK);
  await change((d, find) => { const a = find('Assembly'); a.due = '2026-02-10'; a.start = '2026-02-01'; a.rep = 'w'; a.tags = ['lab']; a.prio = 2; a.note = 'Use the clean room'; a.items = [{ t: 'Screws', d: true }]; });
  await page.click('#s-notion'); await waitStatus(/^(Synced|Could not)/);
  log(/^Synced with Notion/.test(await status()), 'status: ' + await status());
  const pg = nf.pages()[0], pid = pg.id;
  log(nf.pages().length === 1 && pg.title === 'Process: product development' && pg.icon.emoji === '🌳', 'a page named after the branch, inside the page of the link');
  await same('the page has the whole branch as nested to-dos, in order, with done ticked', 'Process: product development', pid);
  log([...nf.versions].join() === '2026-03-11', 'every call names the Notion API version');
  const asm = nf.find(pid, 'Assembly').to_do.rich_text;
  log(asm[2].type === 'mention' && asm[2].mention.date.start === '2026-02-01' && asm[2].mention.date.end === '2026-02-10' &&
    /every week · Medium priority · #lab/.test(asm[3].text.content) && asm[3].annotations.color === 'gray' && /Use the clean room\n☑ Screws/.test(asm[4].text.content),
    'dates become a Notion date, then repeat, priority and tags, note and checklist in gray');

  let calls = await syncNow();
  log(writes(calls).length === 0, 'syncing again without changes writes nothing');
  log((await node('Assembly')).note === 'Use the clean room' && (await node('Assembly')).rep === 'w' && (await node('Assembly')).prio === 2, 'what was written is read back the same (the checklist stays out of the note)');

  // ---- changes made in Notion come here ----
  nf.set(nf.find(pid, 'Test plan'), b => { b.to_do.checked = true; });
  nf.rename(nf.find(pid, 'Design'), 'Design and drawings');
  nf.todo(nf.find(pid, 'Prototype').id, 'Buy solder', 0, { rt: [{ type: 'text', text: { content: ' · High priority · #shop' }, annotations: { color: 'gray' } }] });
  const retro = nf.todo(pid, 'Retrospective', null, { rt: [{ type: 'text', text: { content: ' ' } }, { type: 'mention', mention: { type: 'date', date: { start: '2026-04-01' } } }] });
  nf.todo(retro.id, 'Notes for next time');
  nf.trash(nf.find(pid, 'Gather needs'));
  nf.move(nf.find(pid, 'Documentation'), nf.find(pid, 'Testing and validation').id);
  const top = nf.blocks.get(pid).kids; const rel = nf.find(pid, 'Release').id; top.splice(top.indexOf(rel), 1); top.splice(1, 0, rel);
  nf.set(nf.find(pid, 'Assembly'), b => { b.to_do.rich_text[4] = { type: 'text', text: { content: '\nUse the clean room, gloves on\n☑ Screws' }, annotations: { color: 'gray' } }; });
  nf.set(pg, b => { b.title = 'Product development'; });
  nf.todo(pid, 'just a heading?', null); nf.trash(nf.find(pid, 'just a heading?'));
  const para = nf.todo(pid, 'x'); para.type = 'paragraph';                                      // a block the user wrote
  calls = await syncNow();
  await same('completed, renamed, added, deleted, moved and reordered in Notion: the tree follows', 'Product development', pid);
  log((await node('Buy solder')).prio === 3 && (await node('Buy solder')).tags.join() === 'shop' && (await node('Retrospective')).due === '2026-04-01' &&
    (await node('Assembly')).note === 'Use the clean room, gloves on', 'dates, priority, tags and notes come back');
  log(writes(calls).length === 0, 'taking the changes writes nothing back (' + writes(calls).join(', ') + ')');

  // ---- changes made here go there ----
  await change((d, find) => {
    find('Layout and detail').done = true;
    find('Assembly').text = 'Assembly and wiring';
    find('Release').children.unshift({ id: 'new1', text: 'Press kit', done: false, collapsed: false, children: [], prio: 2 });
    find('Requirements').children.push({ id: 'new2', text: 'Review with the client', done: false, collapsed: false, children: [{ id: 'new3', text: 'Book a room', done: false, collapsed: false, children: [] }] });
    const tv = find('Testing and validation'); tv.children = tv.children.filter(k => k.text !== 'Execution and report');
    const pr = find('Prototype'); const bs = pr.children.find(k => k.text === 'Buy solder'); pr.children = pr.children.filter(k => k !== bs); find('Design and drawings').children.push(bs);
    find('Product development').children.reverse();
  });
  calls = await syncNow();
  await same('done, renamed, added, deleted, moved and reordered here: Notion follows', 'Product development', pid);
  log(nf.blocks.get(pid).kids.some(k => nf.blocks.get(k).type === 'paragraph' && !nf.blocks.get(k).in_trash), 'what the user wrote in Notion is left alone');

  // ---- both sides at once ----
  nf.set(nf.find(pid, 'Book a room'), b => { b.to_do.checked = true; });
  nf.todo(pid, 'Added there');
  nf.rename(nf.find(pid, 'Press kit'), 'Press kit (there)');
  await change((d, find) => { find('Press kit').text = 'Press kit (here)'; find('Release').children.push({ id: 'new4', text: 'Added here', done: false, collapsed: false, children: [] }); });
  await syncNow();
  await same('changes on both sides at once are merged (this app wins on the same task)', 'Product development', pid);
  log((await node('Book a room')).done === true && !!(await node('Added there')) && !!(await node('Press kit (here)')), 'what changed only there is kept');

  // ---- an unchanged page is not read again ----
  // (Notion counts minutes: here the page was last edited 10 minutes ago; after its own writes the app reads it once more)
  nf.age = 10; await change((d, find) => { find('Added here').text = 'Added here!'; }); await syncNow(); await syncNow();
  calls = await syncNow();
  log(calls.length === 1 && /^GET \/v1\/pages/.test(calls[0]), 'a page that did not change since the last sync costs one request (' + calls.join(', ') + ')');
  nf.age = 0;
  nf.rename(nf.find(pid, 'Added there'), 'Added there!');
  await syncNow();
  log(!!(await node('Added there!')), '…and it is read again as soon as it changes');

  // ---- import a page ----
  const other = nf.blocks.get(HOME_ID);
  const H = { id: 'aaaaaaaa-0000-0000-0000-000000000001', type: 'child_page', title: 'Home', kids: [], in_trash: false, parent: HOME_ID, edited: Date.now() };
  nf.blocks.set(H.id, H); other.kids.push(H.id); nf.shared.add(H.id);
  const k1 = nf.todo(H.id, 'Kitchen'); nf.todo(k1.id, 'Paint the walls'); nf.todo(k1.id, 'New lamp', null, { checked: true }); nf.todo(H.id, 'Garden');
  await page.fill('#s-npage', 'https://www.notion.so/Home-' + H.id.replace(/-/g, ''));
  await page.click('#s-nimport'); await waitStatus(/^(Imported|Could not)/);
  log(/^Imported "Home": 4 to-dos/.test(await status()), 'status: ' + await status());
  await same('the imported page becomes a new tree with the same to-dos', 'Home', H.id);
  await change((d, find) => { find('Garden').text = 'Garden and terrace'; }); nf.todo(H.id, 'Garage');
  await syncNow();
  await same('and from then on it syncs both ways', 'Home', H.id);

  // ---- rate limits, the page in the trash, a refused secret, forget ----
  nf.rateLimit = 2; nf.todo(H.id, 'Shed');
  await syncNow();
  log(!!(await node('Shed')), 'Notion asks to slow down twice: the app waits and goes on');
  nf.trash(H); H.in_trash = true;
  await syncNow();
  log(/stopped: the Notion page was moved to the trash/.test(await page.textContent('#s-links')) && !!(await node('Garden and terrace')), 'a page in the trash stops its sync and keeps the tree here');
  await page.fill('#s-ntok', 'ntn_' + 'x'.repeat(30)); await page.dispatchEvent('#s-ntok', 'change');
  await page.click('#s-syncnow'); await waitStatus(/^(Could not|Everything)/);
  log(/did not accept the integration secret/.test(await status()), 'a secret Notion refuses is reported');
  await page.click('#s-nforget');
  log(!(await cfg()).svc.notion && await page.inputValue('#s-ntok') === '', 'Forget removes the secret and the page link');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll Notion checks passed');
  process.exit(failed ? 1 : 0);
})();
