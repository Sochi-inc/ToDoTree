// Asana two-way sync test. The Asana API (workspaces, projects, tasks and nested subtasks, tags, a "Priority" field)
// is an in-memory fake (Playwright routes); the page is opened from file://, as Asana answers any origin.
const { launch } = require('./browser');
const nodePath = require('path');
const FILE = 'file://' + nodePath.resolve(__dirname, '..', 'index.html');
const TOKEN = 'fake-asana-token-used-only-by-this-test';

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

// ---- tiny in-memory Asana ----
function fakeAsana() {
  const st = { ws: [], teams: new Map(), projects: new Map(), tasks: new Map(), tags: new Map(), n: 1000, calls: [], busy: 0, token: TOKEN };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Content-Type', 'access-control-allow-methods': 'POST, GET, PUT, DELETE, OPTIONS', 'access-control-expose-headers': 'Retry-After' };
  const gid = () => String(st.n++);
  const json = (route, o, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, contentType: 'application/json', body: JSON.stringify(o) });
  const err = (route, status, message) => json(route, { errors: [{ message }] }, status);
  st.workspace = (name, org = false) => { const w = { gid: gid(), name, is_organization: org }; st.ws.push(w); if (org) st.teams.set(w.gid, [{ gid: gid(), name: 'Team' }]); return w; };
  st.project = (w, name) => { const p = { gid: gid(), name, archived: false, workspace: w.gid, fields: [], tasks: [] }; st.projects.set(p.gid, p); return p; };
  st.task = (name, extra = {}) => { const t = { gid: gid(), name, completed: false, due_on: null, notes: '', tags: [], parent: null, subtasks: [], custom: {}, ...extra }; st.tasks.set(t.gid, t); return t; };
  st.add = (p, name, extra) => { const t = st.task(name, extra); p.tasks.push(t.gid); return t; };
  st.sub = (parent, name, extra) => { const t = st.task(name, { ...extra, parent: parent.gid }); parent.subtasks.push(t.gid); return t; };
  st.tag = (w, name) => { const t = { gid: gid(), name, workspace: w.gid }; st.tags.set(t.gid, t); return t; };
  st.priority = p => {                                           // a "Priority" drop-down on the project
    const f = { gid: gid(), name: 'Priority', resource_subtype: 'enum', enum_options: ['High', 'Medium', 'Low', 'Someday'].map(name => ({ gid: gid(), name, enabled: true })) };
    p.fields.push(f); return f;
  };
  const inProject = t => [...st.projects.values()].filter(p => p.tasks.includes(t.gid));
  const out = t => ({ gid: t.gid, name: t.name, completed: t.completed, due_on: t.due_on, notes: t.notes, num_subtasks: t.subtasks.length,
    tags: t.tags.map(g => ({ gid: g, name: st.tags.get(g).name })),
    custom_fields: inProject(t).flatMap(p => p.fields).map(f => ({ gid: f.gid, enum_value: t.custom[f.gid] ? { gid: t.custom[f.gid] } : null })) });
  const page = (route, url, all) => {                            // pages of 3, to follow next_page.offset
    const from = +(url.searchParams.get('offset') || 0), size = Math.min(3, +(url.searchParams.get('limit') || 100));
    return json(route, { data: all.slice(from, from + size), next_page: from + size < all.length ? { offset: String(from + size) } : null });
  };
  const insert = (list, g, b) => {                               // insert_after / insert_before in a list of gids
    if (b.insert_after && b.insert_before) throw new Error('only one of insert_before and insert_after');
    const i = list.indexOf(g); if (i >= 0) list.splice(i, 1);
    const a = b.insert_after || b.insert_before;
    if (!a) { list.push(g); return; }
    const k = list.indexOf(a); if (k < 0) throw new Error('insert_' + (b.insert_after ? 'after' : 'before') + ' is not there');
    list.splice(b.insert_after ? k + 1 : k, 0, g);
  };
  const setFields = (t, d) => {
    for (const k of Object.keys(d)) if (!['name', 'completed', 'due_on', 'notes', 'custom_fields', 'projects', 'tags', 'workspace'].includes(k)) throw new Error('unknown field ' + k);
    if ('due_on' in d && d.due_on !== null && !/^\d{4}-\d{2}-\d{2}$/.test(d.due_on)) throw new Error('due_on: invalid date');
    for (const k of ['name', 'completed', 'due_on', 'notes']) if (k in d) t[k] = d[k];
    if (d.custom_fields) for (const [f, v] of Object.entries(d.custom_fields)) {
      if (!inProject(t).some(p => p.fields.some(x => x.gid === f))) throw new Error('custom field ' + f + ' is not on a project of this task');
      if (v) t.custom[f] = v; else delete t.custom[f];
    }
  };
  st.handler = async route => {
    const req = route.request(), url = new URL(req.url()), m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (req.headers()['authorization'] !== 'Bearer ' + st.token) return err(route, 401, 'Not Authorized');
    if (st.busy > 0) { st.busy--; return json(route, { errors: [{ message: 'Too many requests' }] }, 429, { 'retry-after': '1' }); }
    const p = url.pathname.replace(/^\/api\/1\.0/, '');
    st.calls.push(m + ' ' + p);
    let d = {};
    if (m === 'POST' || m === 'PUT') { if (!/json/.test(req.headers()['content-type'] || '')) return err(route, 400, 'expected JSON'); d = JSON.parse(req.postData() || '{}').data || {}; }
    let mm;
    try {
      if (p === '/workspaces') return page(route, url, st.ws.map(w => ({ gid: w.gid, name: w.name, is_organization: w.is_organization })));
      if (p === '/users/me/teams') return page(route, url, st.teams.get(url.searchParams.get('workspace')) || []);
      if (p === '/projects' && m === 'GET') return page(route, url, [...st.projects.values()].filter(x => x.workspace === url.searchParams.get('workspace') && !x.archived).map(x => ({ gid: x.gid, name: x.name })));
      if (p === '/projects' && m === 'POST') {
        const w = st.ws.find(x => x.gid === d.workspace); if (!w) return err(route, 400, 'workspace: Missing input');
        if (w.is_organization && !d.team) return err(route, 400, 'team: Missing input');
        return json(route, { data: { gid: st.project(w, d.name).gid } }, 201);
      }
      if ((mm = p.match(/^\/projects\/(\d+)(\/tasks)?$/))) {
        const pr = st.projects.get(mm[1]); if (!pr) return err(route, 404, 'project: Unknown object');
        if (mm[2]) return page(route, url, pr.tasks.map(g => out(st.tasks.get(g))));
        if (m === 'PUT') pr.name = d.name;
        return json(route, { data: { gid: pr.gid, name: pr.name, archived: pr.archived, workspace: { gid: pr.workspace }, custom_field_settings: pr.fields.map(f => ({ custom_field: f })) } });
      }
      if ((mm = p.match(/^\/workspaces\/(\d+)\/tags$/))) {
        if (m === 'POST') return json(route, { data: (({ gid, name }) => ({ gid, name }))(st.tag({ gid: mm[1] }, d.name)) }, 201);
        return page(route, url, [...st.tags.values()].filter(t => t.workspace === mm[1]).map(t => ({ gid: t.gid, name: t.name })));
      }
      if (p === '/tasks' && m === 'POST') {
        const pr = st.projects.get((d.projects || [])[0]); if (!pr) return err(route, 400, 'projects: Missing input');
        const t = st.task(d.name); pr.tasks.push(t.gid); t.tags = d.tags || [];
        const { projects, tags, ...rest } = d; setFields(t, rest);
        return json(route, { data: out(t) }, 201);
      }
      if ((mm = p.match(/^\/tasks\/(\d+)(?:\/(\w+))?$/))) {
        const t = st.tasks.get(mm[1]); if (!t) return err(route, 404, 'task: Unknown object');
        const op = mm[2];
        if (!op) {
          if (m === 'DELETE') {
            (function del(x) { x.subtasks.forEach(g => del(st.tasks.get(g))); st.tasks.delete(x.gid); })(t);
            for (const pr of st.projects.values()) pr.tasks = pr.tasks.filter(g => st.tasks.has(g));
            if (t.parent && st.tasks.get(t.parent)) st.tasks.get(t.parent).subtasks = st.tasks.get(t.parent).subtasks.filter(g => g !== t.gid);
            return json(route, { data: {} });
          }
          if (m === 'PUT') setFields(t, d);
          return json(route, { data: out(t) });
        }
        if (op === 'subtasks') {
          if (m === 'GET') return page(route, url, t.subtasks.map(g => out(st.tasks.get(g))));
          const s = st.sub(t, d.name); s.tags = d.tags || []; const { tags, ...rest } = d; setFields(s, rest); return json(route, { data: out(s) }, 201);
        }
        if (op === 'addProject') { const pr = st.projects.get(d.project); if (!pr) return err(route, 404, 'project: Unknown object'); insert(pr.tasks, t.gid, d); return json(route, { data: {} }); }
        if (op === 'removeProject') { const pr = st.projects.get(d.project); pr.tasks = pr.tasks.filter(g => g !== t.gid); return json(route, { data: {} }); }
        if (op === 'setParent') {
          if (!('parent' in d)) throw new Error('parent: Missing input');
          if (t.parent) { const old = st.tasks.get(t.parent); if (old) old.subtasks = old.subtasks.filter(g => g !== t.gid); }
          t.parent = d.parent || null;
          if (d.parent) { const np = st.tasks.get(d.parent); if (!np) return err(route, 404, 'parent: Unknown object'); insert(np.subtasks, t.gid, d); }
          else if (d.insert_after || d.insert_before) throw new Error('insert_* without a parent');
          return json(route, { data: out(t) });
        }
        if (op === 'addTag') { if (!st.tags.has(d.tag)) return err(route, 404, 'tag: Unknown object'); if (!t.tags.includes(d.tag)) t.tags.push(d.tag); return json(route, { data: {} }); }
        if (op === 'removeTag') { t.tags = t.tags.filter(g => g !== d.tag); return json(route, { data: {} }); }
      }
    } catch (e) { return err(route, 400, e.message); }
    return err(route, 400, 'unsupported ' + m + ' ' + p);
  };
  // A project as Asana shows it: "task [subtask [sub-subtask]]", in order
  const fmt = g => { const t = st.tasks.get(g); return t.name + (t.subtasks.length ? ' [' + t.subtasks.map(fmt).join(', ') + ']' : ''); };
  st.view = pr => pr.tasks.filter(g => !st.tasks.get(g).parent).map(fmt);
  st.find = name => [...st.tasks.values()].find(t => t.name === name);
  st.tagNames = t => t.tags.map(g => st.tags.get(g).name).sort();
  return st;
}

