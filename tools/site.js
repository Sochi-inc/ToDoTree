// What turns index.html into an installable web site: web app manifest, icon and service worker, generated here so
// index.html stays a single file. Used by tools/serve.js (npm start) and tools/build.js (npm run build, GitHub Pages).
// Every path is relative, so the site also works under a sub-path (https://you.github.io/ToDoTree/).
//
// It also writes the settings of whoever hosts the copy into the page: GOOGLE_CLIENT_ID, their Google OAuth client ID,
// so their users just press "Sign in with Google", MICROSOFT_CLIENT_ID, the application ID of their Microsoft app,
// for "Sign in with Microsoft", TRELLO_API_KEY, the API key of their Trello Power-Up, and DROPBOX_APP_KEY, the app key
// of their Dropbox app (see SELF-HOSTING.md). All four are public, not secrets.
//
// The pages in site/ (about, privacy policy, terms of use and their stylesheet) are published next to the app.
const fs = require('fs'), path = require('path');
const PAGES = { 'about.html': 'text/html; charset=utf-8', 'privacy.html': 'text/html; charset=utf-8', 'terms.html': 'text/html; charset=utf-8', 'pages.css': 'text/css; charset=utf-8' };
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#6366f1"/>' +
  '<g fill="none" stroke="#fff" stroke-width="28" stroke-linecap="round"><path d="M256 168v64M256 232c-80 0-112 40-112 88M256 232c80 0 112 40 112 88M256 232v88"/></g>' +
  '<g fill="#fff"><rect x="186" y="96" width="140" height="84" rx="40"/><rect x="84" y="316" width="120" height="76" rx="36"/>' +
  '<rect x="196" y="316" width="120" height="76" rx="36" opacity=".85"/><rect x="308" y="316" width="120" height="76" rx="36"/></g></svg>';
const MANIFEST = JSON.stringify({
  name: 'ToDoTree', short_name: 'ToDoTree', description: 'Process trees and to-do trees with draggable nodes',
  start_url: './', scope: './', display: 'standalone', background_color: '#f3f5fb', theme_color: '#6366f1',
  icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }]
});
// The page always comes from the network when it can, from the cache when it cannot
const SW = `// ToDoTree service worker: the page always comes from the network when it can, from the cache when it cannot
const CACHE = 'todotree-v1', BASE = new URL('./', self.location).pathname, CORE = [BASE, BASE + 'manifest.webmanifest', BASE + 'icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(BASE) || u.pathname.startsWith(BASE + 'backup')) return;
  const key = u.pathname === BASE + 'index.html' ? BASE : u.pathname;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
    return r;
  }).catch(() => caches.match(key).then(r => r || caches.match(BASE))));
});
`;
const HEAD_LINKS = '<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon.svg" type="image/svg+xml">';

const validClientId = s => /^[\w.-]+\.apps\.googleusercontent\.com$/.test(s);
const validMsClientId = s => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const validTrelloKey = s => /^[0-9a-f]{32}$/i.test(s);
const validDropboxKey = s => /^[a-z0-9]{8,32}$/i.test(s);
const fill = (html, name, v) => {
  const meta = '<meta name="' + name + '" content="">';
  if (v && !html.includes(meta)) throw new Error('index.html has no ' + meta + ' to fill in');
  return v ? html.replace(meta, meta.replace('content=""', 'content="' + v + '"')) : html;
};

// index.html as served: installable, with the host's settings filled in
function page(html, env = process.env) {
  const id = String(env.GOOGLE_CLIENT_ID || '').trim(), ms = String(env.MICROSOFT_CLIENT_ID || '').trim(), tk = String(env.TRELLO_API_KEY || '').trim(), dk = String(env.DROPBOX_APP_KEY || '').trim();
  if (id && !validClientId(id)) throw new Error('GOOGLE_CLIENT_ID is not a valid OAuth client ID (it ends with .apps.googleusercontent.com)');
  if (ms && !validMsClientId(ms)) throw new Error('MICROSOFT_CLIENT_ID is not a valid application ID (it looks like 12345678-abcd-…, 36 characters)');
  if (tk && !validTrelloKey(tk)) throw new Error('TRELLO_API_KEY is not a valid Trello API key (32 letters and digits)');
  if (dk && !validDropboxKey(dk)) throw new Error('DROPBOX_APP_KEY is not a valid Dropbox app key (letters and digits, from the App Console)');
  return fill(fill(fill(fill(html, 'todotree-google-client-id', id), 'todotree-microsoft-client-id', ms), 'todotree-trello-key', tk), 'todotree-dropbox-app-key', dk).replace('</head>', HEAD_LINKS + '</head>');
}

// Every file of the site: name -> [content type, body]
const files = (html, env) => ({
  'index.html': ['text/html; charset=utf-8', page(html, env)],
  'manifest.webmanifest': ['application/manifest+json', MANIFEST],
  'sw.js': ['text/javascript; charset=utf-8', SW],
  'icon.svg': ['image/svg+xml', ICON],
  ...Object.fromEntries(Object.entries(PAGES).map(([n, type]) => [n, [type, fs.readFileSync(path.join(__dirname, '..', 'site', n), 'utf8')]]))
});

module.exports = { files, page, validClientId, validMsClientId, validTrelloKey, validDropboxKey };
