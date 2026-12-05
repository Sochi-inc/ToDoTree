// Self-hosting test: the site built by tools/build.js works under a sub-path (as on GitHub Pages: /ToDoTree/), with the
// host's Google client ID, Microsoft application ID and Trello API key filled in, and tools/serve.js fills them in too.
const { launch } = require('./browser');
const { spawn, spawnSync } = require('child_process');
const http = require('http'), fs = require('fs'), os = require('os'), nodePath = require('path');
const root = nodePath.resolve(__dirname, '..');
const HOST_ID = '555-hosted.apps.googleusercontent.com', MS_ID = '11111111-2222-3333-4444-555555555555', TR_KEY = 'abcdef0123456789abcdef0123456789', DB_KEY = 'abcd1234efgh567';
const PORT = 5198, SERVE_PORT = 5195;   // the suites run side by side: 5196 is tests/webhook.js, 5197 tests/features.js, 5199 tests/folder-server.js

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const build = (out, id, ms = '', tk = '', dk = '') => spawnSync(process.execPath, [nodePath.join(root, 'tools', 'build.js'), out], { env: { ...process.env, GOOGLE_CLIENT_ID: id, MICROSOFT_CLIENT_ID: ms, TRELLO_API_KEY: tk, DROPBOX_APP_KEY: dk } });

const GIS_STUB = `
window.google = { accounts: { oauth2: {
  initTokenClient(cfg) {
    window.__gisClient = cfg.client_id;
    return { requestAccessToken() { setTimeout(() => cfg.error_callback({ type: 'popup_closed' }), 5); } };
  },
  revoke() {}
} } };`;

