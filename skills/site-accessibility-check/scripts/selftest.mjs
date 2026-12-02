// Runs check.mjs (all nine tests) and report against test/fixture.html and checks the known faults are found, the fixed page is clean,
// nothing but GET reached the server, and the 55-criteria list is complete.
// node selftest.mjs [--out DIR]   (default: a temp folder, kept so you can open its report)
import http from 'node:http';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseArgs } from './lib.mjs';
import { CRITERIA } from './criteria.mjs';
import { loadFacts, statuses, tally } from './coverage.mjs';
const exec = promisify(execFile); // async: the fixture server lives in this process and must keep answering

const here = new URL('.', import.meta.url).pathname;
const html = readFileSync(`${here}../test/fixture.html`, 'utf8');
// The fixed page: remove every BAD block, unwrap every GOOD block, repair the rest. Every change is a string replacement.
const fixed = html.replace('#b0b0b0', '#595959').replace('<img ', '<img alt="Grey placeholder block" ')
  .replace('width: 16px; height: 16px;', 'width: 44px; height: 44px;').replace('outline: none;', '')
  .replace(/<div class="buy"([^>]*)>Buy<\/div>/, '<button type="button" class="buy"$1>Buy</button>')
  .replace('width: 600px;', 'max-width: 100%;').replace('height: 3.1em; overflow: hidden;', 'min-height: 3.1em;')
  .replace('animation: marq 6s linear infinite', 'animation: none')
  .replace(/<!--BAD-->[\s\S]*?<!--\/BAD-->/g, '').replace(/<!--GOOD([\s\S]*?)GOOD-->/g, '$1')
  .replace('--faint: #ddd', '--faint: #595959').replace('GOOD_TIP = false', 'GOOD_TIP = true')
  .replace(" MSG = 'Invalid', ARIA = false", " MSG = 'Enter an email address like name@example.com', ARIA = true")
  .replace('id="em" name="email"', 'id="em" aria-describedby="em-err" name="email"')
  .replace('autocomplete="off" onpaste="return false"', 'autocomplete="current-password"')
  .replace(` onchange="location.href='/two'"`, '').replace(` onchange="document.getElementById('signup').submit()"`, '')
  .replace('<div class="toast">', '<div class="toast" role="status">')
  .replace('flex-direction:row-reverse', 'flex-direction:row')
  .replace('Click the green button on the right to continue.', 'Choose Continue to carry on.')
  .replace('>Details</button>', '>Shipping details</button>')
  .replace('onfocus="window.open(\'/two\')"', '');
// A second page for the consistency tests: before, its menu and footer change order and one link is renamed; fixed, it matches the first.
const two = html.replace('<a class="nl" href="/">Home</a><a class="nl" href="/shop">Shop</a>', '<a class="nl" href="/shop">Store</a><a class="nl" href="/">Home</a>')
  .replace('<a class="nl" href="/contact">Contact us</a><a class="nl" href="/faq">FAQ</a>', '<a class="nl" href="/faq">FAQ</a><a class="nl" href="/contact">Contact us</a>');
