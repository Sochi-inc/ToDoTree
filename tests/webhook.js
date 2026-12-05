// Webhook test, from a file:// page (webhooks need no sign-in and no server). Three fake receivers (Playwright routes):
// one that allows calls from web pages (CORS), one that does not, and a Slack-like one.
const { launch, settle } = require('./browser');
const http = require('http'), nodePath = require('path');
const url = require('url').pathToFileURL(nodePath.resolve(__dirname, '..', 'index.html')).href;
// The receiver without CORS is a real local server: responses faked by Playwright routes skip the browser's CORS check
const CORS = 'https://hook.cors.test/catch/1', NOCORS = 'http://localhost:5196/catch/2', SLACK = 'https://hooks.slack.com/services/T0/B0/x';

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };

(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 800 }, reducedMotion: 'reduce' });
  const got = [];                                   // every POST received: { host, type, body }
  let status = 200;
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
  await ctx.route('https://hook.cors.test/**', r => {
    const q = r.request();
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    got.push({ host: 'cors', type: q.headers()['content-type'], body: q.postData() });
    return r.fulfill({ status, headers: cors, body: status === 200 ? 'ok' : 'nope' });
  });
  const noCors = r => {                             // answers, but never with CORS headers
    const q = r.request();
    if (q.method() !== 'OPTIONS') got.push({ host: new URL(q.url()).host, type: q.headers()['content-type'], body: q.postData(), method: q.method() });
    return r.fulfill({ status: 200, body: 'ok' });
  };
  const srv = http.createServer((req, res) => {
    let body = ''; req.on('data', c => { body += c; });
    req.on('end', () => {
      if (req.method !== 'OPTIONS') got.push({ host: 'nocors', type: req.headers['content-type'], body, method: req.method });
      res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok');
    });
  }).listen(5196);
  await ctx.route('https://hooks.slack.com/**', noCors);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|CORS policy|Access-Control-Allow-Origin/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url); await settle(page);

  const status_ = () => page.textContent('#s-status');
  const waitStatus = re => page.waitForFunction(r => new RegExp(r).test(document.querySelector('#s-status').textContent), re.source, { timeout: 5000 });
  const waitGot = (n, t = 4000) => page.waitForFunction(() => true).then(async () => { const end = Date.now() + t; while (got.length < n && Date.now() < end) await page.waitForTimeout(50); return got.length >= n; });
  const parse = g => (/json/.test(g.type || '') ? JSON.parse(g.body) : JSON.parse(new URLSearchParams(g.body).get('payload')));
  const sendHook = async u => { got.length = 0; await page.fill('#s-hook', u); await page.click('#s-hooksend'); await waitStatus(/^(Sent|Could not|Enter|Paste)/); };
  const nodeAt = t => page.evaluate(t => { const el = [...document.querySelectorAll('.node')].find(e => e.querySelector('.txt').textContent === t); const r = el.getBoundingClientRect(); return { x: r.x + r.width * 0.62, y: r.y + r.height * 0.4 }; }, t);
  const toggle = async t => {
    await page.mouse.click(650, 650); await page.waitForTimeout(100);       // empty canvas first: the toolbar of the selected node is gone
    const p = await nodeAt(t); await page.mouse.click(p.x, p.y); await page.keyboard.press('Space');
  };
  const flush = () => page.evaluate(() => window.__trees.save());

  await page.click('#sendBtn');
  log(!(await page.isDisabled('#s-hooksend')) && await page.isDisabled('#s-gtasks'), 'file:// page: the webhook works, Google needs a served page');
  await sendHook('ftp://example.com/x');
  log(/starts with https/.test(await status_()) && !got.length, 'a URL that is not https is refused');

  // ---- a service that allows calls from web pages ----
  await sendHook(CORS);
  let b = got[0] && parse(got[0]);
  log(got.length === 1 && /application\/json/.test(got[0].type), 'JSON post to a service that allows it');
  log(b && b.app === 'ToDoTree' && b.event === 'branch.sent' && b.branch.title === 'Process: product development' && b.branch.children.length === 5 &&
    b.branch.children[2].children[0].priority === 'High' && /^📋 Process: product development: 3 of 10 tasks done$/.test(b.text),
    'the body has the whole branch and a text line (' + (b && b.text) + ')');
  log(/^Sent to the webhook: "Process: product development" with 15 tasks/.test(await status_()), 'status: ' + await status_());
  log(await page.evaluate(() => JSON.parse(localStorage.getItem('trees:send')).hook.url) === CORS, 'the URL is remembered in this browser');

  status = 500; await sendHook(CORS); status = 200;
  log(/Could not send: the webhook answered 500/.test(await status_()), 'an error answer is reported');

  // ---- a service that does not allow calls from web pages ----
  await sendHook(NOCORS);
  // (with routes active Chromium skips the CORS preflight, so the JSON post reaches this server too; a normal browser
  // stops it at the preflight and only the form post arrives)
  const form = got.find(g => g.method === 'POST' && /x-www-form-urlencoded/.test(g.type));
  log(form && /x-www-form-urlencoded/.test(form.type) && parse(form).event === 'branch.sent' && new URLSearchParams(form.body).get('event') === 'branch.sent',
    'without CORS the same JSON goes as a form post (payload, event, text)');
  log(/as a form post/.test(await status_()), 'the status says the answer could not be read');

  // ---- Slack ----
  await sendHook(SLACK);
  const sl = got.find(g => g.method === 'POST'), slf = sl && new URLSearchParams(sl.body);
  log(sl && [...slf.keys()].join() === 'payload' && /^📋 /.test(JSON.parse(slf.get('payload')).text), 'Slack gets a form with only "payload", whose "text" is the message');

  // ---- events when tasks are done or reopened ----
  await page.fill('#s-hook', CORS); await page.dispatchEvent('#s-hook', 'change');
  await page.check('#s-hookauto');
  await page.keyboard.press('Escape');
  got.length = 0;
  await toggle('Test plan'); await flush(); await waitGot(1);
  b = got[0] && parse(got[0]);
  log(got.length === 1 && b.event === 'task.completed' && b.task.title === 'Test plan' && b.task.done === true &&
    b.text === '✅ Test plan (Process: product development › Testing and validation)', 'marking a task done sends task.completed (' + (b && b.text) + ')');
  got.length = 0;
  await toggle('Execution and report'); await flush(); await waitGot(2);
  log(got.length === 2 && got.map(parse).map(x => x.task.title).sort().join('|') === 'Execution and report|Testing and validation',
    'finishing the last task of a branch also announces the branch');
  got.length = 0;
  await toggle('Test plan'); await flush(); await waitGot(2);
  log(got.map(parse).every(x => x.event === 'task.reopened') && got.length === 2, 'reopening sends task.reopened (for the branch too)');

  got.length = 0;
  await page.evaluate(() => { const d = window.__trees.data; let k = 0; (function w(n) { if (!n.children.length && k < 12 && !n.done) { n.done = true; k++; } n.children.forEach(w); })(d.trees[0].root); window.__trees.render(); window.__trees.save(); });
  await waitGot(1); await page.waitForTimeout(300);
  b = got[0] && parse(got[0]);
  log(got.length === 1 && b.event === 'tasks.bulk' && b.tasks.length > 10, 'many changes at once make one tasks.bulk event (' + (b && b.tasks.length) + ' tasks)');

  // a repeating task: done moves its date to the next cycle and keeps it open
  await page.evaluate(() => { const d = window.__trees.data; (function w(n) { if (n.text === 'Delivery') { n.done = false; n.rep = 'w'; n.due = '2026-01-05'; } n.children.forEach(w); })(d.trees[0].root); window.__trees.render(); window.__trees.save(); });
  await page.waitForTimeout(300); got.length = 0;
  await toggle('Delivery'); await flush(); await waitGot(1);
  b = got[0] && parse(got[0]);
  log(b && b.event === 'task.completed' && b.task.title === 'Delivery' && b.task.nextDue > '2026-01-05' && / · next: /.test(b.text),
    'a repeating task done is announced, with its next date (' + (b && b.text) + ')');

  // undo is a change too: the opposite event goes out
  got.length = 0;
  await toggle('Documentation'); await flush(); await waitGot(1);
  const first = got[0] && parse(got[0]).event; got.length = 0;
  await page.keyboard.press('Control+z'); await flush(); await waitGot(1);
  b = got[0] && parse(got[0]);
  log(b && b.task.title === 'Documentation' && b.event !== first && /^task\./.test(b.event), 'undo is announced like any other change (' + first + ' then ' + (b && b.event) + ')');

  // ---- off, forget ----
  await page.click('#sendBtn'); await page.uncheck('#s-hookauto'); await page.keyboard.press('Escape');
  got.length = 0;
  await toggle('Assembly'); await flush(); await page.waitForTimeout(400);
  log(got.length === 0, 'with the option off nothing is sent by itself');
  await page.click('#sendBtn'); await page.click('#s-hookforget');
  log(await page.inputValue('#s-hook') === '' && await page.evaluate(() => JSON.parse(localStorage.getItem('trees:send')).hook.url) === '', 'Forget removes the URL');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close(); srv.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll webhook checks passed');
  process.exit(failed ? 1 : 0);
})();
