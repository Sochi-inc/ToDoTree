// GitHub two-way sync test. The GitHub REST API (repositories, issues, sub-issues, labels) is an in-memory fake
// (Playwright routes) with GitHub's rules: labels must exist, an issue has one parent, sub-issues stay with the same
// owner and at most eight levels deep, and issues cannot be deleted. The page is opened from file://, as GitHub
// answers any origin.
const { launch } = require('./browser');
const nodePath = require('path');
const FILE = 'file://' + nodePath.resolve(__dirname, '..', 'index.html');
const TOKEN = 'fake_github_token_used_only_by_this_test';

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

// ---- tiny in-memory GitHub ----
function fakeGitHub() {
  const st = { repos: new Map(), issues: new Map(), n: 1000, calls: [], busy: 0, token: TOKEN, forbid: new Set() };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Content-Type', 'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE',
    'access-control-expose-headers': 'ETag, Link, Retry-After, X-RateLimit-Remaining, X-RateLimit-Reset' };
  const json = (route, o, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, contentType: 'application/json', body: JSON.stringify(o) });
  const err = (status, message) => Object.assign(new Error(message), { status });
  st.repo = (full, extra = {}) => { const r = { full_name: full, has_issues: true, archived: false, labels: [], next: 1, ...extra }; st.repos.set(full, r); return r; };
  st.issue = (repo, title, extra = {}) => {
    const r = st.repos.get(repo);
    const x = { id: ++st.n * 7, number: r.next++, repo, title, body: null, state: 'open', state_reason: null, labels: [], parent: null, kids: [], deleted: false, pr: false, ...extra };
    st.issues.set(x.id, x);
    if (extra.parent) { st.issues.get(extra.parent).kids.push(x.id); }
    return x;
  };
  st.sub = (parent, title, extra = {}) => st.issue(extra.repo || parent.repo, title, { ...extra, parent: parent.id });
  const live = x => x && !x.deleted;
  const owner = full => full.split('/')[0];
  const level = x => { let n = 1; while (x.parent) { x = st.issues.get(x.parent); n++; } return n; };
  const height = x => 1 + Math.max(0, ...x.kids.map(k => height(st.issues.get(k))));
  const out = x => {
    const kids = x.kids.map(k => st.issues.get(k)).filter(live);
    return { id: x.id, number: x.number, url: 'https://api.github.com/repos/' + x.repo + '/issues/' + x.number, html_url: 'https://github.com/' + x.repo + '/issues/' + x.number,
      title: x.title, body: x.body, state: x.state, state_reason: x.state_reason,
      labels: [...x.labels].sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : 1).map(name => ({ name, color: 'ededed' })),
      sub_issues_summary: { total: kids.length, completed: kids.filter(k => k.state === 'closed').length, percent_completed: 0 },
      ...(x.pr ? { pull_request: { url: 'x' } } : {}) };
  };
  const byNum = (repo, num) => { const x = [...st.issues.values()].find(i => i.repo === repo && i.number === +num); if (!live(x)) throw err(404, 'Not Found'); return x; };
  const checkLabels = (repo, names) => {
    if (!Array.isArray(names)) throw err(422, 'labels must be an array');
    for (const n of names) if (!st.repos.get(repo).labels.some(l => l.name === n)) throw err(422, 'Validation Failed: label ' + n + ' does not exist');
  };
  const edit = (x, b) => {
    for (const k of Object.keys(b)) if (!['title', 'body', 'labels', 'state', 'state_reason'].includes(k)) throw err(422, 'unknown field ' + k);
    if ('title' in b && !String(b.title).trim()) throw err(422, 'title is empty');
    if ('state' in b && !['open', 'closed'].includes(b.state)) throw err(422, 'bad state');
    if ('state_reason' in b && !(b.state === 'closed' ? ['completed', 'not_planned', 'duplicate'] : ['reopened', null]).includes(b.state_reason)) throw err(422, 'bad state_reason for ' + b.state);
    if ('labels' in b) checkLabels(x.repo, b.labels);
    Object.assign(x, b);
  };
  const detach = x => { if (x.parent) { const p = st.issues.get(x.parent); p.kids = p.kids.filter(k => k !== x.id); x.parent = null; } };
  st.handler = async route => {
    const req = route.request(), method = req.method(), url = new URL(req.url()), path = url.pathname;
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (req.headers()['authorization'] !== 'Bearer ' + st.token) return json(route, { message: 'Bad credentials' }, 401);
    if (st.busy > 0) { st.busy--; return json(route, { message: 'You have exceeded a secondary rate limit.' }, 403, { 'retry-after': '1' }); }
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    st.calls.push(method + ' ' + path.replace(/^\/repos\//, '') + (body && body.sub_issue_id ? ' ' + body.sub_issue_id : ''));
    let m;
    try {
      if (method === 'GET' && path === '/user/repos') {
        const per = +url.searchParams.get('per_page') || 30, page = +url.searchParams.get('page') || 1;
        return json(route, [...st.repos.values()].slice((page - 1) * per, page * per).map(r => ({ full_name: r.full_name, has_issues: r.has_issues, archived: r.archived })));
      }
      if (!(m = /^\/repos\/([\w.-]+\/[\w.-]+)(\/.*)?$/.exec(path)) || !st.repos.has(m[1])) throw err(404, 'Not Found');
      const repo = m[1], rest = m[2] || '';
      if (st.forbid.has(repo) && method !== 'GET') throw err(403, 'Resource not accessible by personal access token');
      if (rest === '/labels') {
        const R = st.repos.get(repo);
        if (method === 'GET') { const per = +url.searchParams.get('per_page') || 30, page = +url.searchParams.get('page') || 1; return json(route, R.labels.slice((page - 1) * per, page * per)); }
        if (R.labels.some(l => l.name.toLowerCase() === String(body.name).toLowerCase())) throw err(422, 'Validation Failed: already_exists');
        if (!/^[0-9a-f]{6}$/i.test(body.color || '')) throw err(422, 'Validation Failed: color');
        const l = { name: body.name, color: body.color }; R.labels.push(l); return json(route, l, 201);
      }
      if (rest === '/issues') {
        if (method === 'GET') return json(route, [...st.issues.values()].filter(x => live(x) && x.repo === repo && x.state === 'open').sort((a, b) => b.number - a.number).map(out));
        if (!body.title) throw err(422, 'title is required');
        for (const k of Object.keys(body)) if (!['title', 'body', 'labels'].includes(k)) throw err(422, 'unknown field ' + k);
        if (body.labels) checkLabels(repo, body.labels);
        return json(route, out(st.issue(repo, body.title, { body: body.body || null, labels: body.labels || [] })), 201);
      }
      if ((m = /^\/issues\/(\d+)$/.exec(rest))) {
        const x = byNum(repo, m[1]);
        if (method === 'GET') return json(route, out(x));
        if (method === 'PATCH') { edit(x, body); return json(route, out(x)); }
      }
      if ((m = /^\/issues\/(\d+)\/sub_issues$/.exec(rest))) {
        const x = byNum(repo, m[1]);
        if (method === 'GET') return json(route, x.kids.map(k => st.issues.get(k)).filter(live).slice(0, +url.searchParams.get('per_page') || 30).map(out));
        const k = st.issues.get(body.sub_issue_id);
        if (!live(k) || typeof body.sub_issue_id !== 'number') throw err(404, 'sub-issue not found');
        if (owner(k.repo) !== owner(repo)) throw err(422, 'the sub-issue must belong to the same owner');
        if (k.parent && !body.replace_parent) throw err(422, 'the issue already has a parent');
        for (let a = x; a; a = a.parent && st.issues.get(a.parent)) if (a.id === k.id) throw err(422, 'an issue cannot be its own sub-issue');
        if (x.kids.filter(id => live(st.issues.get(id))).length >= 100) throw err(422, 'at most 100 sub-issues');
        if (level(x) + height(k) > 8) throw err(422, 'at most eight levels of sub-issues');
        detach(k); k.parent = x.id; x.kids.push(k.id);
        return json(route, out(x), 201);
      }
      if ((m = /^\/issues\/(\d+)\/sub_issue$/.exec(rest)) && method === 'DELETE') {
        const x = byNum(repo, m[1]), k = st.issues.get(body.sub_issue_id);
        if (!k || k.parent !== x.id) throw err(404, 'not a sub-issue of this issue');
        detach(k); return json(route, out(k));
      }
      if ((m = /^\/issues\/(\d+)\/sub_issues\/priority$/.exec(rest)) && method === 'PATCH') {
        const x = byNum(repo, m[1]), id = body.sub_issue_id, ref = body.after_id || body.before_id;
        if (!x.kids.includes(id) || !x.kids.includes(ref) || !!body.after_id === !!body.before_id) throw err(422, 'Validation Failed: positional argument');
        x.kids = x.kids.filter(k => k !== id);
        x.kids.splice(x.kids.indexOf(ref) + (body.after_id ? 1 : 0), 0, id);
        return json(route, out(x));
      }
      throw err(404, 'Not Found');
    } catch (e) { return json(route, { message: e.message }, e.status || 500); }
  };
  // An issue as GitHub shows it: "issue [sub-issue [sub-sub-issue]]", in order
  const fmt = x => { const k = x.kids.map(i => st.issues.get(i)).filter(live); return x.title + (k.length ? ' [' + k.map(fmt).join(', ') + ']' : ''); };
  st.view = root => root.kids.map(i => st.issues.get(i)).filter(live).map(fmt);
  st.find = t => [...st.issues.values()].find(x => live(x) && x.title === t);
  st.inTree = (root, x) => { for (let a = x; a; a = a.parent && st.issues.get(a.parent)) if (a.id === root.id) return true; return false; };
  st.byId = id => st.issues.get(id);
  return st;
}

(async () => {
  const browser = await launch();
  const gh = fakeGitHub();
  gh.repo('me/plans'); gh.repo('me/site'); gh.repo('me/old', { archived: true }); gh.repo('me/wiki', { has_issues: false });
  gh.repos.get('me/plans').labels.push({ name: 'q3', color: 'ededed' }, { name: 'Team work', color: 'ededed' });
  gh.issue('me/plans', 'Unrelated bug');
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
  await ctx.route('https://api.github.com/**', gh.handler);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(FILE); await page.waitForTimeout(400);

  const status = () => page.textContent('#s-status');
  const waitStatus = re => page.waitForFunction(r => new RegExp(r).test(document.querySelector('#s-status').textContent), re.source, { timeout: 10000 });
  const writes = c => c.filter(x => !/^GET /.test(x));
  const syncNow = async () => { const c = gh.calls.length; await page.evaluate(() => window.__trees.sync()); return gh.calls.slice(c); };
  const change = fn => page.evaluate(`(() => { const d = window.__trees.data, find = t => { let r = null; for (const tr of d.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r; }; (${fn})(d, find); window.__trees.render(); window.__trees.save(); })()`);
  // The tree here as it should look there: a node at depth 6 holds everything under it, in order (maxDepth 7)
  const expected = rootText => page.evaluate(t => {
    let root = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t && !root) root = n; n.children.forEach(w); })(tr.root);
    const under = n => { const out = []; (function w(x) { x.children.forEach(k => { out.push(k.text); w(k); }); })(n); return out; };
    const fmt = (n, d) => { const k = d < 6 ? n.children.map(c => fmt(c, d + 1)) : under(n); return n.text + (k.length ? ' [' + k.join(', ') + ']' : ''); };
    return root.children.map(k => fmt(k, 1));
  }, rootText);
  const leaves = rootText => page.evaluate(t => {
    let root = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t && !root) root = n; n.children.forEach(w); })(tr.root);
    const out = {}; (function w(n) { if (!n.children.length) out[n.text] = !!n.done; n.children.forEach(w); })(root); return out;
  }, rootText);
  const same = async (msg, rootText, R) => {
    const a = JSON.stringify(await expected(rootText)), v = JSON.stringify(gh.view(R));
    const bad = Object.entries(await leaves(rootText)).filter(([t, d]) => { const x = gh.find(t); return !x || (x.state === 'closed') !== d; });
    log(a === v && !bad.length, msg + (a === v ? '' : '\n  here  ' + a + '\n  there ' + v) + (bad.length ? ' (done differs: ' + bad.map(x => x[0]).join(', ') + ')' : ''));
  };
  const node = t => page.evaluate(t => { let r = null; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r && JSON.parse(JSON.stringify(r)); }, t);

  // ---- link the sample tree, with a branch deeper than GitHub allows ----
  await page.click('#sendBtn');
  await page.click('#s-sauto');                                  // syncs only when the test asks
  await page.click('#s-ghrepos');
  log(/Paste your GitHub personal access token first/.test(await status()) && !gh.calls.length, 'nothing without a token');
  await page.fill('#s-ghtok', 'not a token!'); await page.click('#s-ghrepos');
  log(/starts with github_pat_/.test(await status()) && !gh.calls.length, 'a token of the wrong shape is refused');
  await change((d, find) => {
    let n = find('Assembly');
    for (let i = 1; i <= 7; i++) { const k = { id: 'deep' + i, text: 'Step ' + i, done: false, collapsed: false, children: [] }; n.children.push(k); n = k; }
    Object.assign(find('Delivery'), { due: '2026-06-01', tags: ['launch', 'Q3'], note: 'Ship **it**', rep: 'w', prio: 3 });
  });
  await page.fill('#s-ghtok', TOKEN);
  await page.click('#s-ghrepos'); await waitStatus(/^(Choose|This token|Could not)/);
  const repos = await page.$$eval('#s-ghrepo option', o => o.map(x => x.value));
  log(JSON.stringify(repos) === '["me/plans","me/site"]', 'the repositories with issues, not archived (' + repos.join(', ') + ')');
  await page.click('#s-ghlink'); await waitStatus(/^(Synced|Could not|GitHub|Paste)/);
  log(/^Synced with GitHub: the issue "Process: product development" in me\/plans/.test(await status()), 'status: ' + await status());
  const R = gh.find('Process: product development');
  log(!!R && R.repo === 'me/plans' && !R.parent, 'an issue named after the branch, in the chosen repository');
  await same('its children are sub-issues, nested in order, done ones closed; below the eighth level, they join their ancestor there', 'Process: product development', R);
  const dl = gh.find('Delivery');
  log(dl.body === 'Ship **it**' && JSON.stringify(dl.labels.sort()) === '["launch","q3"]' && gh.repos.get('me/plans').labels.length === 3,
    'body and labels are carried over (one made, one found whatever its case)');
  log(gh.find('Gather needs').state_reason === 'completed', 'done = closed as completed');
  const first = writes(gh.calls);
  log(first.length <= 3 * 25, 'one issue at a time (' + first.length + ' writes)');
  let calls = await syncNow();
  log(writes(calls).length === 0, 'syncing again without changes writes nothing (' + calls.length + ' reads: the linked issue and each one with sub-issues)');
  const dn = await node('Delivery');
  log(JSON.stringify(dn.tags) === '["launch","Q3"]' && dn.due === '2026-06-01' && dn.rep === 'w' && dn.prio === 3, 'labels keep their case here; due date, repeat and priority stay here');

  // ---- changes made on GitHub come here ----
  gh.find('Requirements').title = 'Requirements (final)';
  Object.assign(gh.find('Prototype'), { state: 'closed', state_reason: 'completed' });
  const rl = gh.find('Release');
  gh.sub(rl, 'Press release', { body: 'Draft first\r\nthen polish', labels: ['Team work'] });
  gh.find('Documentation').deleted = true;
  const des = gh.find('Design'); R.kids = [des.id, ...R.kids.filter(k => k !== des.id)];   // to the top
  const tp = gh.find('Test plan'), tv = gh.find('Testing and validation');
  tv.kids = tv.kids.filter(k => k !== tp.id); tp.parent = rl.id; rl.kids.unshift(tp.id);   // to another issue, first
  Object.assign(gh.find('Execution and report'), { state: 'closed', state_reason: 'not_planned' });
  gh.sub(rl, 'Website copy', { repo: 'me/site' });               // a sub-issue from another repository
  R.title = 'Product development';
  calls = await syncNow();
  await same('renamed, closed, added, deleted, reordered and moved on GitHub: the tree follows', 'Product development', R);
  const prs = await node('Press release');
  log(prs && prs.note === 'Draft first\nthen polish' && JSON.stringify(prs.tags) === '["Team-work"]', 'a new sub-issue with its body and a label with a space');
  log((await node('Execution and report')).done && !!(await node('Website copy')), 'closed as not planned counts as done; a sub-issue from another repository of the owner is synced');
  const back = writes(calls);
  const ticked = ['Order components', 'Assembly', 'Step 1', 'Step 2', 'Step 3', 'Step 4', 'Step 5', 'Step 6', 'Step 7', 'Testing and validation'];
  log(back.length === ticked.length && ticked.every(t => gh.find(t).state === 'closed'),
    'the only writes back: closing an issue there closes its sub-issues here, and those go there too; so does a parent whose last open sub-issue left (' + back.length + ': ' + back.join(' | ') + ')');
  calls = await syncNow();
  log(writes(calls).length === 0, 'and nothing goes back and forth');

  // ---- changes made here go there ----
  await change((d, find) => {
    const root = find('Product development');
    find('Press release').done = true;
    find('Prototype').text = 'Prototype v2';
    find('Delivery').tags = ['launch'];
    find('Delivery').note = '';
    const wc = find('Website copy'); wc.text = 'Website copy v2';
    wc.children.push({ id: 'new0', text: 'Hero text', done: false, collapsed: false, children: [] });
    root.children.push({ id: 'new1', text: 'Marketing', done: false, collapsed: false, tags: ['Q3', 'promo'], children: [{ id: 'new2', text: 'Press kit', done: false, collapsed: false, children: [{ id: 'new3', text: 'Photos', done: true, collapsed: false, children: [] }] }] });
    const ex = find('Execution and report'); find('Testing and validation').children = find('Testing and validation').children.filter(k => k !== ex); root.children.splice(1, 0, ex);   // a sub-issue out
    const rq = find('Requirements (final)'); root.children = root.children.filter(k => k !== rq); find('Design').children.push(rq);                                                 // and one in
    find('Release').children = find('Release').children.filter(k => k.text !== 'Delivery');
    root.children.reverse();
  });
  const exId = gh.find('Execution and report').id, rqId = gh.find('Requirements (final)').id;
  calls = await syncNow();
  await same('done, renamed, added, deleted, moved and reordered here: GitHub follows', 'Product development', R);
  const mk = gh.find('Marketing'), dl2 = gh.byId(dl.id);
  log(JSON.stringify(mk.labels.sort()) === '["promo","q3"]' && gh.find('Photos').state === 'closed' && gh.find('Press release').state === 'closed' && gh.find('Prototype v2').parent === R.id,
    'labels and done states are sent');
  log(gh.byId(exId).parent === R.id && gh.byId(rqId).parent === gh.find('Design').id, 'a sub-issue moved out and one moved in stay the same GitHub issues');
  log(!dl2.parent && dl2.state === 'closed' && dl2.state_reason === 'not_planned' && !dl2.deleted, 'a deleted node leaves the tree there and is closed as not planned');
  log(gh.find('Website copy v2').repo === 'me/site' && gh.find('Hero text').repo === 'me/site', 'an issue of another repository is changed there, and a new sub-issue goes to the repository of its parent');
  calls = await syncNow();
  log(writes(calls).length === 0, 'and the next sync has nothing to do (' + writes(calls).join(' | ') + ')');

  // ---- both sides at once ----
  Object.assign(gh.find('Photos'), { state: 'open', state_reason: 'reopened' });
  gh.sub(R, 'Added there');
  gh.find('Marketing').title = 'Marketing (there)';
  await change((d, find) => { find('Marketing').text = 'Marketing (here)'; find('Release').children.push({ id: 'new4', text: 'Added here', done: false, collapsed: false, children: [] }); });
  await syncNow();
  await same('changes on both sides at once are merged (this app wins on the same issue)', 'Product development', R);
  log(!(await node('Photos')).done && !!(await node('Added there')) && !!(await node('Marketing (here)')), 'what changed only there is kept');
  const mh = gh.find('Marketing (here)'), kit = gh.find('Press kit'), ph = gh.find('Photos');
  await change((d, find) => { const root = find('Product development'), m = find('Marketing (here)'), ph = find('Photos'); find('Press kit').children = []; root.children = root.children.filter(k => k !== m); root.children.unshift(ph); });
  await syncNow();
  await same('a branch deleted here while one of its nodes moved out', 'Product development', R);
  log([mh, kit].every(x => x.state_reason === 'not_planned') && kit.parent === mh.id && ph.state === 'open' && ph.parent === R.id,
    'the deleted issue is closed as not planned with the open ones under it; the one moved out stays open');

  // ---- a refused token, a rate limit, a repository the token may not change ----
  gh.token = 'other';
  await syncNow();
  log(/GitHub did not accept the token/.test(await page.textContent('#s-links')), 'a token GitHub refuses is shown on the synced branch');
  gh.token = TOKEN; gh.busy = 1;
  gh.sub(R, 'Server move');
  await syncNow();
  log(!!(await node('Server move')), 'GitHub asking to slow down: the sync waits and goes on');
  gh.forbid.add('me/plans');
  await change((d, find) => { find('Server move').done = true; });
  await syncNow();
  log(/may not do that/.test(await page.textContent('#s-links')) && gh.find('Server move').state === 'open', 'a token without write access is shown on the synced branch');
  gh.forbid.clear();
  await syncNow();
  log(gh.find('Server move').state === 'closed', 'and the change goes once it has it');

  // ---- import an issue ----
  const H = gh.issue('me/site', 'Home'), k = gh.sub(H, 'Kitchen');
  gh.sub(gh.sub(k, 'Paint', { state: 'closed', state_reason: 'completed' }), 'Buy paint'); gh.sub(H, 'Garden', { labels: [] });
  gh.issue('me/site', 'Lonely issue'); gh.issue('me/site', 'A pull request', { pr: true });
  await page.selectOption('#s-ghrepo', 'me/site');
  await page.click('#s-ghimport'); await waitStatus(/^(Choose|No other|Could not)/);
  const opts = await page.$$eval('#s-ghissue option', o => o.map(x => x.textContent));
  log(JSON.stringify(opts) === '["#4 Kitchen (1 sub-issue)","#3 Home (2 sub-issues)","#1 Website copy v2 (1 sub-issue)","#8 Lonely issue","#7 Garden","#6 Buy paint","#2 Hero text"]',
    'the open issues to import, those with sub-issues first, without pull requests (' + opts.join(', ') + ')');
  await page.selectOption('#s-ghissue', 'me/site#3');
  await page.click('#s-ghdo'); await waitStatus(/^(Imported|Could not)/);
  log(/^Imported "Home": 4 sub-issues/.test(await status()), 'status: ' + await status());
  await same('the imported issue becomes a new tree, with its nested sub-issues', 'Home', H);
  await page.click('#s-ghrepos'); await waitStatus(/^(Choose|This token|Could not)/);
  log(await page.inputValue('#s-ghrepo') === 'me/site', 'the repository chosen last is chosen again');

  // ---- deleted there ----
  H.deleted = true;
  await syncNow();
  log(/stopped: the GitHub issue was deleted/.test(await page.textContent('#s-links')) && !!(await node('Kitchen')), 'a deleted issue stops its sync and keeps the tree here');

  await page.click('#s-ghforget');
  log(/removed from this browser/.test(await status()) && (await page.inputValue('#s-ghtok')) === '' && await page.isHidden('#s-ghpick'), 'Forget removes the token');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll GitHub checks passed');
  process.exit(failed ? 1 : 0);
})();