(async () => {
  // ---------- build ----------
  const out = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'tdt-site-'));
  let r = build(out, HOST_ID, MS_ID, TR_KEY, DB_KEY);
  const names = fs.readdirSync(out).sort();
  log(r.status === 0 && names.join(',') === '.nojekyll,about.html,icon.svg,index.html,manifest.webmanifest,pages.css,privacy.html,sw.js,terms.html', 'npm run build writes the whole site (' + names.join(', ') + ')');
  const html = fs.readFileSync(nodePath.join(out, 'index.html'), 'utf8');
  log(html.includes('<meta name="todotree-google-client-id" content="' + HOST_ID + '">'), 'the host\'s client ID is written into the page');
  log(html.includes('<meta name="todotree-microsoft-client-id" content="' + MS_ID + '">'), 'the host\'s Microsoft application ID is written into the page');
  log(html.includes('<meta name="todotree-trello-key" content="' + TR_KEY + '">'), 'the host\'s Trello API key is written into the page');
  log(html.includes('<meta name="todotree-dropbox-app-key" content="' + DB_KEY + '">'), 'the host\'s Dropbox app key is written into the page');
  const manifest = JSON.parse(fs.readFileSync(nodePath.join(out, 'manifest.webmanifest'), 'utf8'));
  log(manifest.start_url === './' && manifest.scope === './' && manifest.icons[0].src === 'icon.svg' && !/href="\//.test(html), 'every path is relative, so a sub-path works');
  r = build(fs.mkdtempSync(nodePath.join(os.tmpdir(), 'tdt-bad-')), 'not-a-client-id');
  log(r.status !== 0 && /not a valid OAuth client ID/.test(String(r.stderr)), 'an invalid client ID stops the build with a clear message');
  r = build(fs.mkdtempSync(nodePath.join(os.tmpdir(), 'tdt-badms-')), '', 'abc');
  log(r.status !== 0 && /MICROSOFT_CLIENT_ID is not a valid application ID/.test(String(r.stderr)), 'an invalid Microsoft application ID stops the build too');
  r = build(fs.mkdtempSync(nodePath.join(os.tmpdir(), 'tdt-badtr-')), '', '', 'xyz');
  log(r.status !== 0 && /TRELLO_API_KEY is not a valid Trello API key/.test(String(r.stderr)), 'so does an invalid Trello API key');
  r = build(fs.mkdtempSync(nodePath.join(os.tmpdir(), 'tdt-baddb-')), '', '', '', 'not a key!');
  log(r.status !== 0 && /DROPBOX_APP_KEY is not a valid Dropbox app key/.test(String(r.stderr)), 'and an invalid Dropbox app key');
  const plain = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'tdt-plain-'));
  build(plain, '');
  log(fs.readFileSync(nodePath.join(plain, 'index.html'), 'utf8').includes('<meta name="todotree-google-client-id" content="">'), 'without a client ID the field stays empty (users enter their own)');

  // ---------- the built site under /ToDoTree/ ----------
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.css': 'text/css' };
  const srv = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (!p.startsWith('/ToDoTree/')) { res.writeHead(404); return res.end(); }
    const f = nodePath.join(out, p.slice('/ToDoTree/'.length) || 'index.html');
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': types[nodePath.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
  }).listen(PORT);
  const browser = await launch();
  const errors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 800 } });
    await ctx.route('https://accounts.google.com/gsi/client', rt => rt.fulfill({ contentType: 'application/javascript', body: GIS_STUB }));
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    await page.goto('http://localhost:' + PORT + '/ToDoTree/');
    const sw = await page.evaluate(async () => { const reg = await navigator.serviceWorker.ready; return reg.scope; }).catch(e => 'error: ' + e.message);
    log(sw === 'http://localhost:' + PORT + '/ToDoTree/', 'the service worker works under the sub-path (' + sw + ')');
    const man = await page.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).ok);
    log(man, 'the manifest is found under the sub-path');

    await page.click('#saveBtn'); await page.click('#drive');
    log(!(await page.isVisible('#d-cid')) && (await page.textContent('#d-connect')) === 'Sign in with Google', 'Drive: no client ID to enter, just "Sign in with Google"');
    await page.click('#d-connect');
    await page.waitForFunction(() => window.__gisClient);
    log(await page.evaluate(() => window.__gisClient) === HOST_ID, 'Drive signs in with the host\'s client ID');
    await page.keyboard.press('Escape');
    await page.click('#sendBtn');
    log(!(await page.isVisible('#s-gcid')) && !(await page.isDisabled('#s-gtasks')), 'Send: no client ID to enter, the buttons are ready');
    log(!(await page.isVisible('#s-mcid')) && !(await page.isDisabled('#s-mlink')), 'Microsoft To Do: no application ID to enter either');
    log(!(await page.isVisible('#s-rkey')) && await page.isVisible('#s-rtok'), 'Trello: no API key to enter, only the token');
    await page.keyboard.press('Escape');
    await page.click('#saveBtn'); await page.click('#dropbox');
    log(!(await page.isVisible('#x-key')) && (await page.textContent('#x-connect')) === 'Sign in with Dropbox' && !(await page.isDisabled('#x-connect')), 'Dropbox: no app key to enter, just "Sign in with Dropbox"');
    await page.keyboard.press('Escape');

    // the about, privacy and terms pages: linked from the app, and every link between them works
    await page.click('#lookBtn');
    const links = await page.$$eval('#popfoot a', as => as.map(a => a.href));
    log(links.length === 3 && links.every(h => h.startsWith('http://localhost:' + PORT + '/ToDoTree/')) && /privacy\.html$/.test(links[1]) && await page.isVisible('#popfoot'), 'the Appearance menu links the about, privacy and terms pages next to the app');
    await page.keyboard.press('Escape');
    const pg = await ctx.newPage();
    for (const name of ['about.html', 'privacy.html', 'terms.html']) {
      const res = await pg.goto('http://localhost:' + PORT + '/ToDoTree/' + name);
      const hrefs = await pg.$$eval('a[href]:not([href^="http"]), link[href]', as => as.map(a => a.href));
      const broken = [];
      for (const h of hrefs) if ((await fetch(h)).status !== 200) broken.push(h);
      const css = await pg.evaluate(() => getComputedStyle(document.querySelector('main')).maxWidth);
      log(res.status() === 200 && !broken.length && css === '720px', name + ' is published, styled, and its links work' + (broken.length ? ' (broken: ' + broken.join(', ') + ')' : ''));
    }
    log(/Limited Use requirements/.test(await (await fetch('http://localhost:' + PORT + '/ToDoTree/privacy.html')).text()), 'the privacy policy has the Google API Services User Data Policy statement');
  } finally { srv.close(); }

  // ---------- npm start with GOOGLE_CLIENT_ID ----------
  const serve = spawn(process.execPath, [nodePath.join(root, 'tools', 'serve.js')], { env: { ...process.env, PORT: String(SERVE_PORT), GOOGLE_CLIENT_ID: HOST_ID, BACKUP_DIR: '' }, stdio: 'ignore' });
  try {
    let body = '';
    for (let i = 0; i < 300 && !body.includes('</html>'); i++) { try { body = await (await fetch('http://localhost:' + SERVE_PORT + '/')).text(); } catch (e) { await wait(100); } }   // up to 30 s on a busy machine
    log(body.includes('content="' + HOST_ID + '"') && body.includes('<link rel="manifest" href="manifest.webmanifest">'), 'npm start fills in GOOGLE_CLIENT_ID and the manifest link');
    const priv = await fetch('http://localhost:' + SERVE_PORT + '/privacy.html');
    log(priv.status === 200 && /text\/html/.test(priv.headers.get('content-type')), 'npm start serves the privacy policy too');
  } finally { serve.kill(); }
  const bad = spawnSync(process.execPath, [nodePath.join(root, 'tools', 'serve.js')], { env: { ...process.env, PORT: String(SERVE_PORT), GOOGLE_CLIENT_ID: 'oops' }, timeout: 5000 });
  log(bad.status === 1 && /not a valid OAuth client ID/.test(String(bad.stderr)), 'npm start refuses an invalid GOOGLE_CLIENT_ID');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll self-hosting checks passed');
  process.exit(failed ? 1 : 0);
})();
