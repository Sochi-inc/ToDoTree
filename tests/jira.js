// Jira two-way sync test. Jira Cloud's REST API behind the Atlassian API gateway (projects and issue types, epics,
// issues and sub-tasks, workflow transitions, enhanced JQL search with pages, Rank) is an in-memory fake (Playwright
// routes) with Jira's rules: an issue's parent must be one level up, types cannot change, fields not on the screen
// are refused, deleting needs a permission. The page is opened from file://, as the gateway answers any origin.
const { launch } = require('./browser');
const nodePath = require('path');
const FILE = 'file://' + nodePath.resolve(__dirname, '..', 'index.html');
const CLOUD = '0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0', EMAIL = 'someone@example.com', TOKEN = 'fake-jira-token-used-only-by-this-test';

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

// ---- tiny in-memory Jira ----
function fakeJira() {
  const st = { projects: [], issues: new Map(), n: 10000, calls: [], busy: 0, auth: 'Basic ' + Buffer.from(EMAIL + ':' + TOKEN).toString('base64'), rankN: 0 };
  const cors = { 'access-control-allow-origin': 'null', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PUT,DELETE', 'access-control-expose-headers': 'Retry-After' };
  const json = (route, o, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, contentType: 'application/json', body: o == null ? '' : JSON.stringify(o) });
  const err = (status, msgs, errors = {}) => Object.assign(new Error('x'), { status, body: { errorMessages: msgs, errors } });
  const TYPES = [{ id: '1', name: 'Epic', hierarchyLevel: 1, subtask: false }, { id: '2', name: 'Bug', hierarchyLevel: 0, subtask: false }, { id: '3', name: 'Task', hierarchyLevel: 0, subtask: false }, { id: '4', name: 'Sub-task', hierarchyLevel: -1, subtask: true }];
  const CAT = { 'To Do': 'new', 'In Progress': 'indeterminate', Done: 'done' }, PRIOS = ['Highest', 'High', 'Medium', 'Low', 'Lowest'];
  st.project = (key, name, extra = {}) => { const p = { id: String(++st.n), key, name, rank: true, screen: ['summary', 'description', 'duedate', 'priority', 'labels'], canDelete: true, next: 1, ...extra }; st.projects.push(p); return p; };
  const typeOf = id => TYPES.find(t => t.id === id);
  const level = x => typeOf(x.type).hierarchyLevel;
  st.issue = (p, summary, extra = {}) => {
    const x = { id: String(++st.n), key: p.key + '-' + p.next++, project: p.id, type: '3', summary, description: null, duedate: null, priority: 'Medium', labels: [], parent: null, status: 'To Do', rank: ++st.rankN, deleted: false, subs: [], ...extra };
    st.issues.set(x.id, x);
    if (x.parent) st.issues.get(x.parent).subs.push(x.id);
    return x;
  };
  st.epic = (p, summary, extra) => st.issue(p, summary, { type: '1', ...extra });
  st.sub = (parent, summary, extra) => st.issue(st.projects.find(p => p.id === parent.project), summary, { type: parent.type === '1' ? '3' : '4', parent: parent.id, ...extra });
  const live = x => x && !x.deleted;
  const get = idOrKey => { const x = st.issues.get(idOrKey) || [...st.issues.values()].find(i => i.key === idOrKey); if (!live(x)) throw err(404, ['Issue does not exist or you do not have permission to see it.']); return x; };
  const proj = x => st.projects.find(p => p.id === x.project);
  const kids = x => x.subs.map(id => st.issues.get(id)).filter(live);
  const out = x => ({ id: x.id, key: x.key, fields: {
    summary: x.summary, description: x.description, duedate: x.duedate, labels: x.labels, project: { id: x.project, key: proj(x).key },
    status: { name: x.status, statusCategory: { key: CAT[x.status] } }, priority: proj(x).screen.includes('priority') ? { name: x.priority } : null,
    issuetype: { id: x.type, name: typeOf(x.type).name, subtask: typeOf(x.type).subtask },
    parent: x.parent ? { id: x.parent, key: st.issues.get(x.parent).key } : undefined,
    subtasks: level(x) === 0 ? kids(x).map(k => ({ id: k.id, key: k.key })) : [] } });
  const setFields = (x, f, p) => {
    for (const k of Object.keys(f)) {
      if (['project', 'issuetype', 'parent'].includes(k)) continue;
      if (!p.screen.includes(k)) throw err(400, [], { [k]: "Field '" + k + "' cannot be set. It is not on the appropriate screen, or unknown." });
    }
    if ('summary' in f && !String(f.summary || '').trim()) throw err(400, [], { summary: 'You must specify a summary of the issue.' });
    if ('priority' in f && !PRIOS.includes((f.priority || {}).name)) throw err(400, [], { priority: 'Specify the Priority (name) in the string format' });
    if ('duedate' in f && f.duedate != null && !/^\d{4}-\d{2}-\d{2}$/.test(f.duedate)) throw err(400, [], { duedate: 'Error parsing date string' });
    if ('labels' in f && (f.labels || []).some(l => /\s/.test(l))) throw err(400, [], { labels: 'The label must not contain spaces.' });
    for (const k of ['summary', 'description', 'duedate', 'labels']) if (k in f) x[k] = f[k];
    if ('priority' in f) x.priority = f.priority.name;
  };
  const setParent = (x, pid) => {
    const p = get(pid);
    if (level(p) !== level(x) + 1 && !(level(x) === -1 && level(p) === 0)) throw err(400, [], { parent: 'The parent must be one level up' });
    if (x.parent) { const o = st.issues.get(x.parent); o.subs = o.subs.filter(k => k !== x.id); }
    x.parent = p.id; p.subs.push(x.id);
  };
  const transitions = x => [['11', 'Start', 'In Progress'], ['21', 'Done', 'Done'], ['31', 'Reopen', 'To Do']].filter(t => t[2] !== x.status).map(([id, name, to]) => ({ id, name, to: { name: to, statusCategory: { key: CAT[to] } } }));
  const search = (jql, next) => {
    let m, list, rank = false;
    if ((m = /^parent = (\d+) ORDER BY (Rank|created) ASC$/.exec(jql))) {
      const p = get(m[1]); rank = m[2] === 'Rank';
      if (rank && !proj(p).rank) throw err(400, ["Field 'Rank' does not exist or you do not have permission to view it."]);
      list = kids(p).sort((a, b) => rank ? a.rank - b.rank : +a.id - +b.id);
    } else if ((m = /^parent in \(([\d,]+)\)$/.exec(jql))) {
      const ids = m[1].split(','); list = [...st.issues.values()].filter(x => live(x) && ids.includes(x.parent));
    } else if ((m = /^project = "(\w+)" AND issuetype = (\d+) AND statusCategory != Done ORDER BY updated DESC$/.exec(jql))) {
      const p = st.projects.find(x => x.key === m[1]); list = [...st.issues.values()].filter(x => live(x) && x.project === p.id && x.type === m[2] && x.status !== 'Done').reverse();
    } else throw err(400, ['unknown JQL: ' + jql]);
    const from = next ? +next : 0, page = list.slice(from, from + 3);
    return { issues: page.map(out), ...(from + 3 < list.length ? { nextPageToken: String(from + 3), isLast: false } : { isLast: true }) };
  };
  st.handler = async route => {
    const req = route.request(), method = req.method(), url = new URL(req.url());
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    const pre = '/ex/jira/' + CLOUD;
    if (!url.pathname.startsWith(pre + '/')) return json(route, { message: 'Not Found' }, 404);
    if (req.headers()['authorization'] !== st.auth) return json(route, { code: 401, message: 'Unauthorized; scope does not match' }, 401);
    if (st.busy > 0) { st.busy--; return json(route, { message: 'Rate limit exceeded' }, 429, { 'retry-after': '1' }); }
    const path = url.pathname.slice(pre.length), body = req.postData() ? JSON.parse(req.postData()) : null;
    st.calls.push(method + ' ' + path.replace('/rest/api/2', '') + (path.endsWith('/transitions') && body ? ' ' + body.transition.id : ''));
    let m;
    try {
      if (method === 'GET' && path === '/rest/api/2/project/search') {
        const at = +url.searchParams.get('startAt') || 0, list = st.projects.slice(at, at + 1);
        return json(route, { values: list.map(p => ({ id: p.id, key: p.key, name: p.name })), isLast: at + 1 >= st.projects.length });
      }
      if (method === 'GET' && (m = /^\/rest\/api\/2\/project\/(\w+)$/.exec(path))) {
        const p = st.projects.find(x => x.key === m[1] || x.id === m[1]); if (!p) throw err(404, ['No project could be found']);
        return json(route, { id: p.id, key: p.key, name: p.name, issueTypes: TYPES });
      }
      if (method === 'POST' && path === '/rest/api/2/search/jql') return json(route, search(body.jql, body.nextPageToken));
      if (method === 'POST' && path === '/rest/api/2/issue') {
        const f = body.fields, p = st.projects.find(x => x.id === (f.project || {}).id || x.key === (f.project || {}).key);
        if (!p) throw err(400, [], { project: 'valid project is required' });
        const t = typeOf((f.issuetype || {}).id); if (!t) throw err(400, [], { issuetype: 'valid issue type is required' });
        const x = { id: String(++st.n), key: p.key + '-' + p.next++, project: p.id, type: t.id, summary: '', description: null, duedate: null, priority: 'Medium', labels: [], parent: null, status: 'To Do', rank: ++st.rankN, deleted: false, subs: [] };
        setFields(x, f, p);
        if (t.subtask && !f.parent) throw err(400, [], { parent: 'a sub-task needs a parent' });
        if (f.parent) setParent(x, f.parent.id); else if (t.hierarchyLevel === 0) { /* an issue without an epic */ }
        st.issues.set(x.id, x);
        return json(route, { id: x.id, key: x.key, self: 'x' }, 201);
      }
      if ((m = /^\/rest\/api\/2\/issue\/([\w-]+)$/.exec(path))) {
        const x = get(m[1]);
        if (method === 'GET') return json(route, out(x));
        if (method === 'PUT') {
          const f = body.fields || {};
          if (f.issuetype && f.issuetype.id !== x.type) throw err(400, [], { issuetype: 'The issue type cannot be changed to or from a sub-task here' });
          const was = { ...x }; setFields(x, f, proj(x));
          if (f.parent) try { setParent(x, f.parent.id); } catch (e) { Object.assign(x, was); throw e; }
          return json(route, null, 204);
        }
        if (method === 'DELETE') {
          if (!proj(x).canDelete) throw err(403, ['You do not have permission to delete issues in this project.']);
          if (kids(x).length && url.searchParams.get('deleteSubtasks') !== 'true') throw err(400, ['The issue has sub-tasks']);
          x.deleted = true; kids(x).forEach(k => { k.deleted = true; });
          return json(route, null, 204);
        }
      }
      if ((m = /^\/rest\/api\/2\/issue\/([\w-]+)\/transitions$/.exec(path))) {
        const x = get(m[1]);
        if (method === 'GET') return json(route, { transitions: transitions(x) });
        const t = transitions(x).find(t => t.id === body.transition.id); if (!t) throw err(400, ['Transition id is not valid for this issue.']);
        x.status = t.to.name; return json(route, null, 204);
      }
      if (method === 'PUT' && path === '/rest/agile/1.0/issue/rank') {
        const x = get(body.issues[0]), ref = get(body.rankAfterIssue || body.rankBeforeIssue);
        if (!proj(x).rank) throw err(404, ['Jira Software is not available']);
        const sib = [...st.issues.values()].filter(i => live(i) && i !== x).sort((a, b) => a.rank - b.rank), at = sib.indexOf(ref);
        const lo = body.rankAfterIssue ? ref.rank : at > 0 ? sib[at - 1].rank : ref.rank - 1, hi = body.rankAfterIssue ? (sib[at + 1] ? sib[at + 1].rank : ref.rank + 1) : ref.rank;
        x.rank = (lo + hi) / 2; return json(route, null, 204);
      }
      throw err(404, ['Not Found: ' + method + ' ' + path]);
    } catch (e) { if (!e.body) throw e; return json(route, e.body, e.status); }
  };
  // An epic as Jira shows it: "issue [sub-task, …]", issues by rank (or creation), sub-tasks in their order
  const fmt = x => x.summary + (kids(x).length ? ' [' + kids(x).map(fmt).join(', ') + ']' : '');
  st.view = e => kids(e).sort((a, b) => proj(e).rank ? a.rank - b.rank : +a.id - +b.id).map(fmt);
  st.find = t => [...st.issues.values()].find(x => live(x) && x.summary === t);
  st.byId = id => st.issues.get(id);
  return st;
}

