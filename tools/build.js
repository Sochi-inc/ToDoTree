// Builds the site to publish (GitHub Pages or any static host): `npm run build` -> _site/
//   GOOGLE_CLIENT_ID=…apps.googleusercontent.com npm run build     with your Google sign-in (see SELF-HOSTING.md)
//   MICROSOFT_CLIENT_ID=… npm run build                            with your Microsoft sign-in (Microsoft To Do)
//   TRELLO_API_KEY=… npm run build                                 with your Trello API key (Trello)
//   DROPBOX_APP_KEY=… npm run build                                with your Dropbox app key (Dropbox backup)
//   node tools/build.js <folder>                                   another output folder
const fs = require('fs'), path = require('path');
const { files } = require('./site');

const out = path.resolve(process.argv[2] || path.join(__dirname, '..', '_site'));
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let all;
try { all = files(html, process.env); } catch (e) { console.error(e.message); process.exit(1); }   // e.g. an invalid GOOGLE_CLIENT_ID, MICROSOFT_CLIENT_ID, TRELLO_API_KEY or DROPBOX_APP_KEY
fs.mkdirSync(out, { recursive: true });
for (const [name, [, body]] of Object.entries(all)) fs.writeFileSync(path.join(out, name), body);
fs.writeFileSync(path.join(out, '.nojekyll'), '');          // GitHub Pages: publish the files as they are
console.log('Built ' + Object.keys(all).join(', ') + ' in ' + out +
  (process.env.GOOGLE_CLIENT_ID ? ' (Google sign-in: ' + process.env.GOOGLE_CLIENT_ID.trim() + ')' : ' (no Google client ID: users enter their own)') +
  (process.env.MICROSOFT_CLIENT_ID ? ' (Microsoft sign-in: ' + process.env.MICROSOFT_CLIENT_ID.trim() + ')' : '') +
  (process.env.TRELLO_API_KEY ? ' (Trello API key: ' + process.env.TRELLO_API_KEY.trim() + ')' : '') +
  (process.env.DROPBOX_APP_KEY ? ' (Dropbox app key: ' + process.env.DROPBOX_APP_KEY.trim() + ')' : ''));
