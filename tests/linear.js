// Linear two-way sync test. The Linear GraphQL API (teams and workflow states, projects, issues and sub-issues,
// labels) is an in-memory fake (Playwright routes) that knows the queries and mutations the app sends; the page is
// opened from file://, as Linear answers any origin.
const { launch } = require('./browser');
const nodePath = require('path');
const FILE = 'file://' + nodePath.resolve(__dirname, '..', 'index.html');
const KEY = 'lin_api_fake_key_for_tests';

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

// ---- tiny in-memory Linear ----
function fakeLinear() {
  const st = { teams: [], projects: new Map(), issues: new Map(), labels: new Map(), n: 1, calls: [], busy: 0, key: KEY, sortN: 0 };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'POST,OPTIONS', 'access-control-expose-headers': 'Retry-After' };
  const id = p => p + '-' + (st.n++) + '-0000-4000-8000-000000000000'.slice(0, 20);
  const json = (route, o, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(o) });
  const gqlErr = (route, message, code, status = 200) => json(route, { errors: [{ message, extensions: { code } }], data: null }, status);
  st.team = key => { const t = { id: id('team'), key, states: [['Backlog', 'backlog', 0], ['Todo', 'unstarted', 1], ['In Progress', 'started', 2], ['Done', 'completed', 3], ['Canceled', 'canceled', 4]].map(([name, type, position]) => ({ id: id('state'), name, type, position })) }; st.teams.push(t); return t; };
  st.state = (team, type) => team.states.find(s => s.type === type);
  st.project = (name, team) => { const p = { id: id('proj'), name, archivedAt: null, teamIds: [team.id] }; st.projects.set(p.id, p); return p; };
  st.issue = (p, title, extra = {}) => {
    const team = st.teams.find(t => t.id === (extra.teamId || p.teamIds[0]));
    const x = { id: id('iss'), title, description: '', dueDate: null, priority: 0, sortOrder: ++st.sortN * 1000, subIssueSortOrder: null, trashed: false, archivedAt: null,
      stateId: st.state(team, 'unstarted').id, teamId: team.id, parentId: null, projectId: p.id, labelIds: [], ...extra };
    if (x.parentId && extra.subIssueSortOrder == null) x.subIssueSortOrder = st.sortN * 1000;
    st.issues.set(x.id, x); return x;
  };
  st.label = (name, team) => { const l = { id: id('lab'), name, teamId: team ? team.id : null, isGroup: false }; st.labels.set(l.id, l); return l; };
  const stateOf = x => st.teams.find(t => t.id === x.teamId).states.find(s => s.id === x.stateId);
  const out = x => ({ id: x.id, title: x.title, description: x.description, dueDate: x.dueDate, priority: x.priority, sortOrder: x.sortOrder, subIssueSortOrder: x.subIssueSortOrder,
    trashed: x.trashed, state: { type: stateOf(x).type }, team: { id: x.teamId }, parent: x.parentId ? { id: x.parentId } : null,
    labels: { nodes: x.labelIds.map(l => ({ id: l, name: st.labels.get(l).name })) } });
  const page = (all, after, size) => { const from = after ? +after : 0; return { nodes: all.slice(from, from + size), pageInfo: { hasNextPage: from + size < all.length, endCursor: String(from + size) } }; };
  const check = (x, input, keys) => {
    for (const k of Object.keys(input)) if (!keys.includes(k)) throw new Error('Field "' + k + '" is not defined by type');
    if ('dueDate' in input && input.dueDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)) throw new Error('dueDate must be a TimelessDate');
    if ('priority' in input && ![0, 1, 2, 3, 4].includes(input.priority)) throw new Error('priority out of range');
    const team = st.teams.find(t => t.id === (input.teamId || x.teamId));
    if (input.stateId && !team.states.some(s => s.id === input.stateId)) throw new Error('the state is not in the team of the issue');
    for (const l of input.labelIds || []) { const L = st.labels.get(l); if (!L || L.teamId && L.teamId !== team.id) throw new Error('label not available for this team'); }
    if (input.parentId && !st.issues.has(input.parentId)) throw new Error('Entity not found: parent');
  };
  const KEYS = ['title', 'description', 'dueDate', 'priority', 'stateId', 'labelIds', 'projectId', 'parentId', 'sortOrder', 'subIssueSortOrder'];
  const mutate = (op, v) => {                                    // one mutation: its result, or throws
    if (op === 'issueCreate') {
      if (!v.input.teamId || !v.input.title) throw new Error('teamId and title are required');
      check({ teamId: v.input.teamId }, v.input, [...KEYS, 'teamId']);
      const p = st.projects.get(v.input.projectId); if (!p) throw new Error('Entity not found: Project');
      const x = st.issue(p, v.input.title, { ...v.input });
      if (v.input.sortOrder == null) x.sortOrder = ++st.sortN * 1000;
      return { success: true, issue: { id: x.id } };
    }
    if (op === 'issueUpdate') {
      const x = st.issues.get(v.id); if (!x || x.trashed) throw new Error('Entity not found: Issue');
      check(x, v.input, KEYS); Object.assign(x, v.input);
      return { success: true };
    }
    if (op === 'issueDelete') {
      const x = st.issues.get(v.id); if (!x || x.trashed) throw new Error('Entity not found: Issue');
      x.trashed = true; x.archivedAt = 'now';
      for (const c of st.issues.values()) if (c.parentId === x.id) { c.trashed = true; c.archivedAt = 'now'; }
      return { success: true };
    }
    if (op === 'projectUpdate') { const p = st.projects.get(v.id); if (!p) throw new Error('Entity not found: Project'); p.name = v.input.name; return { success: true }; }
    throw new Error('unknown mutation ' + op);
  };
  st.handler = async route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (req.headers()['authorization'] !== st.key) return gqlErr(route, 'Authentication required, not authenticated', 'AUTHENTICATION_ERROR', 401);
    if (st.busy > 0) { st.busy--; return gqlErr(route, 'Rate limit exceeded', 'RATELIMITED', 400); }
    const { query, variables: vars = {} } = JSON.parse(req.postData() || '{}');
    let mm;
    try {
      if (/^mutation\(/.test(query) && /m0: /.test(query)) {      // a batch: m0: issueCreate(input: $v0) …
        const data = {}, errors = [], ops = [];
        for (const m of query.matchAll(/m(\d+): (\w+)\(([^)]*)\)/g)) {
          const k = m[1], op = m[2], args = {};
          for (const a of m[3].split(',').map(s => s.trim()).filter(Boolean)) { const [name, ref] = a.split(':').map(s => s.trim()); args[name] = vars[ref.slice(1)]; }
          ops.push(op);
          try { data['m' + k] = mutate(op, op === 'issueDelete' ? { id: args.id } : { id: args.id, input: args.input }); }
          catch (e) { data['m' + k] = null; errors.push({ message: e.message, path: ['m' + k], extensions: { code: 'INVALID_INPUT' } }); }
        }
        st.calls.push('M ' + ops.join(','));
        return json(route, errors.length ? { data, errors } : { data });
      }
      if (/projectCreate/.test(query)) {
        st.calls.push('M projectCreate');
        const t = st.teams.find(x => x.id === (vars.input.teamIds || [])[0]); if (!t) throw new Error('teamIds: a team is required');
        return json(route, { data: { projectCreate: { success: true, project: { id: st.project(vars.input.name, t).id } } } });
      }
      if (/issueLabelCreate/.test(query)) {
        st.calls.push('M issueLabelCreate');
        const l = st.label(vars.input.name, st.teams.find(x => x.id === vars.input.teamId));
        return json(route, { data: { issueLabelCreate: { success: true, issueLabel: { id: l.id, name: l.name } } } });
      }
      if (/project\(id: \$id\)/.test(query)) {
        st.calls.push('Q project');
        const p = st.projects.get(vars.id); if (!p) return gqlErr(route, 'Entity not found: Project', 'INVALID_INPUT');
        const all = [...st.issues.values()].filter(x => x.projectId === p.id && (!x.archivedAt || /includeArchived: true/.test(query))).map(out);
        return json(route, { data: { project: { id: p.id, name: p.name, archivedAt: p.archivedAt, teams: { nodes: p.teamIds.map(t => ({ id: t })) }, issues: page(all, vars.after, 3) } } });
      }
      if (/projects\(first/.test(query)) { st.calls.push('Q projects'); return json(route, { data: { projects: page([...st.projects.values()].filter(p => !p.archivedAt).map(p => ({ id: p.id, name: p.name })), vars.after, 2) } }); }
      if (/issueLabels\(/.test(query)) { st.calls.push('Q labels'); return json(route, { data: { issueLabels: page([...st.labels.values()].map(l => ({ id: l.id, name: l.name, isGroup: l.isGroup, team: l.teamId ? { id: l.teamId } : null })), vars.after, 3) } }); }
      if ((mm = /teams\(first: (\d+)\)/.exec(query))) {
        st.calls.push('Q teams');
        return json(route, { data: { teams: { nodes: st.teams.slice(0, +mm[1]).map(t => ({ id: t.id, states: { nodes: t.states.map(s => ({ id: s.id, type: s.type, position: s.position })) } })) } } });
      }
    } catch (e) { return gqlErr(route, e.message, 'INVALID_INPUT'); }
    return gqlErr(route, 'unknown query', 'GRAPHQL_VALIDATION_FAILED', 400);
  };
  // A project as Linear shows it: "issue [sub-issue [sub-sub-issue]]", in order
  const live = x => !x.trashed;
  const kids = x => [...st.issues.values()].filter(c => live(c) && c.parentId === x.id).sort((a, b) => (a.subIssueSortOrder ?? a.sortOrder) - (b.subIssueSortOrder ?? b.sortOrder));
  const fmt = x => x.title + (kids(x).length ? ' [' + kids(x).map(fmt).join(', ') + ']' : '');
  st.view = p => [...st.issues.values()].filter(x => live(x) && x.projectId === p.id && !(x.parentId && st.issues.get(x.parentId).projectId === p.id && live(st.issues.get(x.parentId)))).sort((a, b) => a.sortOrder - b.sortOrder).map(fmt);
  st.find = t => [...st.issues.values()].find(x => live(x) && x.title === t);
  st.isDone = x => ['completed', 'canceled'].includes(stateOf(x).type);
  st.labelNames = x => x.labelIds.map(l => st.labels.get(l).name).sort();
  return st;
}

