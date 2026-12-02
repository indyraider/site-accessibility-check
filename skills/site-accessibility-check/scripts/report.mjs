// Builds <out>/report/index.html (+ img/) from every label folder present (before, after, live).
// node report.mjs --out DIR
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { parseArgs, slug } from './lib.mjs';
import { RULES, CSS, JS, NOTE, TESTS } from './report-parts.mjs';
import { GROUPS, AXE } from './criteria.mjs';
import { TEST_NAMES, STATUSES, statuses, loadFacts, tally, coverageLine } from './coverage.mjs';

const a = parseArgs();
if (!a.out) { console.error('usage: report.mjs --out DIR'); process.exit(1); }
const dir = a.out;
const load = (l, f) => (existsSync(`${dir}/${l}/${f}`) ? JSON.parse(readFileSync(`${dir}/${l}/${f}`, 'utf8')) : null);
const labels = ['before', 'after', 'live'].filter((l) => TEST_NAMES.some((t) => load(l, t + '.json')));
if (!labels.length) { console.error(`no scan.json under ${dir}`); process.exit(1); }
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const word = { before: 'Before', after: 'After', live: 'Live' };
const first = labels[0], last = labels.at(-1);
const cov = Object.fromEntries(labels.map((l) => [l, statuses(loadFacts(dir, l))]));

// data[test][label] = results with a uniform `findings` list. Scan violations become one finding per node.
const data = {};
for (const [t] of TESTS) {
  data[t] = {};
  for (const l of labels) {
    const j = load(l, t + '.json');
    if (!j) continue;
    if (t === 'scan') j.results.forEach((r) => { r.checks = 0; r.findings = r.violations.flatMap((v) => v.nodes.map((n, i) => ({ id: v.id, level: 'fail', text: n.text || n.html, box: n.box, w: i ? 0 : v.count, v }))); });
    else j.results.forEach((r) => r.findings.forEach((f) => { f.w = 1; }));
    data[t][l] = j;
  }
}
const keys = Object.fromEntries(labels.map((l) => [l, load(l, 'keys.json')]).filter(([, v]) => v));
const keyFails = (l) => (keys[l]?.results || []).filter((k) => k.kind === 'modal' && !(k.trapped && k.closesOnEscape && k.focusReturns)).length;
const meta = (l) => TESTS.map(([t]) => data[t][l]).find(Boolean) || keys[l];
const rows = (t, l) => data[t][l]?.results || [];
const sum = (arr, k) => arr.reduce((s, r) => s + r[k], 0);
const total = (l) => TESTS.reduce((s, [t]) => s + sum(rows(t, l), 'count'), 0) + keyFails(l);
const checks = (l) => TESTS.reduce((s, [t]) => s + sum(rows(t, l), 'checks'), 0);
const pages = [...new Set(labels.flatMap((l) => TESTS.flatMap(([t]) => rows(t, l).map((r) => r.path))))];
const widths = [...new Set(labels.flatMap((l) => TESTS.flatMap(([t]) => rows(t, l).map((r) => r.width))))].sort((x, y) => y - x);
const scanWidths = [...new Set(labels.flatMap((l) => rows('scan', l).map((r) => r.width)))];
const info = (g) => RULES[g.id] || [g.v?.help || g.id, g.v?.description || '', ''];

// Groups: one per finding id.
const groups = new Map();
for (const [t] of TESTS) for (const l of labels) for (const r of rows(t, l)) for (const f of r.findings) {
  const g = groups.get(f.id) || { id: f.id, test: t, v: f.v, level: f.level, counts: {}, pages: new Set(), example: f };
  g.counts[l] = (g.counts[l] || 0) + f.w;
  g.pages.add(r.path);
  groups.set(f.id, g);
}

