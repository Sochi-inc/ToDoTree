// Picks the browser the tests run in: BROWSER=chromium (default), firefox or webkit.
// Chromium uses the installed Chrome when there is one (CHROME_PATH, or the "chrome" channel) and Playwright's own
// build otherwise, so the suites also run on machines without Chrome.
const pw = require('playwright');

const name = (process.env.BROWSER || 'chromium').toLowerCase();
if (!['chromium', 'firefox', 'webkit'].includes(name)) throw new Error('Unknown BROWSER "' + name + '" (use chromium, firefox or webkit)');

async function launch() {
  if (name !== 'chromium') return pw[name].launch();
  if (process.env.CHROME_PATH) return pw.chromium.launch({ executablePath: process.env.CHROME_PATH });
  try { return await pw.chromium.launch({ channel: 'chrome' }); } catch (e) { return pw.chromium.launch(); }
}

module.exports = { launch, name };
