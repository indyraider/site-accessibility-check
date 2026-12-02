// Runs check.mjs (scan, keys, walk, layout, motion) and report against test/fixture.html and checks the known faults are found.
// node selftest.mjs [--out DIR]   (default: a temp folder, kept so you can open its report)
import http from 'node:http';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseArgs } from './lib.mjs';
const exec = promisify(execFile); // async: the fixture server lives in this process and must keep answering

const here = new URL('.', import.meta.url).pathname;
const html = readFileSync(`${here}../test/fixture.html`, 'utf8');
const fixed = html.replace('#b0b0b0', '#595959').replace('<img ', '<img alt="Grey placeholder block" ')
  .replace('width: 16px; height: 16px;', 'width: 44px; height: 44px;').replace('outline: none;', '')
  .replace(/<div class="buy"([^>]*)>Buy<\/div>/, '<button type="button" class="buy"$1>Buy</button>')
  .replace('width: 600px;', 'max-width: 100%;').replace('height: 3.1em; overflow: hidden;', 'min-height: 3.1em;')
  .replace('animation: marq 6s linear infinite', 'animation: none');
let fix = false; // flipped to serve the repaired page for the "after" scan
const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(fix ? fixed : html); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
const out = parseArgs().out || mkdtempSync(`${tmpdir()}/a11y-selftest-`);
const run = async (script, ...rest) => (await exec('node', [`${here}${script}.mjs`, '--base', base, '--pages', '/', '--out', out, ...rest])).stdout;

try {
  console.log(await run('check', '--label', 'before'));
  
  fix = true;
  console.log(await run('check', '--label', 'after'));
  console.log((await exec('node', [`${here}report.mjs`, '--out', out])).stdout);

  const scan = JSON.parse(readFileSync(`${out}/before/scan.json`, 'utf8'));
  const ids = scan.results.flatMap((r) => r.violations.map((v) => v.id));
  assert.ok(ids.includes('color-contrast'), 'contrast fault found');
  assert.ok(ids.includes('image-alt'), 'missing-alt fault found');
  const found = (test, label) => JSON.parse(readFileSync(`${out}/${label}/${test}.json`, 'utf8')).results.flatMap((r) => r.findings.map((f) => `${f.id}:${f.text}`));
  const has = (test, id, text) => found(test, 'before').some((x) => x.startsWith(id + ':') && x.includes(text));
  assert.ok(JSON.parse(readFileSync(`${out}/before/scan.json`, 'utf8')).results.some((r) => r.violations.some((v) => v.id === 'target-size')), 'target-size fault found');
  assert.ok(has('walk', 'focus-visible', 'Save'), 'no focus indicator found on the Save button');
  assert.ok(has('walk', 'keyboard-unreachable', 'Buy'), 'unreachable clickable div found');
  assert.ok(has('layout', 'reflow', ''), 'reflow fault found');
  assert.ok(has('layout', 'text-spacing', 'Short note'), 'text-spacing clipping found');
  assert.ok(has('motion', 'moving-no-pause', ''), 'marquee without pause found');
  for (const t of ['walk', 'layout', 'motion']) assert.deepEqual(found(t, 'after'), [], `${t} is clean after the fix`);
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
  assert.ok(existsSync(`${out}/report/index.html`), 'report written');
  const report = readFileSync(`${out}/report/index.html`, 'utf8');
  for (const word of ['Colour contrast', 'Image without alt text', 'Menu', 'no trap needed', 'No visible focus indicator', 'Moving content with no pause button', 'Touch target too small', 'Checks only a person can do']) assert.ok(report.includes(word), `report mentions "${word}"`);
  console.log(`\nSELFTEST PASSED. Report: ${out}/report/index.html`);
} catch (e) {
  console.error('\nSELFTEST FAILED:', e.message);
  process.exitCode = 1;
} finally {
  server.close();
}