// Crops: same box from the first and last scan around the first fault of each result, every faulty element of that type outlined.
mkdirSync(`${dir}/report/img`, { recursive: true });
const browser = await chromium.launch();
const pg = await browser.newPage();
await pg.setContent('<canvas id=c></canvas>');
const b64Of = (f) => readFileSync(f).toString('base64');
const crop = async (file, box, out, marks, dashed) => {
  const url = await pg.evaluate(async ([b64, box, marks, dashed]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.getElementById('c'); c.width = box.w; c.height = box.h;
    const g = c.getContext('2d');
    g.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
    g.strokeStyle = '#e5484d'; g.lineWidth = 2; g.font = '600 12px system-ui,sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
    marks.forEach((m, i) => {
      g.setLineDash(dashed ? [6, 4] : []);
      g.strokeRect(m.x - box.x, m.y - box.y, m.w, m.h);
      g.setLineDash([]);
      const tx = Math.max(0, m.x - box.x), ty = Math.max(0, m.y - box.y - 16);
      g.fillStyle = '#e5484d'; g.fillRect(tx, ty, 18, 16);
      g.fillStyle = '#fff'; g.fillText(String(i + 1), tx + 9, ty + 8.5);
    });
    return c.toDataURL('image/png');
  }, [b64Of(file), box, marks, dashed]);
  writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
};
const pairs = [], seenFault = new Set(); // one close-up per kind of fault, so every test gets a picture
for (const [t] of TESTS) for (const r of rows(t, first)) for (const f0 of [...r.findings.filter((f) => f.box && f.level === 'fail'), ...r.findings.filter((f) => f.box && f.level !== 'fail')]) {
  const shot = `${dir}/${first}/${r.screenshot}`;
  if (pairs.length >= 24 || !existsSync(shot) || seenFault.has(f0.id)) continue;
  seenFault.add(f0.id);
  const lastR = rows(t, last).find((x) => x.path === r.path && x.width === r.width);
  const cw = r.width >= 1000 ? 1100 : r.width, ch = r.width >= 1000 ? 560 : 640;
  const dims = await pg.evaluate(async (b64) => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); return [i.width, i.height]; }, b64Of(shot));
  const box = { x: Math.max(0, f0.box.x - 160), y: Math.max(0, f0.box.y - 160), w: Math.min(cw, dims[0]), h: Math.min(ch, dims[1], Math.max(240, f0.box.y - Math.max(0, f0.box.y - 160) + f0.box.h + 160)) };
  box.x = Math.min(box.x, dims[0] - box.w); box.y = Math.min(box.y, dims[1] - box.h);
  const marks = r.findings.filter((f) => f.id === f0.id && f.box && f.box.x < box.x + box.w && f.box.x + f.box.w > box.x && f.box.y < box.y + box.h && f.box.y + f.box.h > box.y).map((f) => f.box);
  const name = `${t}-${r.width}-${slug(r.path)}-${f0.id}`;
  for (const l of new Set([first, last])) {
    const f = l === first ? shot : lastR && `${dir}/${l}/${lastR.screenshot}`;
    if (f && existsSync(f)) await crop(f, box, `${dir}/report/img/${l}-${name}.png`, marks, l !== first);
  }
  pairs.push({ path: r.path, width: r.width, name, fault: info(groups.get(f0.id))[0], marks: marks.length });
}
await browser.close();

const logo = readFileSync(new URL('../assets/tideswell-logo.svg', import.meta.url), 'utf8').replace('<svg ', '<svg class="logo" role="img" aria-label="Tideswell" height="20" ');
const site = meta(first).base;
const date = new Date(meta(last).date).toISOString().slice(0, 10);
const pill = (cls, icon, text) => `<span class="pill ${cls}"><span aria-hidden="true">${icon}</span> ${text}</span>`;
const tone = (n) => (n ? pill('bad', '&#10007;', n) : pill('ok', '&#10003;', 0));
const cellOf = (l, p, w) => {
  const rs = TESTS.flatMap(([t]) => rows(t, l).filter((r) => r.path === p && r.width === w));
  if (!rs.length) return '&ndash;';
  const c = sum(rs, 'checks');
  return tone(sum(rs, 'count')) + (c ? ` <span class="meta">+${c} to check</span>` : '');
};

