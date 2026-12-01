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

// Waits until no animation is running (layout, view or zoom), so positions read afterwards are final
async function settle(page, timeout = 5000) {
  await page.waitForFunction(() => window.__trees && !window.__trees.busy, null, { timeout, polling: 'raf' });
}

module.exports = { launch, name, settle };
