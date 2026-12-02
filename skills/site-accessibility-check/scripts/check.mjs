// Runs scan, keys, walk, layout and motion for one label, in order, with the same arguments.
// node check.mjs --base URL --pages "/,/x" --label before --out DIR [--delay ms] [--best-practice] [--open "css"]
// A script that crashes does not stop the others; the exit code is non-zero if any crashed.
import { spawnSync } from 'node:child_process';

const here = new URL('.', import.meta.url).pathname;
const failed = [];
for (const s of ['scan', 'keys', 'walk', 'layout', 'motion']) {
  console.log(`\n== ${s} ==`);
  const r = spawnSync('node', [`${here}${s}.mjs`, ...process.argv.slice(2)], { stdio: 'inherit' });
  if (r.status !== 0) { failed.push(s); console.error(`${s} failed (exit ${r.status})`); if (r.status === 2) break; }
}
if (failed.length) { console.error(`\nfailed: ${failed.join(', ')}`); process.exit(1); }
