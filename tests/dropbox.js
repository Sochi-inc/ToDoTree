// Dropbox backup test. The Dropbox sign-in (authorize page and token endpoint, with PKCE and refresh tokens) and the
// file endpoints (upload, download, token revoke) are in-memory fakes (Playwright routes); the page is served from an
// https origin, as the sign-in needs, and opened once from file:// too.
const { launch } = require('./browser');
const crypto = require('crypto');
const fs = require('fs'), nodePath = require('path');
const html = fs.readFileSync(nodePath.resolve(__dirname, '..', 'index.html'), 'utf8');
const FILE = 'file://' + nodePath.resolve(__dirname, '..', 'index.html');
const ORIGIN = 'https://todotree.test', APP_KEY = 'abcd1234efgh567';

let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
const b64url = b => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function fakeDropbox() {
  const st = { codes: new Map(), access: '', refresh: '', n: 1, grants: [], authorizes: 0, files: new Map(), uploads: [], revoked: 0, deny: false };
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Dropbox-API-Result' };
  const json = (route, o, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(o) });
  st.authorize = route => {
    const q = new URL(route.request().url()).searchParams;
    st.authorizes++;
    const ok = q.get('client_id') === APP_KEY && q.get('response_type') === 'code' && q.get('code_challenge_method') === 'S256' &&
      q.get('token_access_type') === 'offline' && q.get('redirect_uri') === ORIGIN + '/';
    const back = new URL(q.get('redirect_uri') || ORIGIN + '/');
    back.searchParams.set('state', q.get('state') || '');
    if (!ok || st.deny) { back.searchParams.set('error', st.deny ? 'access_denied' : 'invalid_request'); back.searchParams.set('error_description', st.deny ? 'The+user+chose+not+to+give+your+app+access' : 'bad+request'); }
    else { const code = 'code-' + st.n++; st.codes.set(code, q.get('code_challenge')); back.searchParams.set('code', code); }
    return route.fulfill({ contentType: 'text/html', body: '<p>Dropbox…</p><script>setTimeout(() => location.replace(' + JSON.stringify(back.href) + '), 30)</script>' });
  };
  st.token = route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...cors, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'Content-Type' } });
    const f = new URLSearchParams(req.postData() || ''), bad = d => json(route, { error: 'invalid_grant', error_description: d }, 400);
    st.grants.push(f.get('grant_type'));
    if (f.get('client_id') !== APP_KEY || f.has('client_secret')) return bad('wrong client');
    st.access = 'sl.acc-' + st.n++;
    if (f.get('grant_type') === 'authorization_code') {
      const ch = st.codes.get(f.get('code')); st.codes.delete(f.get('code'));
      if (!ch || b64url(crypto.createHash('sha256').update(f.get('code_verifier') || '').digest()) !== ch || f.get('redirect_uri') !== ORIGIN + '/') return bad('code_verifier does not match');
      st.refresh = 'ref-' + st.n++;
      return json(route, { access_token: st.access, token_type: 'bearer', expires_in: 14400, refresh_token: st.refresh, account_id: 'dbid:x' });
    }
    if (f.get('grant_type') !== 'refresh_token' || f.get('refresh_token') !== st.refresh) return bad('refresh token is invalid or revoked');
    return json(route, { access_token: st.access, token_type: 'bearer', expires_in: 14400 });   // a renewal: no new refresh token
  };
  st.api = route => {
    const req = route.request(), url = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...cors, 'access-control-allow-methods': 'GET,POST', 'access-control-allow-headers': 'Authorization,Content-Type,Dropbox-API-Arg' } });
    if (req.headers()['authorization'] !== 'Bearer ' + st.access) return json(route, { error_summary: 'expired_access_token/', error: { '.tag': 'expired_access_token' } }, 401);
    if (url.pathname === '/2/auth/token/revoke') { st.revoked++; st.access = ''; st.refresh = ''; return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: 'null' }); }
    const arg = JSON.parse(req.headers()['dropbox-api-arg'] || '{}');
    if (url.pathname === '/2/files/upload') {
      if (req.headers()['content-type'] !== 'application/octet-stream' || arg.mode !== 'overwrite') return json(route, { error_summary: 'bad upload' }, 400);
      st.files.set(arg.path, req.postData()); st.uploads.push(arg.path);
      return json(route, { name: arg.path.slice(1), path_display: arg.path, rev: 'r' + st.n++ });
    }
    if (url.pathname === '/2/files/download') {
      if (!st.files.has(arg.path)) return json(route, { error_summary: 'path/not_found/..', error: { '.tag': 'path', path: { '.tag': 'not_found' } } }, 409);
      return route.fulfill({ status: 200, headers: { ...cors, 'dropbox-api-result': JSON.stringify({ path_display: arg.path }) }, contentType: 'application/octet-stream', body: st.files.get(arg.path) });
    }
    return json(route, { error_summary: 'unknown' }, 404);
  };
  return st;
}