(async () => {
  const browser = await launch();
  const ln = fakeLinear(), T = ln.team('ENG'), T2 = ln.team('OPS');
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
  await ctx.route('https://api.linear.app/**', ln.handler);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(FILE); await page.waitForTimeout(400);

  const status = () => page.textContent('#s-status');
  const waitStatus = re => page.waitForFunction(r => new RegExp(r).test(document.querySelector('#s-status').textContent), re.source, { timeout: 10000 });
  const writes = c => c.filter(x => /^M /.test(x));
  const syncNow = async () => { const c = ln.calls.length; await page.evaluate(() => window.__trees.sync()); return ln.calls.slice(c); };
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
  const same = async (msg, rootText, p) => {
    const a = JSON.stringify(await expected(rootText)), v = JSON.stringify(ln.view(p));
    const bad = Object.entries(await leaves(rootText)).filter(([t, d]) => { const x = ln.find(t); return !x || ln.isDone(x) !== d; });
    log(a === v && !bad.length, msg + (a === v ? '' : '\n  here  ' + a + '\n  there ' + v) + (bad.length ? ' (done differs: ' + bad.map(x => x[0]).join(', ') + ')' : ''));
  };
  const node = t => page.evaluate(t => { let r = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r && JSON.parse(JSON.stringify(r)); }, t);

  // ---- link the sample tree (deeper than two levels) ----
  await page.click('#sendBtn');
  await page.click('#s-sauto');                                  // syncs only when the test asks
  await page.click('#s-llink');
  log(/Paste your Linear personal API key first/.test(await status()) && !ln.calls.length, 'no sync without a key');
  await page.fill('#s-ltok', 'not-a-key'); await page.click('#s-llink');
  log(/starts with lin_api_/.test(await status()) && !ln.calls.length, 'a key of the wrong shape is refused');
  await change((d, find) => {
    find('Assembly').children.push({ id: 'deep1', text: 'Solder', done: false, collapsed: false, children: [{ id: 'deep2', text: 'Check joints', done: false, collapsed: false, children: [] }] });
    Object.assign(find('Delivery'), { due: '2026-06-01', tags: ['launch', 'Q3'], note: 'Ship **it**', rep: 'w' });
    Object.assign(find('Release'), { prio: 3 });
  });
  ln.label('Q3', null);                                          // a workspace label that already exists
  await page.fill('#s-ltok', KEY);
  await page.click('#s-llink'); await waitStatus(/^(Synced|Could not|Linear|Paste)/);
  log(/^Synced with Linear: the project "Process: product development"/.test(await status()), 'status: ' + await status());
  const P = [...ln.projects.values()].find(x => x.name === 'Process: product development');
  log(!!P && P.teamIds[0] === T.id, 'a Linear project named after the branch, in the first team');
  await same('its children are issues, everything under them sub-issues to any depth, in order and with done ones completed', 'Process: product development', P);
  const dl = ln.find('Delivery'), rl = ln.find('Release');
  log(dl.dueDate === '2026-06-01' && dl.description === 'Ship **it**' && JSON.stringify(ln.labelNames(dl)) === '["Q3","launch"]' && rl.priority === 2 && ln.find('Order components').priority === 2,
    'due date, description, labels (one made, one found) and priority are carried over');
  const firstWrites = writes(ln.calls);
  log(firstWrites.length <= 6, 'the issues are made in a few batched requests (' + firstWrites.length + ': ' + firstWrites.map(x => x.split(',').length).join(', ') + ' mutations)');
  let calls = await syncNow();
  log(writes(calls).length === 0, 'syncing again without changes writes nothing (' + calls.length + ' reads)');
  log((await node('Delivery')).rep === 'w', 'a repeat stays here');

  // ---- changes made in Linear come here ----
  ln.find('Requirements').title = 'Requirements (final)';
  ln.find('Prototype').stateId = ln.state(T, 'completed').id;
  ln.issue(P, 'Press release', { parentId: rl.id, dueDate: '2026-07-01', description: 'Draft first' });
  ln.find('Documentation').trashed = true;
  const des = ln.find('Design'); des.sortOrder = -5000;          // to the top
  des.priority = 1;                                              // Urgent
  ln.find('Testing and validation').priority = 4;
  const tp = ln.find('Test plan'); tp.parentId = rl.id; tp.subIssueSortOrder = -1;   // to another issue, first
  ln.find('Gather needs').labelIds.push(ln.label('Team work', T).id);
  const ear = ln.find('Execution and report'); ear.stateId = ln.state(T, 'canceled').id;
  ln.find('Define specifications').archivedAt = 'long ago';     // Linear archives old completed issues
  P.name = 'Product development';
  calls = await syncNow();
  await same('renamed, completed, canceled, added, trashed, reordered and moved in Linear: the tree follows', 'Product development', P);
  const prs = await node('Press release');
  log(prs && prs.due === '2026-07-01' && prs.note === 'Draft first' && JSON.stringify((await node('Gather needs')).tags) === '["Team-work"]', 'a new sub-issue with its due date and description, and a new label, come here');
  log((await node('Design')).prio === 3 && (await node('Testing and validation')).prio === 1 && (await node('Execution and report')).done && !!(await node('Define specifications')),
    'Urgent is High here, Low is Low; canceled counts as done; an archived issue stays');
  const back = writes(calls);
  log(back.length === 1 && back[0].split(',').length === 5 && ['Order components', 'Assembly', 'Solder', 'Check joints', 'Testing and validation'].every(n => ln.isDone(ln.find(n))),
    'the only write back, in one request: an issue completed there completes its sub-issues here, and those go there too; so does a parent whose last open sub-issue left (' + back.join(' | ') + ')');
  calls = await syncNow();
  log(writes(calls).length === 0 && ln.find('Design').priority === 1, 'Urgent stays Urgent there (nothing goes back and forth)');

  // ---- changes made here go there ----
  await change((d, find) => {
    const root = find('Product development');
    find('Press release').done = true;
    find('Prototype').text = 'Prototype v2';
    find('Design').prio = 1;
    find('Delivery').tags = ['launch'];
    find('Delivery').due = '2026-06-05';
    find('Delivery').note = '';
    root.children.push({ id: 'new1', text: 'Marketing', done: false, collapsed: false, prio: 2, tags: ['Q3', 'promo'], children: [{ id: 'new2', text: 'Press kit', done: false, collapsed: false, children: [{ id: 'new3', text: 'Photos', done: true, collapsed: false, children: [] }] }] });
    const ex = find('Execution and report'); find('Testing and validation').children = find('Testing and validation').children.filter(k => k !== ex); root.children.splice(1, 0, ex);   // a sub-issue out
    const rq = find('Requirements (final)'); root.children = root.children.filter(k => k !== rq); find('Design').children.push(rq);                                                 // an issue in
    find('Release').children = find('Release').children.filter(k => k.text !== 'Delivery');
    root.children.reverse();
  });
  calls = await syncNow();
  await same('done, renamed, added, deleted, moved and reordered here: Linear follows', 'Product development', P);
  const mk = ln.find('Marketing'), dsg = ln.find('Design'), ex = ln.find('Execution and report'), rq = ln.find('Requirements (final)'), dl2 = [...ln.issues.values()].find(x => x.id === dl.id);
  log(dsg.priority === 4 && mk.priority === 3 && JSON.stringify(ln.labelNames(mk)) === '["Q3","promo"]' && ln.isDone(ln.find('Photos')) && ln.isDone(ln.find('Press release')), 'priority, labels and done states are sent');
  log(!ex.parentId && rq.parentId === dsg.id && rq.id === [...ln.issues.values()].find(x => x.title === 'Requirements (final)').id, 'a sub-issue moved out and an issue moved in stay the same Linear issues');
  log(dl2.trashed, 'a deleted node goes to Linear\'s trash');
  log(writes(calls).length <= 4, 'all of it in a few requests (' + writes(calls).length + ')');
  calls = await syncNow();
  log(writes(calls).length === 0, 'and the next sync has nothing to do (' + writes(calls).join(' | ') + ')');

  // ---- both sides at once ----
  ln.find('Photos').stateId = ln.state(T, 'unstarted').id;
  ln.issue(P, 'Added there');
  ln.find('Marketing').title = 'Marketing (there)';
  await change((d, find) => { find('Marketing').text = 'Marketing (here)'; find('Release').children.push({ id: 'new4', text: 'Added here', done: false, collapsed: false, children: [] }); });
  await syncNow();
  await same('changes on both sides at once are merged (this app wins on the same issue)', 'Product development', P);
  log(!(await node('Photos')).done && !!(await node('Added there')) && !!(await node('Marketing (here)')), 'what changed only there is kept');

  // ---- a refused key, a rate limit, an issue of another team ----
  ln.key = 'lin_api_other';
  await syncNow();
  log(/Linear did not accept the API key/.test(await page.textContent('#s-links')), 'a key Linear refuses is shown on the synced branch');
  ln.key = KEY; ln.busy = 1;
  const ops = ln.issue(P, 'Server move', { teamId: T2.id });
  await syncNow();
  log(!!(await node('Server move')), 'a rate limit waits and retries');
  await change((d, find) => { find('Server move').done = true; find('Server move').tags = ['infra']; });
  await syncNow();
  log(ops.stateId === ln.state(T2, 'completed').id && ln.labels.get(ops.labelIds[0]).teamId === T2.id, 'an issue of another team gets that team\'s states and labels');

  // ---- import a project ----
  const H = ln.project('Home', T2), k = ln.issue(H, 'Kitchen'); ln.issue(H, 'Buy paint', { parentId: ln.issue(H, 'Paint', { parentId: k.id, stateId: ln.state(T2, 'completed').id }).id }); ln.issue(H, 'Garden', { dueDate: '2026-05-01' });
  for (let i = 0; i < 3; i++) ln.issue(H, 'Chore ' + i);
  await page.click('#s-limport'); await waitStatus(/^(Choose|No other|Could not)/);
  const opts = await page.$$eval('#s-lproj option', o => o.map(x => x.textContent));
  log(JSON.stringify(opts) === '["Home"]', 'the projects to import leave out the synced ones (' + opts.join(', ') + ')');
  await page.click('#s-ldo'); await waitStatus(/^(Imported|Could not)/);
  log(/^Imported "Home": 7 issues/.test(await status()), 'status: ' + await status());
  await same('the imported project becomes a new tree, with its nested sub-issues', 'Home', H);

  // ---- archived or deleted there ----
  H.archivedAt = 'now';
  await syncNow();
  log(/stopped: the Linear project was archived/.test(await page.textContent('#s-links')) && !!(await node('Kitchen')), 'an archived project stops its sync and keeps the tree here');
  ln.projects.delete(P.id);
  await syncNow();
  log(/stopped: the Linear project was deleted/.test(await page.textContent('#s-links')), 'a deleted project too');

  await page.click('#s-lforget');
  log(/removed from this browser/.test(await status()) && (await page.inputValue('#s-ltok')) === '', 'Forget removes the key');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll Linear checks passed');
  process.exit(failed ? 1 : 0);
})();