(async () => {
  const browser = await launch();
  const jr = fakeJira(), ENG = jr.project('ENG', 'Engineering'), OPS = jr.project('OPS', 'Operations', { rank: false, screen: ['summary', 'description', 'duedate', 'labels'], canDelete: false });
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
  await ctx.route('https://api.atlassian.com/**', jr.handler);
  await ctx.route('https://acme.atlassian.net/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ cloudId: CLOUD }) }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(FILE); await page.waitForTimeout(400);

  const status = () => page.textContent('#s-status');
  const waitStatus = re => page.waitForFunction(r => new RegExp(r).test(document.querySelector('#s-status').textContent), re.source, { timeout: 10000 });
  const writes = c => c.filter(x => !/^GET /.test(x) && !/search\/jql/.test(x));
  const syncNow = async () => { const c = jr.calls.length; await page.evaluate(() => window.__trees.sync()); return jr.calls.slice(c); };
  const change = fn => page.evaluate(`(() => { const d = window.__trees.data, find = t => { let r = null; for (const tr of d.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r; }; (${fn})(d, find); window.__trees.render(); window.__trees.save(); })()`);
  // The tree here as it should look there: a node at depth 1 holds everything under it, in order (maxDepth 2)
  const expected = rootText => page.evaluate(t => {
    let root = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t && !root) root = n; n.children.forEach(w); })(tr.root);
    const under = n => { const out = []; (function w(x) { x.children.forEach(k => { out.push(k.text); w(k); }); })(n); return out; };
    return root.children.map(n => n.text + (n.children.length ? ' [' + under(n).join(', ') + ']' : ''));
  }, rootText);
  const leaves = rootText => page.evaluate(t => {
    let root = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t && !root) root = n; n.children.forEach(w); })(tr.root);
    const out = {}; (function w(n) { if (!n.children.length) out[n.text] = !!n.done; n.children.forEach(w); })(root); return out;
  }, rootText);
  const same = async (msg, rootText, E) => {
    const a = JSON.stringify(await expected(rootText)), v = JSON.stringify(jr.view(E));
    const bad = Object.entries(await leaves(rootText)).filter(([t, d]) => { const x = jr.find(t); return !x || (x.status === 'Done') !== d; });
    log(a === v && !bad.length, msg + (a === v ? '' : '\n  here  ' + a + '\n  there ' + v) + (bad.length ? ' (done differs: ' + bad.map(x => x[0]).join(', ') + ')' : ''));
  };
  const node = t => page.evaluate(t => { let r = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r && JSON.parse(JSON.stringify(r)); }, t);

  // ---- credentials ----
  await page.click('#sendBtn');
  await page.click('#s-sauto');                                  // syncs only when the test asks
  await page.click('#s-jprojs');
  log(/Enter your Jira site ID, the email/.test(await status()) && !jr.calls.length, 'nothing without the site ID, email and token');
  await page.click('#s-jgetid');
  log(/Enter your Jira site first/.test(await status()), 'the site ID needs the site');
  await page.fill('#s-jsite', 'https://ACME.atlassian.net/jira/your-work');
  const [pop] = await Promise.all([page.waitForEvent('popup'), page.click('#s-jgetid')]);
  log(pop.url() === 'https://acme.atlassian.net/_edge/tenant_info', 'Get the site ID opens the page of the site that shows it (' + pop.url() + ')');
  const shown = await pop.textContent('body'); await pop.close();
  await page.fill('#s-jcloud', 'not an id'); await page.click('#s-jprojs');
  log(/Paste the site ID/.test(await status()) && !jr.calls.length, 'a site ID of the wrong shape is refused');
  await page.fill('#s-jcloud', shown);                           // the whole line Jira shows
  await page.fill('#s-jemail', EMAIL); await page.fill('#s-jtok', TOKEN);
  await change((d, find) => {
    find('Assembly').children.push({ id: 'deep1', text: 'Solder', done: false, collapsed: false, children: [{ id: 'deep2', text: 'Check joints', done: false, collapsed: false, children: [] }] });
    Object.assign(find('Delivery'), { due: '2026-06-01', tags: ['launch', 'Q3'], note: 'Ship it\nsoon', rep: 'w' });
    Object.assign(find('Release'), { prio: 3 });
    Object.assign(find('Design'), { prio: 2 });
  });
  await page.click('#s-jprojs'); await waitStatus(/^(Choose|This account|Could not)/);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('trees:sync')).svc.jira);
  log(stored.site === 'acme.atlassian.net' && stored.cloud === CLOUD, 'the site and the site ID are kept clean (' + stored.site + ', ' + stored.cloud + ')');
  const projs = await page.$$eval('#s-jproj option', o => o.map(x => x.textContent));
  log(JSON.stringify(projs) === '["ENG · Engineering","OPS · Operations"]', 'the projects, through every page (' + projs.join(', ') + ')');

  // ---- link the sample tree (deeper than Jira's two levels) ----
  await page.click('#s-jlink'); await waitStatus(/^(Synced|Could not|Jira|Enter)/);
  log(/^Synced with Jira: the epic "Process: product development" in ENG/.test(await status()), 'status: ' + await status());
  const E = jr.find('Process: product development');
  log(!!E && E.type === '1' && E.project === ENG.id, 'an epic named after the branch, in the chosen project');
  await same('its children are the epic\'s issues, the rest their sub-tasks (deeper ones flattened), in order, done ones in Done', 'Process: product development', E);
  const dl = jr.find('Delivery');
  log(dl.type === '4' && jr.find('Release').type === '3' && dl.duedate === '2026-06-01' && dl.description === 'Ship it\nsoon' && JSON.stringify(dl.labels) === '["launch","Q3"]',
    'issues are Tasks, below them Sub-tasks; due date, description and labels are carried over');
  log(jr.find('Release').priority === 'High' && jr.find('Design').priority === 'Medium' && jr.find('Prototype').priority === 'Medium', 'priority: High, Medium; none = the default (Medium)');
  let calls = await syncNow();
  log(writes(calls).length === 0, 'syncing again without changes writes nothing (' + calls.length + ' reads)');
  log((await node('Delivery')).rep === 'w' && (await node('Design')).prio === 2 && !(await node('Prototype')).prio, 'a repeat stays here; Medium stays Medium here, and no priority stays none');

  // ---- changes made in Jira come here ----
  jr.find('Requirements').summary = 'Requirements (final)';
  jr.find('Prototype').status = 'Done';
  const rl = jr.find('Release');
  jr.sub(rl, 'Press release', { description: 'Draft first', duedate: '2026-07-01', labels: ['pr'] });
  jr.find('Documentation').deleted = true;
  const des = jr.find('Design'); des.rank = -1; des.priority = 'Highest';   // to the top
  jr.find('Testing and validation').priority = 'Lowest';
  const tp = jr.find('Test plan'), tv = jr.find('Testing and validation');
  tv.subs = tv.subs.filter(k => k !== tp.id); tp.parent = rl.id; rl.subs.push(tp.id);   // to another issue
  jr.find('Execution and report').status = 'In Progress';
  E.summary = 'Product development';
  calls = await syncNow();
  await same('renamed, done, added, deleted, ranked and moved in Jira: the tree follows', 'Product development', E);
  const prs = await node('Press release');
  log(prs && prs.note === 'Draft first' && prs.due === '2026-07-01' && JSON.stringify(prs.tags) === '["pr"]', 'a new sub-task with its description, due date and label');
  log((await node('Design')).prio === 3 && (await node('Testing and validation')).prio === 1 && !(await node('Execution and report')).done, 'Highest is High here, Lowest is Low; In Progress is not done');
  const back = writes(calls);
  log(back.length === 4 && ['Order components', 'Assembly', 'Solder', 'Check joints'].every(t => jr.find(t).status === 'Done'),
    'the only writes back: an issue done there ticks its sub-tasks here, and those go there through a transition (' + back.join(' | ') + ')');
  calls = await syncNow();
  log(writes(calls).length === 0, 'and nothing goes back and forth');

  // ---- changes made here go there ----
  const exId = jr.find('Execution and report').id, gnId = jr.find('Gather needs').id, rqId = jr.find('Requirements (final)').id;
  await change((d, find) => {
    const root = find('Product development');
    find('Press release').done = true;
    const pt = find('Prototype'); pt.text = 'Prototype v2';
    pt.children.forEach(k => { k.done = false; (function w(n) { n.done = false; n.children.forEach(w); })(k); });   // reopened
    Object.assign(find('Delivery'), { tags: ['launch'], due: '2026-06-05', note: '' });
    find('Design').prio = 1;
    root.children.push({ id: 'new1', text: 'Marketing', done: false, collapsed: false, prio: 3, tags: ['promo'], children: [{ id: 'new2', text: 'Press kit', done: false, collapsed: false, children: [{ id: 'new3', text: 'Photos', done: true, collapsed: false, children: [] }] }] });
    const ex = find('Execution and report'); find('Testing and validation').children = find('Testing and validation').children.filter(k => k !== ex); root.children.splice(1, 0, ex);   // a sub-task becomes an issue
    const rq = find('Requirements (final)'); root.children = root.children.filter(k => k !== rq); find('Design').children.push(rq);                                                 // an issue becomes a sub-task
    find('Release').children = find('Release').children.filter(k => k.text !== 'Delivery');
    root.children.reverse();
  });
  calls = await syncNow();
  await same('done, reopened, renamed, added, deleted, moved and reordered here: Jira follows', 'Product development', E);
  const ex2 = jr.find('Execution and report'), rq2 = jr.find('Requirements (final)'), gn = jr.find('Gather needs');
  log(ex2.id !== exId && ex2.type === '3' && jr.byId(exId).deleted && rq2.id !== rqId && rq2.type === '4' && jr.byId(rqId).deleted,
    'a node that changes level is made again as the right type, and the old issue is deleted');
  log(gn.id === gnId && gn.parent === jr.find('Design').id && gn.status === 'Done', 'a sub-task that moves to another issue stays the same issue');
  log(jr.byId(dl.id).deleted && JSON.stringify(jr.find('Marketing').labels) === '["promo"]' && jr.find('Marketing').priority === 'High' && jr.find('Design').priority === 'Low' && jr.find('Photos').status === 'Done' && jr.find('Order components').status === 'To Do',
    'a deleted node is deleted there; labels, priority and done states (with reopening) are sent');
  calls = await syncNow();
  log(writes(calls).length === 0, 'and the next sync has nothing to do (' + writes(calls).join(' | ') + ')');

  // ---- both sides at once ----
  jr.find('Photos').status = 'To Do';
  jr.sub(E, 'Added there');
  jr.find('Marketing').summary = 'Marketing (there)';
  await change((d, find) => { find('Marketing').text = 'Marketing (here)'; find('Release').children.push({ id: 'new4', text: 'Added here', done: false, collapsed: false, children: [] }); });
  await syncNow();
  await same('changes on both sides at once are merged (this app wins on the same issue)', 'Product development', E);
  log(!(await node('Photos')).done && !!(await node('Added there')) && !!(await node('Marketing (here)')), 'what changed only there is kept');

  // ---- a refused token, a rate limit ----
  jr.auth = 'Basic other';
  await syncNow();
  log(/Jira did not accept the email and API token \(the token needs the scopes/.test(await page.textContent('#s-links')), 'a token Jira refuses is shown on the synced branch');
  jr.auth = 'Basic ' + Buffer.from(EMAIL + ':' + TOKEN).toString('base64'); jr.busy = 1;
  jr.sub(E, 'Server move');
  await syncNow();
  log(!!(await node('Server move')), 'a 429 waits and retries');

  // ---- import an epic of a project without Rank, priority or the right to delete ----
  const H = jr.epic(OPS, 'Home'), k = jr.sub(H, 'Kitchen');
  jr.sub(k, 'Paint', { status: 'Done' }); jr.sub(k, 'Buy paint'); jr.sub(H, 'Garden', { duedate: '2026-05-01' });
  for (let i = 0; i < 3; i++) jr.sub(H, 'Chore ' + i);
  jr.epic(OPS, 'Old epic', { status: 'Done' });
  await page.selectOption('#s-jproj', 'OPS');
  await page.click('#s-jimport'); await waitStatus(/^(Choose|No other|Could not)/);
  const epics = await page.$$eval('#s-jepic option', o => o.map(x => x.textContent));
  log(JSON.stringify(epics) === '["' + H.key + ' Home"]', 'the open epics to import (' + epics.join(', ') + ')');
  await page.click('#s-jdo'); await waitStatus(/^(Imported|Could not)/);
  log(/^Imported "Home": 7 issues/.test(await status()), 'status: ' + await status());
  await same('the imported epic becomes a new tree (more than one page of issues)', 'Home', H);
  await change((d, find) => { const h = find('Home'); find('Garden').prio = 3; find('Garden').text = 'Garden and lawn'; h.children.reverse(); });
  calls = await syncNow();
  const g = jr.find('Garden and lawn');
  log(g && !calls.some(c => /rank/.test(c)) && (await node('Garden and lawn')).prio === 3 && JSON.stringify((await expected('Home'))[0]) === '"Chore 2"',
    'without Rank the order stays as it is here; a field the screen refuses is left out, the others go');
  await change((d, find) => { find('Home').children = find('Home').children.filter(k => k.text !== 'Kitchen'); });
  await syncNow();
  log(/may not delete issues in the project/.test(await page.textContent('#s-links')) && !jr.find('Kitchen').deleted, 'an account without the right to delete is told so');

  // ---- deleted there ----
  E.deleted = true;
  await syncNow();
  log(/stopped: the Jira epic was deleted/.test(await page.textContent('#s-links')) && !!(await node('Prototype v2')), 'a deleted epic stops its sync and keeps the tree here');

  await page.click('#s-jforget');
  log(/removed from this browser/.test(await status()) && (await page.inputValue('#s-jtok')) === '' && (await page.inputValue('#s-jcloud')) === '', 'Forget removes the site, email and token');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll Jira checks passed');
  process.exit(failed ? 1 : 0);
})();