(async () => {
  const browser = await launch();
  const dbx = fakeDropbox();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { window.__DRIVE_DELAY_MS = 300; });
  await ctx.route(u => u.origin === ORIGIN, r => r.fulfill({ contentType: 'text/html', body: html }));
  await ctx.route('https://www.dropbox.com/oauth2/authorize**', dbx.authorize);
  await ctx.route('https://api.dropboxapi.com/oauth2/token', dbx.token);
  await ctx.route('https://api.dropboxapi.com/2/**', dbx.api);
  await ctx.route('https://content.dropboxapi.com/2/**', dbx.api);
  const errors = [], popups = [];
  ctx.on('page', p => popups.push(p));

  // ---- from file:// the dialog says why it cannot sign in ----
  const fp = await ctx.newPage();
  await fp.goto(FILE); await fp.waitForTimeout(300);
  await fp.click('#saveBtn'); await fp.click('#dropbox');
  log(/file:\/\//.test(await fp.textContent('#x-info')) && await fp.isDisabled('#x-connect'), 'file:// page: the dialog explains why, Connect is disabled');
  await fp.keyboard.press('Escape');
  log(await fp.isHidden('#dbxd'), 'Esc closes the dialog');
  await fp.close(); popups.length = 0;

  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => d.accept());                            // the "replace all your trees?" question of a restore
  await page.goto(ORIGIN + '/'); await page.waitForTimeout(400);
  const status = () => page.textContent('#x-status');
  const waitStatus = re => page.waitForFunction(r => new RegExp(r).test(document.querySelector('#x-status').textContent), re.source, { timeout: 10000 });
  const stored = () => JSON.parse(dbx.files.get('/todotree-backup.json') || 'null');
  const change = fn => page.evaluate(`(() => { const d = window.__trees.data, find = t => { let r = null; for (const tr of d.trees) (function w(n) { if (n.text === t) r = n; n.children.forEach(w); })(tr.root); return r; }; (${fn})(d, find); window.__trees.render(); window.__trees.save(); })()`);
  const has = t => page.evaluate(t => { let r = false; for (const tr of window.__trees.data.trees) (function w(n) { if (n.text === t) r = true; n.children.forEach(w); })(tr.root); return r; }, t);

  // ---- connect ----
  await page.click('#saveBtn'); await page.click('#dropbox');
  log(await page.isVisible('#x-key') && (await page.textContent('#x-redir')) === ORIGIN + '/' && (await page.textContent('#x-connect')) === 'Connect',
    'without the host\'s app key the dialog asks for one and shows the redirect URI to register');
  log(await page.isDisabled('#x-now') && await page.isDisabled('#x-restore') && await page.isDisabled('#x-auto'), 'nothing to back up before connecting');
  await page.fill('#x-key', 'not a key!'); await page.click('#x-connect');
  log(/Enter the app key/.test(await status()) && !dbx.authorizes, 'an app key of the wrong shape is refused before any window opens');
  dbx.deny = true;
  await page.fill('#x-key', APP_KEY); await page.click('#x-connect');
  await waitStatus(/did not sign you in|closed/);
  log(/The user chose not to give your app access/.test(await status()) && !dbx.files.size, 'a refused sign-in is reported');
  dbx.deny = false; popups.length = 0;
  await page.click('#x-connect'); await waitStatus(/^(Backed up|Backup failed|Dropbox|The Dropbox)/);
  log(/^Backed up/.test(await status()), 'status: ' + await status());
  log(dbx.grants.join() === 'authorization_code' && popups.length === 1 && popups[0].isClosed(), 'signed in in a window that closed itself: a code checked against its PKCE challenge, no secret');
  const first = stored();
  log(first && first.app === 'trees' && first.trees.length > 0 && JSON.stringify(dbx.uploads) === '["/todotree-backup.json"]', 'the trees are uploaded as todotree-backup.json in the app folder');
  log(/\bok\b/.test(await page.getAttribute('#dropbox', 'class')) && /Backed up to Dropbox/.test(await page.getAttribute('#dropbox', 'title')), 'the toolbar button shows the backup is done');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('trees:dropbox')));
  log(saved.connected && saved.refresh && saved.appFor === APP_KEY, 'the sign-in is kept in this browser');

  // ---- automatic backups, also once the access token has run out ----
  await page.check('#x-auto');
  await page.keyboard.press('Escape');
  await change((d, find) => { find('Design').text = 'Design (auto)'; });
  await page.waitForFunction(() => /Backed up/.test(document.querySelector('#dropbox').title) && !/busy/.test(document.querySelector('#dropbox').className), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(800);
  log(JSON.stringify(stored()).includes('Design (auto)'), 'a change is backed up by itself a moment later');
  dbx.access = 'revoked-early';                                  // the access token stops working
  await change((d, find) => { find('Prototype').text = 'Prototype (renewed)'; });
  await page.waitForTimeout(1500);
  log(JSON.stringify(stored()).includes('Prototype (renewed)') && dbx.grants.slice(-1)[0] === 'refresh_token' && popups.length === 1,
    'a token that ran out is renewed with the refresh token, without a window');
  dbx.access = 'gone'; dbx.refresh = 'gone';                     // access withdrawn on dropbox.com
  await change((d, find) => { find('Release').text = 'Release (later)'; });
  await page.waitForTimeout(1500);
  log(/\bauth\b/.test(await page.getAttribute('#dropbox', 'class')) && !JSON.stringify(stored()).includes('Release (later)'), 'without access the button asks to sign in again');
  await page.click('#saveBtn'); await page.click('#dropbox');
  log(/Sign in to Dropbox again/.test(await status()) && (await page.textContent('#x-connect')) === 'Reconnect', 'and the dialog says so');
  await page.click('#x-connect'); await waitStatus(/^(Backed up|Backup failed)/);
  log(JSON.stringify(stored()).includes('Release (later)') && popups.length === 2, 'Reconnect signs in again and backs up what was waiting');

  // ---- restore ----
  const other = { app: 'trees', v: 1, exported: '2026-11-30T10:00:00.000Z', current: 'tz', trees: [{ id: 'tz', root: { id: 'rz', text: 'From Dropbox', done: false, collapsed: false, children: [{ id: 'kz', text: 'Restored child', done: false, collapsed: false, children: [] }] } }] };
  dbx.files.set('/todotree-backup.json', JSON.stringify(other));
  await page.click('#x-restore');
  await page.waitForFunction(() => document.querySelector('#dbxd').hidden, null, { timeout: 5000 });
  log(await has('From Dropbox') && await has('Restored child') && !(await has('Release (later)')), 'Restore replaces the trees with the backup on Dropbox, after asking');
  await page.keyboard.press('Control+z');
  log(await has('Release (later)') && !(await has('From Dropbox')), 'and Undo brings the trees back');
  dbx.files.clear();
  await page.click('#saveBtn'); await page.click('#dropbox'); await page.click('#x-restore');
  await waitStatus(/no backup|failed/);
  log(/There is no backup on Dropbox yet/.test(await status()), 'without a backup Restore says so');

  // ---- disconnect ----
  await page.click('#x-disconnect');
  await waitStatus(/Disconnected/).catch(() => {});                  // the revoke is a request: wait for it, not for a fixed time
  for (let i = 0; i < 50 && dbx.revoked < 1; i++) await page.waitForTimeout(100);
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('trees:dropbox')));
  log(/Disconnected/.test(await status()) && !after.connected && !after.refresh && !after.access && dbx.revoked === 1 && await page.isDisabled('#x-now'),
    'Disconnect revokes the token and forgets it; the backup stays in Dropbox');

  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nAll Dropbox checks passed');
  process.exit(failed ? 1 : 0);
})();
