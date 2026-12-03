// Notion test, from a file:// page (Notion needs only the user's integration secret, no sign-in and no server).
// The Notion API is an in-memory fake (Playwright route) that keeps pages and blocks in order, like Notion does.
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
  const st = { blocks: new Map(), n: 1, calls: [], shared: new Set([HOME_ID]), rateLimit: 0, versions: new Set() };
  const id = () => { const h = (st.n++).toString(16).padStart(32, '0'); return h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5'); };
  st.blocks.set(HOME_ID, { id: HOME_ID, type: 'page', title: 'Projects', kids: [], in_trash: false });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Content-Type, Notion-Version',
    'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS', 'access-control-expose-headers': 'Retry-After' };
  const json = (route, o, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, contentType: 'application/json', body: JSON.stringify(o) });
  const err = (route, status, code, message) => json(route, { object: 'error', status, code, message }, status);
  const live = b => b && !b.in_trash;
  const add = (parent, body) => {
    const b = { id: id(), type: body.type, parent: parent.id, kids: [], in_trash: false, ...(body.type === 'to_do' ? { to_do: body.to_do } : {}) };
    st.blocks.set(b.id, b); return b;
  };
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
      const pg = add(par, { type: 'child_page' }); pg.title = body.properties.title.title[0].text.content; pg.icon = body.icon; par.kids.push(pg.id);
      return json(route, { object: 'page', id: pg.id, in_trash: false, url: 'https://www.notion.so/' + pg.id.replace(/-/g, '') });
    }
    if ((mm = p.match(/^\/v1\/pages\/([^/]+)$/))) {
      const pg = st.blocks.get(mm[1]); if (!pg || pg.type !== 'child_page') return err(route, 404, 'object_not_found', 'Could not find page');
      if (m === 'GET') return json(route, { object: 'page', id: pg.id, in_trash: pg.in_trash });
      if (m === 'PATCH') { if (pg.in_trash) return err(route, 400, 'validation_error', 'Can\'t edit page that is in trash.'); pg.title = body.properties.title.title[0].text.content; return json(route, { object: 'page', id: pg.id }); }
    }
    if ((mm = p.match(/^\/v1\/blocks\/([^/]+)\/children$/))) {
      const par = st.blocks.get(mm[1]); if (!live(par)) return err(route, 404, 'object_not_found', 'Could not find block');
      if (m === 'GET') {                                             // pages of 3, whatever page_size says, to exercise the cursor
        const all = par.kids.map(k => st.blocks.get(k)).filter(live), from = +(u.searchParams.get('start_cursor') || 0);
        const res = all.slice(from, from + 3);
        return json(route, { object: 'list', results: res.map(b => ({ object: 'block', id: b.id, type: b.type, has_children: b.kids.length > 0 })),
          has_more: from + 3 < all.length, next_cursor: from + 3 < all.length ? String(from + 3) : null });
      }
      if (m === 'PATCH') {
        if ('after' in body) return err(route, 400, 'validation_error', 'body.after is not supported in this version');
        if (body.children.length > 100) return err(route, 400, 'validation_error', 'body.children.length should be ≤ 100');
        if (par.type !== 'child_page' && par.type !== 'to_do') return err(route, 400, 'validation_error', 'Block does not support children');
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
      if (m === 'PATCH') { if (!body.to_do || b.type !== 'to_do') return err(route, 400, 'validation_error', 'wrong type'); b.to_do = body.to_do; return json(route, { object: 'block', id: b.id }); }
      if (m === 'DELETE') { b.in_trash = true; return json(route, { object: 'block', id: b.id, in_trash: true }); }
    }
    return err(route, 400, 'invalid_request_url', 'unsupported ' + m + ' ' + p);
  };
  // A page as Notion shows it: [text, checked, [children…]] for each live to-do; other blocks as their type
  st.view = pageId => {
    const v = bid => st.blocks.get(bid).kids.map(k => st.blocks.get(k)).filter(live)
      .map(b => b.type === 'to_do' ? [b.to_do.rich_text[0].text.content, b.to_do.checked, v(b.id)] : [b.type]);
    return v(pageId);
  };
  st.pages = () => st.blocks.get(HOME_ID).kids.map(k => st.blocks.get(k)).filter(live);
  st.find = (pageId, text) => { let r = null; (function w(bid) { for (const k of st.blocks.get(bid).kids) { const b = st.blocks.get(k); if (b.to_do && b.to_do.rich_text[0].text.content === text && live(b)) r = b; w(k); } })(pageId); return r; };
  return st;
}