let fix = false; // flipped to serve the repaired pages for the "after" scan
let nonGet = 0; // anything but GET or HEAD that reaches this server breaks the never-submit rule
const server = http.createServer((q, r) => {
  if (!['GET', 'HEAD'].includes(q.method)) nonGet++;
  r.setHeader('content-type', 'text/html');
  r.end(fix ? fixed : q.url.startsWith('/two') ? two : html);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
const out = parseArgs().out || mkdtempSync(`${tmpdir()}/a11y-selftest-`);
const run = async (script, ...rest) => (await exec('node', [`${here}${script}.mjs`, '--base', base, '--pages', '/,/two', '--out', out, ...rest])).stdout;

try {
  // The criteria list: exactly the 55 WCAG 2.2 Level A and AA success criteria (31 A and 24 AA; 4.1.1 was removed in 2.2).
  const A = '1.1.1 1.2.1 1.2.2 1.2.3 1.3.1 1.3.2 1.3.3 1.4.1 1.4.2 2.1.1 2.1.2 2.1.4 2.2.1 2.2.2 2.3.1 2.4.1 2.4.2 2.4.3 2.4.4 2.5.1 2.5.2 2.5.3 2.5.4 3.1.1 3.2.1 3.2.2 3.2.6 3.3.1 3.3.2 3.3.7 4.1.2'.split(' ');
  const AA = '1.2.4 1.2.5 1.3.4 1.3.5 1.4.3 1.4.4 1.4.5 1.4.10 1.4.11 1.4.12 1.4.13 2.4.5 2.4.6 2.4.7 2.4.11 2.5.7 2.5.8 3.1.2 3.2.3 3.2.4 3.3.3 3.3.4 3.3.8 4.1.3'.split(' ');
  assert.equal(CRITERIA.length, 55, 'criteria.mjs has 55 entries');
  assert.deepEqual(CRITERIA.filter((c) => c.level === 'A').map((c) => c.id).sort(), [...A].sort(), '31 Level A criteria match WCAG 2.2');
  assert.deepEqual(CRITERIA.filter((c) => c.level === 'AA').map((c) => c.id).sort(), [...AA].sort(), '24 Level AA criteria match WCAG 2.2');
  assert.ok(CRITERIA.every((c) => c.name && c.auto && c.manual && c.group), 'every criterion has a name, an automatic part and a manual step');

  console.log(await run('check', '--label', 'before'));
  fix = true;
  console.log(await run('check', '--label', 'after'));
  console.log((await exec('node', [`${here}report.mjs`, '--out', out])).stdout);

  const scan = JSON.parse(readFileSync(`${out}/before/scan.json`, 'utf8'));
  const ids = scan.results.flatMap((r) => r.violations.map((v) => v.id));
  assert.ok(ids.includes('color-contrast'), 'contrast fault found');
  assert.ok(ids.includes('image-alt'), 'missing-alt fault found');
  const found = (test, label) => JSON.parse(readFileSync(`${out}/${label}/${test}.json`, 'utf8')).results.flatMap((r) => r.findings.map((f) => `${f.id}:${f.text}:${f.note || ''}`));
  const has = (test, id, text = '') => found(test, 'before').some((x) => x.startsWith(id + ':') && x.includes(text));
  assert.ok(scan.results.some((r) => r.violations.some((v) => v.id === 'target-size')), 'target-size fault found');
  assert.ok(has('walk', 'focus-visible', 'Save'), 'no focus indicator found on the Save button');
  assert.ok(has('walk', 'keyboard-unreachable', 'Buy'), 'unreachable clickable div found');
  assert.ok(has('walk', 'keyboard-trap', 'Trap'), '2.1.2 keyboard trap found');
  assert.ok(has('walk', 'focus-context-change', 'Open on focus'), '3.2.1 focus that opens a window found');
  assert.ok(has('layout', 'reflow', ''), 'reflow fault found');
  assert.ok(has('layout', 'text-spacing', 'Short note'), 'text-spacing clipping found');
  assert.ok(has('motion', 'moving-no-pause', ''), 'marquee without pause found');
  assert.ok(has('motion', 'flash', ''), '2.3.1 flashing region found');
  assert.ok(has('interact', 'char-shortcut', 'key "k"'), '2.1.4 single-key shortcut found');
  assert.ok(has('interact', 'input-context-change', 'Sort by'), '3.2.2 select that loads another page found');
  assert.ok(has('interact', 'input-context-change', 'Order by'), '3.2.2 select that tries to send a form found');
  assert.ok(has('interact', 'hover-not-persistent', 'Help'), '1.4.13 tooltip that disappears under the pointer found');
  assert.ok(has('interact', 'hover-not-dismissible', 'Help'), '1.4.13 tooltip that ignores Escape found');
  assert.ok(has('interact', 'error-not-announced', 'Email'), '3.3.1 unannounced error found');
  assert.ok(has('interact', 'error-no-suggestion', 'Email'), '3.3.3 error with no suggestion found');
  assert.ok(has('visual', 'orientation-locked', 'overlay') || has('visual', 'orientation-locked', 'rotate'), '1.3.4 orientation overlay found');
  assert.ok(has('visual', 'nontext-contrast', 'boundary'), '1.4.11 faint field border found');
  assert.ok(has('visual', 'nontext-contrast', 'icon contrast'), '1.4.11 faint icon found');
  assert.ok(has('visual', 'nontext-contrast', 'focus outline'), '1.4.11 faint focus outline found');
  assert.ok(has('visual', 'image-of-text', 'SUMMER'), '1.4.5 image of text found by OCR');
  for (const id of ['media-video-captions', 'media-audio-transcript', 'media-video-no-description', 'reading-order', 'sensory-wording', 'few-ways', 'heading-empty', 'heading-duplicate', 'label-vague', 'gesture-handler', 'drag-handler', 'pointer-down-activation', 'motion-actuation', 'auth-captcha', 'auth-paste-blocked', 'auth-autocomplete-off', 'status-no-live']) assert.ok(has('flags', id), `flags finds ${id}`);
  for (const id of ['nav-inconsistent', 'inconsistent-identification', 'help-inconsistent']) assert.ok(has('site', id), `site finds ${id}`);
  for (const t of ['walk', 'layout', 'motion', 'interact', 'visual', 'flags', 'site']) assert.deepEqual(found(t, 'after'), [], `${t} is clean after the fix`);
  const keys = JSON.parse(readFileSync(`${out}/before/keys.json`, 'utf8')).results;
  const k = (n) => keys.find((x) => x.opener === n);
  assert.ok(k('Menu')?.kind === 'modal' && !k('Menu').trapped, 'keyboard trap failure found on the broken menu');
  const f = k('Filters');
  assert.ok(f?.kind === 'modal' && f.trapped && f.closesOnEscape && f.focusReturns, 'correct off-screen drawer passes');
  assert.equal(k('Details')?.kind, 'disclosure', 'accordion is a disclosure, not a failure');
  assert.ok(!k('Brand'), 'accordion inside the closed drawer is not an opener');
  assert.ok(!keys.some((x) => x.kind === 'disclosure' && !x.trapped && x.escapedAt), 'disclosures never fail');
  const after = JSON.parse(readFileSync(`${out}/after/scan.json`, 'utf8'));
  assert.equal(after.results.reduce((s, r) => s + r.count, 0), 0, 'fixed page has 0 scan faults');

  // Never submit: the tests that type and click tried to send something, every request was blocked, and the server saw only GET and HEAD.
  assert.equal(nonGet, 0, 'no POST, PUT, PATCH or DELETE reached the server');
  const inter = JSON.parse(readFileSync(`${out}/before/interact.json`, 'utf8')).requests;
  assert.ok(inter.attempted >= 1 && inter.completed === 0, `the guard blocked ${inter.attempted} attempted non-GET request(s) and none completed`);

  // Coverage: 55 rows that add up, with the fixture's known statuses.
  const cb = statuses(loadFacts(out, 'before')), ca = statuses(loadFacts(out, 'after'));
  for (const c of [cb, ca]) assert.equal(Object.values(tally(c)).reduce((x, y) => x + y, 0), 55, 'status counts add up to 55');
  const st = (rows, id) => rows.find((r) => r.c.id === id).status;
  assert.equal(st(cb, '2.1.2'), 'Fail'); assert.notEqual(st(ca, '2.1.2'), 'Fail');
  assert.equal(st(cb, '1.4.5'), 'Look at these'); assert.equal(st(cb, '3.3.4'), 'Do by hand'); assert.equal(st(ca, '3.3.8'), 'Pass');
  assert.ok(tally(cb).Fail > tally(ca).Fail + 8, 'far more criteria fail before than after');

  assert.ok(existsSync(`${out}/report/index.html`), 'report written');
  const report = readFileSync(`${out}/report/index.html`, 'utf8');
  for (const word of ['Colour contrast', 'Image without alt text', 'Menu', 'no trap needed', 'No visible focus indicator', 'Moving content with no pause button', 'Touch target too small', 'Checks only a person can do', 'Coverage of the 55 criteria', 'Keyboard trap', '4.1.3']) assert.ok(report.includes(word), `report mentions "${word}"`);
  assert.equal((report.match(/<tr id="c-/g) || []).length, 55, 'report table has 55 rows');
  // The report must pass the skill's own axe scan in dark and light, at 1440 and 390.
  const rep = http.createServer((q, r) => { const f = `${out}/report/${decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'index.html'}`; if (!existsSync(f) || !statSync(f).isFile()) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', f.endsWith('.png') ? 'image/png' : 'text/html'); r.end(readFileSync(f)); });
  await new Promise((ok) => rep.listen(0, '127.0.0.1', ok));
  for (const scheme of ['dark', 'light']) {
    await exec('node', [`${here}scan.mjs`, '--base', `http://127.0.0.1:${rep.address().port}`, '--pages', '/index.html', '--label', `report-${scheme}`, '--scheme', scheme, '--out', out]);
    const rs = JSON.parse(readFileSync(`${out}/report-${scheme}/scan.json`, 'utf8'));
    assert.equal(rs.results.length, 2, 'report scanned at two widths');
    assert.deepEqual(rs.results.flatMap((r) => r.violations.map((v) => `${r.width} ${v.id} ${v.nodes[0]?.target}`)), [], `the report has no axe violations in ${scheme}`);
  }
  rep.close();
  console.log(`\nSELFTEST PASSED. Report: ${out}/report/index.html`);
} catch (e) {
  console.error('\nSELFTEST FAILED:', e.message);
  process.exitCode = 1;
} finally {
  server.close();
}
