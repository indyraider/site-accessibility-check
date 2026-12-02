// Runs every test for one label, in order, with the same arguments, then prints the 55-criteria coverage line.
// node check.mjs --base URL --pages "/,/x" --label before --out DIR [--delay ms] [--best-practice] [--open "css"] [--quick]
// --quick skips the two slow tests (OCR for images of text, flash detection); those two criteria then become "Do by hand".
// A script that crashes does not stop the others; the exit code is non-zero if any crashed.
import { spawnSync } from 'node:child_process';
import { parseArgs } from './lib.mjs';
import { statuses, loadFacts, coverageLine } from './coverage.mjs';

const here = new URL('.', import.meta.url).pathname;
const failed = [];
for (const s of ['scan', 'keys', 'walk', 'layout', 'motion', 'site', 'interact', 'visual', 'flags']) {
  console.log(`\n== ${s} ==`);
  const r = spawnSync('node', [`${here}${s}.mjs`, ...process.argv.slice(2)], { stdio: 'inherit' });
  if (r.status !== 0) { failed.push(s); console.error(`${s} failed (exit ${r.status})`); if (r.status === 2) break; }
}
const a = parseArgs();
if (a.out) console.log(`\n${coverageLine(a.label || 'before', statuses(loadFacts(a.out, a.label || 'before')))}`);
if (failed.length) { console.error(`\nfailed: ${failed.join(', ')}`); process.exit(1); }