const SIGN = { Pass: ['ok', '&#10003;'], Fail: ['bad', '&#10007;'], 'Look at these': ['warn', '!'], 'Do by hand': ['warn', '&#9998;'], 'Not present': ['na', '&ndash;'] };
const spill = (st) => pill(SIGN[st][0], SIGN[st][1], st);
const sectionOf = Object.fromEntries(TESTS.map(([t, n]) => [t, n]));
const covTable = `<div class="scroll" role="region" aria-label="Coverage of the 55 criteria" tabindex="0"><table class="cov"><caption class="sr">How many of the 55 criteria have each status</caption><thead><tr><th scope="col">Status</th>${labels.map((l) => `<th scope="col" class="n">${word[l]}</th>`).join('')}</tr></thead><tbody>${STATUSES.map((st) => `<tr><th scope="row">${spill(st)}</th>${labels.map((l) => `<td class="n">${tally(cov[l])[st]}</td>`).join('')}</tr>`).join('')}<tr><th scope="row">All criteria</th>${labels.map((l) => `<td class="n">${cov[l].length}</td>`).join('')}</tr></tbody></table></div>`;
const critRows = cov[last].map((row, i) => {
  const c = row.c;
  const ev = [...new Set([...(AXE[c.id] ? ['scan'] : []), ...c.tests])].map((t) => `<a href="#h-${t}">${esc(sectionOf[t] || 'Keyboard menus and dialogs')}</a>`);
  return `<tr id="c-${c.id}"><th scope="row">${c.id}</th><td>${esc(c.name)}<br><span class="meta">Evidence: ${ev.length ? ev.join(', ') : '<a href="#h-person">checks by hand</a>'}</span></td><td>${c.level}</td>${labels.map((l) => { const r = cov[l][i]; return `<td>${spill(r.status)}<br><span class="meta">${esc(r.detail)}</span></td>`; }).join('')}<td>${esc(c.auto)}</td><td>${esc(c.manual)}</td></tr>`;
}).join('');
const critTable = `<div class="scroll" role="region" aria-label="All 55 criteria" tabindex="0"><table class="crit"><caption class="sr">Every WCAG 2.2 Level A and AA success criterion, with its status for each scan</caption><thead><tr><th scope="col">No.</th><th scope="col">Criterion</th><th scope="col">Level</th>${labels.map((l) => `<th scope="col">${word[l]}</th>`).join('')}<th scope="col">What the software did</th><th scope="col">What a person must do</th></tr></thead><tbody>${critRows}</tbody></table></div>`;
const checklist = GROUPS.map(([key, title, intro]) => {
  const items = cov[last].filter((r) => r.c.group === key && r.status !== 'Not present');
  return items.length ? `<h3 class="group">${esc(title)}</h3><p class="meta">${esc(intro)}</p><ol class="steps">${items.map((r) => `<li><strong>${r.c.id}</strong> ${esc(r.c.manual)}</li>`).join('')}</ol>` : '';
}).join('');
const hero = labels.map((l, i) => `${i ? '<span class="arrow" aria-hidden="true">&rarr;</span>' : ''}<div class="stat ${l === first ? '' : 'later'}"><b>${total(l)}</b><span>faults, ${word[l].toLowerCase()}${checks(l) ? `<br>${checks(l)} to check by hand` : ''}</span></div>`).join('');
const byTest = `<div class="scroll" role="region" aria-label="Faults by test" tabindex="0"><table><caption class="sr">Faults for each test</caption><thead><tr><th scope="col">Test</th>${labels.map((l) => `<th scope="col" class="n">${word[l]}</th>`).join('')}</tr></thead><tbody>${[...TESTS.slice(0, 1), ['keys', 'Keyboard menus and dialogs'], ...TESTS.slice(1)].map(([t, name]) => `<tr><th scope="row">${name}</th>${labels.map((l) => `<td class="n">${t === 'keys' ? (keys[l] ? tone(keyFails(l)) : '&ndash;') : data[t][l] ? tone(sum(rows(t, l), 'count')) + (sum(rows(t, l), 'checks') ? ` <span class="meta">+${sum(rows(t, l), 'checks')} to check</span>` : '') : '&ndash;'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const score = `<table><caption class="sr">Fault count for each page and width</caption><thead><tr><th scope="col">Page</th><th scope="col">Width</th>${labels.map((l) => `<th scope="col" class="n">${word[l]}</th>`).join('')}</tr></thead><tbody>${pages.flatMap((p) => widths.map((w) => `<tr><th scope="row">${esc(p)}</th><td>${w}px</td>${labels.map((l) => `<td class="n">${cellOf(l, p, w)}</td>`).join('')}</tr>`)).join('')}</tbody></table>`;

const card = (g) => {
  const [name, why, fix] = info(g);
  const ex = g.example;
  const level = g.test === 'scan' ? pill(g.v.impact === 'critical' || g.v.impact === 'serious' ? 'bad' : 'warn', g.v.impact === 'minor' ? '!' : '&#10007;', esc(g.v.impact)) : g.level === 'check' ? pill('warn', '!', 'check by hand') : pill('bad', '&#10007;', 'fault');
  return `<article class="card"><h3>${esc(name)} ${level}</h3>
<p>${esc(why)}</p><p><strong>How to fix:</strong> ${RULES[g.id] ? esc(fix) : `<a href="${esc(g.v?.helpUrl)}">Read how to fix this (Deque)</a>`}</p>
<p class="meta">${labels.map((l) => `${word[l]}: ${g.counts[l] || 0}`).join(' &middot; ')} &middot; Pages: ${[...g.pages].map(esc).join(', ')}</p>
${ex ? `<p class="meta">Example: <code>${esc(ex.text || ex.html)}</code>${ex.note ? ` (${esc(ex.note)})` : ''}</p>` : ''}</article>`;
};
const section = (t, name, blurb) => {
  const gs = [...groups.values()].filter((g) => g.test === t).sort((x, y) => (x.level === 'check') - (y.level === 'check') || (y.counts[first] || 0) - (x.counts[first] || 0));
  const ran = labels.some((l) => data[t][l]);
  const moving = t === 'motion' ? labels.filter((l) => data.motion[l]).map((l) => { const items = rows('motion', l).flatMap((r) => r.items.map((i) => `<li>${esc(i.text)} (${esc(i.kind)}): ${i.control ? 'pause control found, "' + esc(i.control) + '"' : 'no pause control'}; ${i.stopsWithReducedMotion ? 'stops' : 'does not stop'} with reduced motion</li>`)); return items.length ? `<h3>Moving items, ${word[l].toLowerCase()}</h3><ul class="moving">${items.join('')}</ul>` : ''; }).join('') : '';
  return `<section aria-labelledby="h-${t}"><h2 id="h-${t}">${name}</h2><p class="meta">${blurb}</p>${!ran ? '<p>This test was not run.</p>' : gs.length ? gs.map(card).join('') : '<p>No faults found.</p>'}${moving}</section>`;
};
const keyRows = (l) => (keys[l]?.results || []).filter((k) => k.kind === 'modal' || !k.panelFound).map((k) => {
  const ok = k.trapped && k.closesOnEscape && k.focusReturns;
  return `<tr><th scope="row">${esc(k.opener)}<br><span class="meta">${esc(k.path)}</span></th><td>${k.panelFound ? (ok ? pill('ok', '&#10003;', 'Pass') : pill('bad', '&#10007;', 'Fail')) : pill('warn', '!', 'No panel found')}</td><td>${k.steps.map(esc).join('<br>')}</td></tr>`;
}).join('');
const discs = (l) => (keys[l]?.results || []).filter((k) => k.kind === 'disclosure');
const keyHtml = Object.keys(keys).length ? Object.keys(keys).map((l) => `<h3>${word[l]}</h3><div class="scroll" role="region" aria-label="Keyboard results, ${word[l].toLowerCase()}" tabindex="0"><table><thead><tr><th scope="col">Opener</th><th scope="col">Result</th><th scope="col">What happened</th></tr></thead><tbody>${keyRows(l) || '<tr><td colspan="3">No modal menu, filter or dialog found.</td></tr>'}</tbody></table></div>${discs(l).length ? `<details class="quiet"><summary>Checked, no trap needed (${discs(l).length})</summary><p>These open inline (accordions, dropdowns) and do not need to hold focus. Check that Escape or the button closes them.</p><ul>${discs(l).map((k) => `<li>${esc(k.opener)} <span class="meta">${esc(k.path)}</span></li>`).join('')}</ul></details>` : ''}`).join('') : '<p>The keyboard test was not run.</p>';
const pairHtml = pairs.length ? pairs.map((p) => {
  const two = first !== last, src = (l) => `img/${l}-${p.name}.png`;
  return `<figure class="pair ${p.width < 1000 ? 'phone' : ''}" data-before="${src(first)}" data-after="${src(last)}"><figcaption><h3>${esc(p.fault)}: ${esc(p.path)} at ${p.width}px</h3>
${two ? `<div class="flip" role="group" aria-label="Show ${word[first].toLowerCase()} or ${word[last].toLowerCase()}"><button type="button" aria-pressed="true" data-v="before">${word[first]}</button><button type="button" aria-pressed="false" data-v="after">${word[last]}</button></div>` : ''}</figcaption>
<img src="${src(first)}" alt="Crop of ${esc(p.path)} at ${p.width}px wide with ${p.marks} numbered outline${p.marks === 1 ? '' : 's'} around the fault${p.marks === 1 ? '' : 's'}, ${word[first].toLowerCase()}" data-alt="${two ? 'Same crop, ' : ''}${word[last].toLowerCase()}"></figure>`;
}).join('') : '<p>No fault close-ups to show.</p>';

writeFileSync(`${dir}/report/index.html`, `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Accessibility report for ${esc(new URL(site).host)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&display=swap">
<style>${CSS}</style></head><body>
<a class="skip" href="#main">Skip to the report</a>
<header class="band"><div class="wrap">${logo}
<h1>Accessibility report</h1>
<p class="meta">${esc(site)} &middot; ${date} &middot; ${pages.length} page${pages.length === 1 ? '' : 's'} (${pages.map(esc).join(', ')}) &middot; widths ${widths.join(', ')}px &middot; rules: WCAG 2.0, 2.1 and 2.2, levels A and AA${meta(first).bestPractice ? ', plus axe best-practice rules' : ''}</p></div></header>
<main id="main" class="wrap">
<section aria-labelledby="h-nums"><h2 id="h-nums">Faults found</h2><div class="hero">${hero}</div></section>
<section aria-labelledby="h-cov"><h2 id="h-cov">Coverage of the 55 criteria</h2><p>Each of the 55 WCAG 2.2 Level A and AA success criteria has one row below with a status. Nothing is skipped without saying so.</p>${covTable}</section>
<section aria-labelledby="h-tests"><h2 id="h-tests">Score by test</h2>${byTest}</section>
<section aria-labelledby="h-score"><h2 id="h-score">Score by page</h2><div class="scroll" role="region" aria-label="Score table" tabindex="0">${score}</div></section>
${section('scan', 'Automatic scan', 'axe-core rules at ' + scanWidths.join(' and ') + 'px wide.')}
<section aria-labelledby="h-keys"><h2 id="h-keys">Keyboard test: menus and dialogs</h2><p>Each menu, filter or panel is opened at phone width. Tab and Shift+Tab are pressed past its last item to see whether focus stays inside. Escape should close it and return focus to the opener. Only modal panels (dialogs, drawers) must hold focus; inline accordions and dropdowns are listed separately as not needing a trap.</p>${keyHtml}</section>
${TESTS.slice(1).map(([t, n, b]) => section(t, n, b)).join('\n')}
<section aria-labelledby="h-crit"><h2 id="h-crit">All 55 criteria</h2><p class="meta">Pass means the automatic part found nothing. It does not mean the criterion is met. Statuses shown: ${labels.map((l) => word[l].toLowerCase()).join(', ')}.</p>${critTable}</section>
<section aria-labelledby="h-pairs"><h2 id="h-pairs">${first === last ? 'Where the faults are' : 'Before and after'}</h2>${pairHtml}</section>
<section aria-labelledby="h-note"><h2 id="h-note">What an automatic check cannot find</h2>${NOTE}</section>
<section aria-labelledby="h-person"><h2 id="h-person">Checks only a person can do</h2><p>Grouped so that each group can be done in one sitting. Criteria marked Not present are left out.</p>${checklist}</section>
</main>
<footer class="band"><div class="wrap meta">Accessibility check by Tideswell. Everything in this report was produced on this computer.</div></footer>
<script>${JS}</script></body></html>`);
console.log(`report: ${dir}/report/index.html (${groups.size} fault type${groups.size === 1 ? '' : 's'}, ${pairs.length} pair${pairs.length === 1 ? '' : 's'})`);
for (const l of labels) console.log(coverageLine(l, cov[l]));
