// Runs the test suites side by side (each one in its own process and browser) and prints each one's output when it ends.
//   node tests/all.js                      every suite
//   node tests/all.js run features fuzz    only these
//   TEST_JOBS=1 node tests/all.js          one at a time (default: as many as the CPU cores, at least 2)
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');

const ALL = ['features', 'run', 'drive', 'dropbox', 'send', 'gtasks', 'mstodo', 'trello', 'asana', 'linear', 'github', 'jira', 'vault', 'todoist', 'notion', 'webhook', 'things', 'fonts', 'mobile', 'a11y', 'site', 'fuzz', 'folder', 'folder-server'];   // longest first
const suites = process.argv.slice(2).length ? process.argv.slice(2) : ALL;
const jobs = Math.max(1, Number(process.env.TEST_JOBS) || Math.max(2, os.cpus().length));

const runOne = name => new Promise(done => {
  const start = Date.now(), out = [];
  const p = spawn(process.execPath, [path.join(__dirname, name + '.js')], { env: process.env });
  p.stdout.on('data', d => out.push(d)); p.stderr.on('data', d => out.push(d));
  p.on('close', code => {
    const secs = ((Date.now() - start) / 1000).toFixed(1);
    process.stdout.write('\n== ' + name + ' (' + secs + ' s)' + (code ? ' FAILED' : '') + '\n' + Buffer.concat(out).toString());
    done(code === 0);
  });
});

(async () => {
  const queue = [...suites], failed = [];
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    while (queue.length) { const name = queue.shift(); if (!(await runOne(name))) failed.push(name); }
  }));
  console.log('\n' + (failed.length ? 'FAILED: ' + failed.join(', ') : 'All suites passed (' + suites.join(', ') + ')'));
  process.exit(failed.length ? 1 : 0);
})();
