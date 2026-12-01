// Runs scan, keys and report against test/fixture.html and checks the known faults are found.
// node selftest.mjs [--out DIR]   (default: a temp folder, kept so you can open its report)
import http from 'node:http';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile); // async: the fixture server lives in this process and must keep answering
import { parseArgs } from './lib.mjs';

const here = new URL('.', import.meta.url).pathname;
const html = readFileSync(`${here}../test/fixture.html`, 'utf8');
const fixed = html.replace('#b0b0b0', '#595959').replace('<img ', '<img alt="Grey placeholder block" ');
let fix = false; // flipped to serve the repaired page for the "after" scan
const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(fix ? fixed : html); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
const out = parseArgs().out || mkdtempSync(`${tmpdir()}/a11y-selftest-`);
const run = async (script, ...rest) => (await exec('node', [`${here}${script}.mjs`, '--base', base, '--pages', '/', '--out', out, ...rest])).stdout;

try {
  console.log(await run('scan', '--label', 'before'));
  const keysOut = await run('keys', '--label', 'before');
  console.log(keysOut);
  fix = true;
  console.log(await run('scan', '--label', 'after'));
  console.log((await exec('node', [`${here}report.mjs`, '--out', out])).stdout);

  const scan = JSON.parse(readFileSync(`${out}/before/scan.json`, 'utf8'));
  const ids = scan.results.flatMap((r) => r.violations.map((v) => v.id));
  assert.ok(ids.includes('color-contrast'), 'contrast fault found');
  assert.ok(ids.includes('image-alt'), 'missing-alt fault found');
  const keys = JSON.parse(readFileSync(`${out}/before/keys.json`, 'utf8')).results;
  const k = (n) => keys.find((x) => x.opener === n);
  assert.ok(k('Menu')?.kind === 'modal' && !k('Menu').trapped, 'keyboard trap failure found on the broken menu');
  const f = k('Filters');
  assert.ok(f?.kind === 'modal' && f.trapped && f.closesOnEscape && f.focusReturns, 'correct off-screen drawer passes');
  assert.equal(k('Details')?.kind, 'disclosure', 'accordion is a disclosure, not a failure');
  assert.ok(!k('Brand'), 'accordion inside the closed drawer is not an opener');
  assert.ok(!keys.some((x) => x.kind === 'disclosure' && !x.trapped && x.escapedAt), 'disclosures never fail');
  const after = JSON.parse(readFileSync(`${out}/after/scan.json`, 'utf8'));
  assert.equal(after.results.reduce((s, r) => s + r.count, 0), 0, 'fixed page has 0 faults');
  assert.ok(existsSync(`${out}/report/index.html`), 'report written');
  const report = readFileSync(`${out}/report/index.html`, 'utf8');
  for (const word of ['Colour contrast', 'Image without alt text', 'Menu', 'no trap needed']) assert.ok(report.includes(word), `report mentions "${word}"`);
  console.log(`\nSELFTEST PASSED. Report: ${out}/report/index.html`);
} catch (e) {
  console.error('\nSELFTEST FAILED:', e.message);
  process.exitCode = 1;
} finally {
  server.close();
}
