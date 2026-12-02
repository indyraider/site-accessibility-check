// Turns the test results of one label into a status for each of the 55 criteria.
//   Pass            the automatic part found nothing (the row still lists what a person must do; Pass never means "meets the criterion")
//   Fail            at least one fault from a test
//   Look at these   the software found places a person must judge
//   Do by hand      no software check exists, or the check was skipped (--quick, one page, not run)
//   Not present     the criterion only applies when something exists, and the test found none (the row says what was looked for)
// node coverage.mjs --out DIR [--label before]   prints one coverage line per label
import { readFileSync, existsSync } from 'node:fs';
import { parseArgs } from './lib.mjs';
import { CRITERIA, AXE } from './criteria.mjs';

export const TEST_NAMES = ['scan', 'keys', 'walk', 'layout', 'motion', 'site', 'interact', 'visual', 'flags'];
export const STATUSES = ['Pass', 'Fail', 'Look at these', 'Do by hand', 'Not present'];

/** What one label's JSON files say: which tests ran, fault and flag counts per finding id, and the "what exists" counts. */
export function loadFacts(dir, label) {
  const f = { ran: new Set(), fail: {}, check: {}, info: {}, pages: 0 };
  const paths = new Set();
  for (const t of TEST_NAMES) {
    const file = `${dir}/${label}/${t}.json`;
    if (!existsSync(file)) continue;
    const j = JSON.parse(readFileSync(file, 'utf8'));
    f.ran.add(t);
    for (const r of j.results) {
      paths.add(r.path);
      for (const [k, v] of Object.entries(r.info || {})) if (typeof v === 'number') f.info[k] = (f.info[k] || 0) + v;
      if (t === 'scan') for (const v of r.violations) f.fail[v.id] = (f.fail[v.id] || 0) + v.count;
      else if (t === 'keys') { if (r.kind === 'modal' && !(r.trapped && r.closesOnEscape && r.focusReturns)) f.fail['keys-modal'] = (f.fail['keys-modal'] || 0) + 1; }
      else for (const x of r.findings) { const m = x.level === 'fail' ? f.fail : f.check; m[x.id] = (m[x.id] || 0) + 1; }
    }
  }
  f.pages = paths.size;
  if (f.info.ocr) f.ran.add('ocr');
  if (f.info.flash) f.ran.add('flash');
  if (f.pages >= 2) f.ran.add('pages2');
  return f;
}

const WHY = { ocr: 'skipped by --quick', flash: 'skipped by --quick', pages2: 'needs two or more pages and only one was scanned' };

/** One status per criterion: { c, status, detail }. */
export function statuses(f) {
  return CRITERIA.map((c) => {
    const ids = [...new Set([...c.ids, ...(AXE[c.id] || [])])];
    const sum = (m) => ids.reduce((s, i) => s + (m[i] || 0), 0);
    const need = [...new Set([...c.tests, ...(AXE[c.id] ? ['scan'] : []), ...c.needs])];
    const missing = need.filter((t) => !f.ran.has(t));
    const fails = sum(f.fail), checks = sum(f.check), out = (status, detail) => ({ c, status, detail });
    if (fails) return out('Fail', `${fails} fault${fails === 1 ? '' : 's'} found`);
    if (checks) return out('Look at these', `${checks} place${checks === 1 ? '' : 's'} for a person to judge`);
    if (missing.length) return out('Do by hand', missing.map((t) => WHY[t] || `the ${t} test did not run`).join('; '));
    if (c.present && !(f.info[c.present[0]] > 0)) return out('Not present', `Looked for ${c.present[1]} and found none`);
    if (c.hand) return out('Do by hand', 'no software check exists for this one');
    if (c.hook === 'forms' && f.info.formsNone > 0) return out('Do by hand', `${f.info.formsNone} form${f.info.formsNone === 1 ? '' : 's'} show errors only after submit, or have no field that can be checked without submitting`);
    return out('Pass', 'the automatic part found nothing');
  });
}

export const tally = (rows) => Object.fromEntries(STATUSES.map((s) => [s, rows.filter((r) => r.status === s).length]));
export const coverageLine = (label, rows) => `coverage ${label}: ${rows.length} criteria: ${STATUSES.map((s) => `${tally(rows)[s]} ${s}`).join(', ')}`;

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = parseArgs();
  if (!a.out) { console.error('usage: coverage.mjs --out DIR [--label before]'); process.exit(1); }
  for (const l of a.label ? [a.label] : ['before', 'after', 'live']) if (existsSync(`${a.out}/${l}`)) console.log(coverageLine(l, statuses(loadFacts(a.out, l))));
}
