// Checks a published copy of the app (GitHub Pages or any host) with a real browser:
//   LIVE_URL=https://<owner>.github.io/<repo>/ node tests/live.js
//   EXPECT=_site                     also wait until the host serves exactly the index.html built in that folder
// The Pages workflow runs it right after each deployment. It needs no credentials and changes nothing on the site.
const { launch, settle } = require('./browser');
const fs = require('fs'), nodePath = require('path');

const URL_ = String(process.env.LIVE_URL || '').replace(/\/?$/, '/');
if (!/^https?:\/\/.+\/$/.test(URL_)) { console.error('Set LIVE_URL to the address of the published copy'); process.exit(2); }
let failed = 0;
const log = (ok, msg) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const get = async (u, opt) => { const r = await fetch(u, { cache: 'no-store', ...opt }); return { status: r.status, type: r.headers.get('content-type') || '', body: await r.text() }; };

(async () => {
  // ---- the files, as the host serves them ----
  const want = process.env.EXPECT ? fs.readFileSync(nodePath.join(process.env.EXPECT, 'index.html'), 'utf8') : null;
  let page = { status: 0, body: '' };
  for (let i = 0; i < 40; i++) {                                 // a new deployment can take a minute to reach every edge
    try { page = await get(URL_ + '?v=' + Date.now()); } catch (e) { page = { status: 0, body: '' }; }
    if (page.status === 200 && (!want || page.body === want)) break;
    await wait(5000);
  }
  log(page.status === 200 && /text\/html/.test(page.type), 'the page is served (' + page.status + ', ' + page.type + ')');
  if (want) log(page.body === want, 'the host serves the page built from this commit');
  log(page.body.includes('<link rel="manifest" href="manifest.webmanifest">'), 'the page links its web app manifest');
  const meta = n => (new RegExp('<meta name="' + n + '" content="([^"]*)">').exec(page.body) || [])[1];
  for (const [n, v] of [['todotree-google-client-id', 'GOOGLE_CLIENT_ID'], ['todotree-microsoft-client-id', 'MICROSOFT_CLIENT_ID'], ['todotree-trello-key', 'TRELLO_API_KEY'], ['todotree-dropbox-app-key', 'DROPBOX_APP_KEY']]) {
    if (process.env[v] != null) log(meta(n) === String(process.env[v]).trim(), v + ' is in the page' + (process.env[v] ? '' : ' (empty: users enter their own)'));
  }
  for (const [f, type] of [['manifest.webmanifest', /json/], ['sw.js', /javascript/], ['icon.svg', /svg/]]) {
    const r = await get(URL_ + f);
    log(r.status === 200 && type.test(r.type), f + ' is served (' + r.status + ', ' + r.type + ')');
  }
  for (const f of ['about.html', 'privacy.html', 'terms.html']) {
    const r = await get(URL_ + f);
    log(r.status === 200 && /text\/html/.test(r.type) && r.body.includes('href="pages.css"'), f + ' is served (' + r.status + ')');
  }
  log(/Limited Use requirements/.test((await get(URL_ + 'privacy.html')).body), 'the privacy policy has the Google API Services User Data Policy statement');
  const man = JSON.parse((await get(URL_ + 'manifest.webmanifest')).body || '{}');
  log(man.start_url === './' && man.scope === './', 'the manifest works under the sub-path');

  // ---- the app in a browser ----
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await p.goto(URL_); await settle(p);
  log(await p.$$eval('.node', n => n.length) > 1, 'the app opens with the sample tree');
  log(await p.evaluate(() => location.protocol === 'https:' || location.hostname === 'localhost'), 'served over https: sign-ins can work here');
  const scope = await p.evaluate(async () => (await navigator.serviceWorker.ready).scope).catch(e => 'error: ' + e.message);
  log(scope === URL_, 'the service worker controls the copy (' + scope + ')');
  await p.keyboard.press('Escape');
  await p.click('#sendBtn');
  log(await p.isVisible('#snd') && !(await p.isDisabled('#s-gtasks')) && !(await p.isDisabled('#s-mlink')), 'the Send dialog opens, with the Google and Microsoft sign-ins available');
  await p.keyboard.press('Escape');
  await p.click('#saveBtn'); await p.click('#dropbox');
  log(!(await p.isDisabled('#x-connect')), 'the Dropbox dialog can sign in');
  await p.keyboard.press('Escape');
  await p.reload(); await settle(p);                             // now controlled by the service worker
  await ctx.setOffline(true);
  await p.reload().catch(() => {}); await settle(p).catch(() => {});
  log(await p.$$eval('.node', n => n.length).catch(() => 0) > 1, 'offline, the app still opens from its cached copy');
  await ctx.setOffline(false);
  log(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? '\n' + failed + ' FAILED' : '\nThe published copy at ' + URL_ + ' works');
  process.exit(failed ? 1 : 0);
})();