(async () => {
  const browser = await launch();
  const as = fakeAsana();
  const W = as.workspace('Acme', true), W2 = as.workspace('Personal');
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
  await ctx.route('https://app.asana.com/**', as.handler);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(FILE); await page.waitForTimeout(400);

  const status = () => page.textContent('#s-status');
  const waitStatus = re => page.waitForFunction(r => new RegExp(r).test(document.querySelector('#s-status').textContent), re.source, { timeout: 10000 });
  const writes = c => c.filter(x => !/^GET /.test(x));
  const syncNow = async () => { const c = as.calls.length; await page.evaluate(() => window.__trees.sync()); return as.calls.slice(c); };
  const change = fn => page.evaluate(`(() => { const d = window.__trees.data, find = t => { let r = null; for (const tr of d.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r; }; (${fn})(d, find); window.__trees.render(); window.__trees.save(); })()`);
  const expected = rootText => page.evaluate(t => {
    let root = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t && !root) root = n; n.children.forEach(w); })(tr.root);
    const fmt = n => n.text + (n.children.length ? ' [' + n.children.map(fmt).join(', ') + ']' : '');
    return root.children.map(fmt);
  }, rootText);
  const leaves = rootText => page.evaluate(t => {
    let root = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t && !root) root = n; n.children.forEach(w); })(tr.root);
    const out = {}; (function w(n) { if (!n.children.length) out[n.text] = !!n.done; n.children.forEach(w); })(root); return out;
  }, rootText);
  const same = async (msg, rootText, pr) => {
    const a = JSON.stringify(await expected(rootText)), v = JSON.stringify(as.view(pr));
    const bad = Object.entries(await leaves(rootText)).filter(([t, d]) => { const x = as.find(t); return !x || x.completed !== d; });
    log(a === v && !bad.length, msg + (a === v ? '' : '\n  here  ' + a + '\n  there ' + v) + (bad.length ? ' (done differs: ' + bad.map(x => x[0]).join(', ') + ')' : ''));
  };
  const node = t => page.evaluate(t => { let r = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r && JSON.parse(JSON.stringify(r)); }, t);

  // ---- link the sample tree (deeper than two levels) ----
  await page.click('#sendBtn');
  await page.click('#s-sauto');                                  // syncs only when the test asks
  await page.click('#s-alink');
  log(/Paste your Asana personal access token first/.test(await status()) && !as.calls.length, 'no sync without a token');
  await change((d, find) => {
    find('Assembly').children.push({ id: 'deep1', text: 'Solder', done: false, collapsed: false, children: [{ id: 'deep2', text: 'Check joints', done: false, collapsed: false, children: [] }] });
    Object.assign(find('Delivery'), { due: '2026-06-01', tags: ['launch', 'Q3'], note: 'Ship it', rep: 'w' });
    Object.assign(find('Release'), { prio: 3 });
  });
  await page.fill('#s-atok', TOKEN);
  await page.click('#s-alink'); await waitStatus(/^(Synced|Could not|Asana|Paste)/);
  log(/^Synced with Asana: the project "Process: product development"/.test(await status()), 'status: ' + await status());
  const P = [...as.projects.values()].find(x => x.name === 'Process: product development');
  log(!!P && P.workspace === W.gid, 'an Asana project named after the branch, in the first workspace and its team');
  await same('its children are tasks, everything under them subtasks to any depth, in order and with done ones completed', 'Process: product development', P);
  const dl = as.find('Delivery');
  log(dl.due_on === '2026-06-01' && dl.notes === 'Ship it' && JSON.stringify(as.tagNames(dl)) === '["Q3","launch"]', 'due date, note and tags are carried over');
  let calls = await syncNow();
  log(writes(calls).length === 0, 'syncing again without changes writes nothing (' + calls.length + ' reads)');
  log((await node('Release')).prio === 3 && (await node('Delivery')).rep === 'w', 'priority (no Priority field yet) and repeat stay here');

  // ---- changes made in Asana come here ----
  const pf = as.priority(P), [hi, med, low, someday] = pf.enum_options.map(o => o.gid);
  as.find('Requirements').name = 'Requirements (final)';
  as.find('Prototype').completed = true;
  as.sub(as.find('Release'), 'Press release', { due_on: '2026-07-01', notes: 'Draft first' });
  const doc = as.find('Documentation'); as.tasks.delete(doc.gid); as.find('Release').subtasks = as.find('Release').subtasks.filter(g => g !== doc.gid);
  const des = as.find('Design'); P.tasks = P.tasks.filter(g => g !== des.gid); P.tasks.unshift(des.gid);       // to the top
  as.find('Design').custom[pf.gid] = low; as.find('Release').custom[pf.gid] = med;
  as.find('Testing and validation').custom[pf.gid] = someday;
  const tp = as.find('Test plan'); as.find('Testing and validation').subtasks = as.find('Testing and validation').subtasks.filter(g => g !== tp.gid);
  tp.parent = as.find('Release').gid; as.find('Release').subtasks.unshift(tp.gid);                        // to another task
  as.find('Gather needs').tags.push(as.tag(W, 'Team work').gid);
  P.name = 'Product development';
  calls = await syncNow();
  await same('renamed, completed, added, deleted, reordered and moved in Asana: the tree follows', 'Product development', P);
  const prs = await node('Press release');
  log(prs && prs.due === '2026-07-01' && prs.note === 'Draft first' && JSON.stringify((await node('Gather needs')).tags) === '["Team-work"]', 'a new subtask with its due date and note, and a new tag, come here');
  log((await node('Design')).prio === 1 && (await node('Release')).prio === 2 && !(await node('Testing and validation')).prio, 'the Priority field comes here (an option that is not High, Medium or Low is no priority)');
  const back = writes(calls);
  log(back.length === 4 && back.every(x => /^PUT \/tasks\//.test(x)) && ['Order components', 'Assembly', 'Solder', 'Check joints'].every(n => as.find(n).completed),
    'the only writes back: a task completed there completes its subtasks here, and those go there too (' + back.join(', ') + ')');

  // ---- changes made here go there ----
  await change((d, find) => {
    const root = find('Product development');
    find('Press release').done = true;
    find('Prototype').text = 'Prototype v2';
    find('Design').prio = 3;
    find('Schema and architecture').prio = 1;                 // a subtask: its priority stays here
    find('Delivery').tags = ['launch'];
    find('Delivery').due = '2026-06-05';
    root.children.push({ id: 'new1', text: 'Marketing', done: false, collapsed: false, prio: 2, tags: ['Q3'], children: [{ id: 'new2', text: 'Press kit', done: false, collapsed: false, children: [{ id: 'new3', text: 'Photos', done: false, collapsed: false, children: [] }] }] });
    const ex = find('Execution and report'); find('Testing and validation').children = find('Testing and validation').children.filter(k => k !== ex); root.children.splice(1, 0, ex);   // a subtask out
    const rq = find('Requirements (final)'); root.children = root.children.filter(k => k !== rq); find('Design').children.push(rq);                                                 // a task in
    find('Release').children = find('Release').children.filter(k => k.text !== 'Delivery');
    root.children.reverse();
  });
  calls = await syncNow();
  await same('done, renamed, added, deleted, moved and reordered here: Asana follows', 'Product development', P);
  const dsg = as.find('Design'), mk = as.find('Marketing'), ex = as.find('Execution and report'), rq = as.find('Requirements (final)');
  log(dsg.custom[pf.gid] === hi && mk.custom[pf.gid] === med && JSON.stringify(as.tagNames(mk)) === '["Q3"]', 'priority goes to the Priority field, a new task has its fields');
  log(P.tasks.includes(ex.gid) && !ex.parent && rq.parent === dsg.gid && !P.tasks.includes(rq.gid), 'a subtask moved out joins the project, a task moved in leaves it (the same Asana tasks)');
  log(!as.find('Delivery'), 'a deleted task is deleted there');
  const placed = calls.filter(x => /addProject|setParent/.test(x)).length;
  log(placed <= 7, 'reversing the tasks moves as few as it can (' + placed + ' moves)');
  calls = await syncNow();
  log(writes(calls).length === 0, 'and the next sync has nothing to do (' + writes(calls).join(', ') + ')');
  log((await node('Schema and architecture')).prio === 1, 'the priority of a subtask stays here');
  await change((d, find) => { find('Marketing').tags = []; });
  calls = await syncNow();
  log(!mk.tags.length && writes(calls).length === 1 && /removeTag/.test(writes(calls)[0]), 'a tag removed here is removed there');

  // ---- both sides at once ----
  as.find('Photos').completed = true;
  as.add(P, 'Added there');
  as.find('Marketing').name = 'Marketing (there)';
  await change((d, find) => { find('Marketing').text = 'Marketing (here)'; find('Release').children.push({ id: 'new4', text: 'Added here', done: false, collapsed: false, children: [] }); });
  await syncNow();
  await same('changes on both sides at once are merged (this app wins on the same task)', 'Product development', P);
  log((await node('Photos')).done && !!(await node('Added there')) && !!(await node('Marketing (here)')), 'what changed only there is kept');

  // ---- a refused token, a rate limit ----
  as.token = 'other';
  await syncNow();
  log(/Asana did not accept the token/.test(await page.textContent('#s-links')), 'a token Asana refuses is shown on the synced branch');
  as.token = TOKEN; as.busy = 1; as.add(P, 'After a 429');
  await syncNow();
  log(!!(await node('After a 429')), 'a 429 waits and retries');

  // ---- import a project ----
  const H = as.project(W2, 'Home'), k = as.add(H, 'Kitchen'); as.sub(as.sub(k, 'Paint', { completed: true }), 'Buy paint'); as.add(H, 'Garden', { due_on: '2026-05-01' });
  for (let i = 0; i < 4; i++) as.add(H, 'Chore ' + i);          // more than a page
  await page.click('#s-aimport'); await waitStatus(/^(Choose|No other|Could not)/);
  const opts = await page.$$eval('#s-aproj option', o => o.map(x => x.textContent));
  log(JSON.stringify(opts) === '["Personal · Home"]', 'the projects to import, from every workspace, leave out the synced ones (' + opts.join(', ') + ')');
  await page.click('#s-ado'); await waitStatus(/^(Imported|Could not)/);
  log(/^Imported "Home": 8 tasks/.test(await status()), 'status: ' + await status());
  await same('the imported project becomes a new tree, with its nested subtasks', 'Home', H);

  // ---- archived or deleted there ----
  H.archived = true;
  await syncNow();
  log(/stopped: the Asana project was archived/.test(await page.textContent('#s-links')) && !!(await node('Kitchen')), 'an archived project stops its sync and keeps the tree here');
  as.projects.delete(P.gid);
  await syncNow();
  log(/stopped: the Asana project was deleted/.test(await page.textContent('#s-links')), 'a deleted project too');

  await page.click('#s-aforget');
  log(/removed from this browser/.test(await status()) && (await page.inputValue('#s-atok')) === '', 'Forget removes the token');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll Asana checks passed');
  process.exit(failed ? 1 : 0);
})();