(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 800 }, reducedMotion: 'reduce' });
  const nf = fakeNotion();
  await ctx.route('https://api.notion.com/**', nf.handler);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url); await settle(page);

  const status = () => page.textContent('#s-status');
  const waitStatus = re => page.waitForFunction(r => new RegExp(r).test(document.querySelector('#s-status').textContent), re.source, { timeout: 8000 });
  const sendN = async () => { const before = nf.calls.length; await page.click('#s-notion'); await waitStatus(/^(Sent|Could not|Notion|Paste)/); return nf.calls.slice(before); };
  const writes = calls => calls.filter(c => !/^GET /.test(c));
  const change = (fn, arg) => page.evaluate(`(() => { const arg = ${JSON.stringify(arg)}; const d = window.__trees.data, find = t => { let r = null; (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(d.trees.find(x => x.id === d.current).root); return r; }; (${fn})(d, find); window.__trees.render(); window.__trees.save(); })()`);
  // What the page should show for the current tree: the children of the root, as [text, done, children]
  const expected = () => page.evaluate(() => {
    const t = window.__trees.data.trees.find(x => x.id === window.__trees.data.current).root;
    const done = n => n.children.length ? n.children.every(done) : !!n.done;
    const v = n => [n.text, done(n), n.children.map(v)];
    return t.children.map(v);
  });
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('trees:send')).notion);
  const pageOf = async () => (await stored()).pages[await page.evaluate(() => window.__trees.data.trees.find(x => x.id === window.__trees.data.current).root.id)].id;
  const same = async (msg, pid) => { const want = JSON.stringify(await expected()), got = JSON.stringify(nf.view(pid || await pageOf())); log(want === got, msg + (want === got ? '' : '\n  want ' + want + '\n  got  ' + got)); };

  await page.click('#sendBtn');
  log(!(await page.isDisabled('#s-notion')), 'file:// page: Notion works without a served page');
  await sendN();
  log(/integration secret first/.test(await status()) && !nf.calls.length, 'without a secret nothing is sent');
  await page.fill('#s-ntok', 'hello'); await sendN();
  log(/starts with ntn_/.test(await status()) && !nf.calls.length, 'a secret of the wrong shape is refused');
  await page.fill('#s-ntok', TOKEN); await page.fill('#s-npage', 'https://example.com/nothing'); await sendN();
  log(/link of a Notion page/.test(await status()) && !nf.calls.length, 'a link that is not a Notion page is refused');

  // ---- not shared with the integration ----
  await page.fill('#s-npage', 'https://www.notion.so/Other-ffffffffffffffffffffffffffffffff'); await sendN();
  log(/cannot see that page.*Connections/.test(await status()), 'a page not shared with the integration: ' + await status());

  // ---- first send ----
  await page.fill('#s-npage', HOME_LINK);
  await change((d, find) => { const a = find('Assembly'); a.due = '2026-02-10'; a.start = '2026-02-01'; a.rep = 'w'; a.tags = ['lab']; a.items = [{ t: 'Screws', d: true }];
    a.children.push({ id: 'deep1', text: 'Solder', done: false, collapsed: false, children: [{ id: 'deep2', text: 'Check joints', done: false, collapsed: false, children: [] }] }); });
  let calls = await sendN();
  log(/^Sent to Notion: 17 tasks in the page "Process: product development"$/.test(await status()), 'status: ' + await status());
  log(nf.pages().length === 1 && nf.pages()[0].title === 'Process: product development' && nf.pages()[0].icon.emoji === '🌳', 'a page named after the branch, inside the chosen page');
  await same('the page has the whole branch as nested to-dos, in order, with done ticked');
  log([...nf.versions].join() === '2026-03-11', 'every call names the Notion API version (' + [...nf.versions].join() + ')');
  const pid = await pageOf();
  const asm = nf.find(pid, 'Assembly').to_do.rich_text;
  log(asm[2].type === 'mention' && asm[2].mention.date.start === '2026-02-01' && asm[2].mention.date.end === '2026-02-10' &&
    /every week · #lab/.test(asm[3].text.content) && asm[3].annotations.color === 'gray' && /☑ Screws/.test(asm[4].text.content),
    'dates become a Notion date, then repeat, tags and checklist in gray');
  log(/Record the results/.test(nf.find(pid, 'Execution and report').to_do.rich_text.map(r => r.text ? r.text.content : '').join('')), 'the note is shown under the task');
  log(writes(calls).length <= 10, 'one request per level of new blocks, not one per task (' + writes(calls).length + ' writes)');
  log(await page.evaluate(() => JSON.parse(localStorage.getItem('trees:send')).notion.token) === await page.evaluate(t => t, TOKEN), 'the secret is kept in this browser');

  // ---- again, unchanged ----
  calls = await sendN();
  log(writes(calls).length === 0 && /Sent to Notion/.test(await status()), 'sending again without changes writes nothing (' + calls.length + ' reads)');

  // ---- again, after changes ----
  await change((d, find) => {
    find('Design').text = 'Design and drawings';                                   // rename
    find('Test plan').done = true;                                                  // done
    find('Release').children.push({ id: 'n1', text: 'Announce', done: false, collapsed: false, children: [] });       // at the end
    find('Prototype').children.unshift({ id: 'n2', text: 'Sketch', done: false, collapsed: false, children: [] });    // at the start
    const req = find('Requirements'); req.children.splice(1, 1);                   // delete
    const sol = find('Assembly').children.pop(); find('Delivery').children.push(sol);   // move a branch elsewhere
    const r = d.trees.find(x => x.id === d.current).root; [r.children[3], r.children[4]] = [r.children[4], r.children[3]];   // swap two
  });
  calls = await sendN();
  await same('after renaming, completing, adding, deleting, moving and reordering, the page matches the tree');
  log(writes(calls).length <= 16, 'only what changed is written (' + writes(calls).join(', ') + ')');
  log(nf.pages().length === 1, 'still one page: it was updated, not copied');

  // ---- changes made in Notion ----
  nf.find(pid, 'Gather needs').in_trash = true;                                    // deleted in Notion
  const extra = { id: '99999999-0000-0000-0000-000000000001', type: 'paragraph', parent: pid, kids: [], in_trash: false };
  nf.blocks.set(extra.id, extra); nf.blocks.get(pid).kids.push(extra.id);           // a note written in Notion
  await sendN();
  const v = nf.view(pid);
  log(JSON.stringify(v.filter(x => x[0] !== 'paragraph')) === JSON.stringify(await expected()) && v.some(x => x[0] === 'paragraph'),
    'a to-do deleted in Notion is made again in its place; what the user wrote there is left alone');

  // ---- the page deleted in Notion ----
  nf.blocks.get(pid).in_trash = true;
  await sendN();
  const pid2 = await pageOf();
  log(pid2 !== pid && nf.pages().length === 1, 'a page moved to the trash in Notion is made again');
  await same('…with the whole branch', pid2);

  // ---- a branch, rate limits ----
  await page.keyboard.press('Escape');
  await page.evaluate(() => { const n = [...document.querySelectorAll('.node')].find(e => e.querySelector('.txt').textContent === 'Prototype'); const r = n.getBoundingClientRect(); return [r.x + r.width * 0.62, r.y + r.height * 0.4]; })
    .then(([x, y]) => page.mouse.click(x, y));
  await page.click('#sendBtn');
  log(/Prototype/.test(await page.textContent('#s-what')), 'with a node selected only its branch is sent');
  nf.rateLimit = 2;
  await sendN();
  log(nf.pages().length === 2 && nf.pages()[1].title === 'Prototype' && /Sent to Notion: 3 tasks/.test(await status()),
    'Notion asks to slow down twice: the app waits and goes on (' + await status() + ')');

  // ---- wrong secret, forget ----
  await page.fill('#s-ntok', 'ntn_' + 'x'.repeat(30)); await sendN();
  log(/did not accept the integration secret/.test(await status()), 'a secret Notion refuses is reported');
  await page.click('#s-nforget');
  const s = await stored();
  log(s.token === '' && s.page === '' && await page.inputValue('#s-ntok') === '' && Object.keys(s.pages).length === 2,
    'Forget removes the secret and the page link (the ids of what was sent stay, for next time)');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll Notion checks passed');
  process.exit(failed ? 1 : 0);
})();
