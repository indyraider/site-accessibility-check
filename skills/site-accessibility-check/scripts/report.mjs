// Builds <out>/report/index.html (+ img/) from every label folder present (before, after, live).
// node report.mjs --out DIR
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { parseArgs, slug } from './lib.mjs';
import { RULES, CSS, JS, NOTE } from './report-parts.mjs';

const a = parseArgs();
if (!a.out) { console.error('usage: report.mjs --out DIR'); process.exit(1); }
const dir = a.out;
const load = (l, f) => (existsSync(`${dir}/${l}/${f}`) ? JSON.parse(readFileSync(`${dir}/${l}/${f}`, 'utf8')) : null);
const labels = ['before', 'after', 'live'].filter((l) => load(l, 'scan.json'));
if (!labels.length) { console.error(`no scan.json under ${dir}`); process.exit(1); }
const scans = Object.fromEntries(labels.map((l) => [l, load(l, 'scan.json')]));
const keys = Object.fromEntries(labels.map((l) => [l, load(l, 'keys.json')]).filter(([, v]) => v));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const first = labels[0], last = labels.at(-1);
const total = (l) => scans[l].results.reduce((s, r) => s + r.count, 0);
const pages = [...new Set(labels.flatMap((l) => scans[l].results.map((r) => r.path)))];
const widths = [...new Set(labels.flatMap((l) => scans[l].widths))];
const word = { before: 'Before', after: 'After', live: 'Live' };
const cell = (l, p, w) => scans[l].results.find((r) => r.path === p && r.width === w)?.count;

// Faults grouped by rule.
const rules = new Map();
for (const l of labels) for (const r of scans[l].results) for (const v of r.violations) {
  const g = rules.get(v.id) || { v, counts: {}, pages: new Set(), example: null };
  g.counts[l] = (g.counts[l] || 0) + v.count;
  g.pages.add(r.path);
  g.example ||= v.nodes[0];
  rules.set(v.id, g);
}
const sorted = [...rules.values()].sort((x, y) => (y.counts[first] || 0) - (x.counts[first] || 0) || (y.counts[last] || 0) - (x.counts[last] || 0));
const info = (v) => RULES[v.id] || [v.help, v.description, `See ${v.helpUrl}`];

// Crops: the same box from the first and last scan, around the first fault of each page and width.
mkdirSync(`${dir}/report/img`, { recursive: true });
const browser = await chromium.launch();
const pg = await browser.newPage();
await pg.setContent('<canvas id=c></canvas>');
const crop = async (file, box, out, marks, dashed) => {
  const b64 = readFileSync(file).toString('base64');
  const url = await pg.evaluate(async ([b64, box, marks, dashed]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.getElementById('c'); c.width = box.w; c.height = box.h;
    const g = c.getContext('2d');
    g.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
    g.strokeStyle = g.fillStyle = '#e5484d'; g.lineWidth = 2; g.font = '600 12px system-ui,sans-serif'; g.textBaseline = 'middle';
    marks.forEach((m, i) => {
      g.setLineDash(dashed ? [6, 4] : []);
      g.strokeRect(m.x - box.x, m.y - box.y, m.w, m.h);
      g.setLineDash([]);
      const tx = Math.max(0, m.x - box.x), ty = Math.max(0, m.y - box.y - 16);
      g.fillStyle = '#e5484d'; g.fillRect(tx, ty, 18, 16);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(String(i + 1), tx + 9, ty + 8.5);
    });
    return c.toDataURL('image/png');
  }, [b64, box, marks, dashed]);
  writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
};
const pairs = [];
for (const r of scans[first].results) {
  const rule = r.violations.find((v) => v.nodes.some((n) => n.box));
  const node = rule?.nodes.find((n) => n.box);
  if (!node || pairs.length >= 12) continue;
  const lastR = scans[last].results.find((x) => x.path === r.path && x.width === r.width);
  const cw = r.width >= 1000 ? 1100 : r.width, ch = r.width >= 1000 ? 560 : 640;
  const box = { x: Math.max(0, node.box.x - 160), y: Math.max(0, node.box.y - 160), w: cw, h: ch };
  const name = `${r.width}-${slug(r.path)}`;
  const shots = {};
  for (const l of new Set([first, last])) {
    const f = `${dir}/${l}/${(l === last ? lastR : r)?.screenshot}`;
    if (!existsSync(f)) continue;
    // Clamp against the screenshot size using the first label's image so both crops share one box.
    shots[l] = f;
  }
  const dims = await pg.evaluate(async (b64) => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); return [i.width, i.height]; }, readFileSync(shots[first]).toString('base64'));
  // Trim the crop to 160px below the fault so short content leaves no empty area.
  box.w = Math.min(cw, dims[0]); box.h = Math.min(ch, dims[1], Math.max(240, node.box.y - box.y + node.box.h + 160));
  box.x = Math.min(box.x, dims[0] - box.w); box.y = Math.min(box.y, dims[1] - box.h);
  // Outline every faulty element of this rule inside the crop; the later scan reuses the same boxes, dashed.
  const marks = rule.nodes.filter((n) => n.box && n.box.x < box.x + box.w && n.box.x + n.box.w > box.x && n.box.y < box.y + box.h && n.box.y + n.box.h > box.y).map((n) => n.box);
  for (const l of Object.keys(shots)) await crop(shots[l], box, `${dir}/report/img/${l}-${name}.png`, marks, l !== first);
  pairs.push({ path: r.path, width: r.width, name, fault: info(rule)[0], marks: marks.length });
}
await browser.close();

const logo = readFileSync(new URL('../assets/tideswell-logo.svg', import.meta.url), 'utf8')
  .replace('<svg ', '<svg class="logo" role="img" aria-label="Tideswell" height="20" ');
const site = scans[first].base;
const date = new Date(scans[last].date).toISOString().slice(0, 10);
const tone = (n) => (n ? `<span class="pill bad"><span aria-hidden="true">&#10007;</span> ${n}</span>` : '<span class="pill ok"><span aria-hidden="true">&#10003;</span> 0</span>');

const hero = labels.map((l, i) => `${i ? '<span class="arrow" aria-hidden="true">&rarr;</span>' : ''}<div class="stat ${l === first ? '' : 'later'}"><b>${total(l)}</b><span>faults, ${word[l].toLowerCase()}</span></div>`).join('');
const score = `<table><caption class="sr">Fault count for each page and width</caption><thead><tr><th scope="col">Page</th><th scope="col">Width</th>${labels.map((l) => `<th scope="col" class="n">${word[l]}</th>`).join('')}</tr></thead><tbody>${pages.flatMap((p) => widths.map((w) => `<tr><th scope="row">${esc(p)}</th><td>${w}px</td>${labels.map((l) => `<td class="n">${cell(l, p, w) === undefined ? '&ndash;' : tone(cell(l, p, w))}</td>`).join('')}</tr>`)).join('')}</tbody></table>`;
const faults = sorted.length ? sorted.map((g) => {
  const [name, why, fix] = info(g.v);
  const ex = g.example;
  return `<article class="card"><h3>${esc(name)} <span class="pill ${g.v.impact === 'critical' || g.v.impact === 'serious' ? 'bad' : 'warn'}"><span aria-hidden="true">${g.v.impact === 'minor' ? '!' : '&#10007;'}</span> ${esc(g.v.impact)}</span></h3>
<p>${esc(why)}</p><p><strong>How to fix:</strong> ${RULES[g.v.id] ? esc(fix) : `<a href="${esc(g.v.helpUrl)}">Read how to fix this (Deque)</a>`}</p>
<p class="meta">${labels.map((l) => `${word[l]}: ${g.counts[l] || 0}`).join(' &middot; ')} &middot; Pages: ${[...g.pages].map(esc).join(', ')}</p>
${ex ? `<p class="meta">Example: <code>${esc(ex.text || ex.html)}</code></p>` : ''}</article>`;
}).join('') : '<p>No faults found by the automatic scan.</p>';
const keyRows = (l) => (keys[l]?.results || []).filter((k) => k.kind === 'modal' || !k.panelFound).map((k) => {
  const ok = k.trapped && k.closesOnEscape && k.focusReturns;
  return `<tr><th scope="row">${esc(k.opener)}<br><span class="meta">${esc(k.path)}</span></th><td>${k.panelFound ? (ok ? '<span class="pill ok"><span aria-hidden="true">&#10003;</span> Pass</span>' : '<span class="pill bad"><span aria-hidden="true">&#10007;</span> Fail</span>') : '<span class="pill warn"><span aria-hidden="true">!</span> No panel found</span>'}</td><td>${k.steps.map(esc).join('<br>')}</td></tr>`;
}).join('');
const discs = (l) => (keys[l]?.results || []).filter((k) => k.kind === 'disclosure');
const keyHtml = Object.keys(keys).length ? Object.keys(keys).map((l) => `<h3>${word[l]}</h3><div class="scroll" role="region" aria-label="Keyboard results, ${word[l].toLowerCase()}" tabindex="0"><table><thead><tr><th scope="col">Opener</th><th scope="col">Result</th><th scope="col">What happened</th></tr></thead><tbody>${keyRows(l) || '<tr><td colspan="3">No modal menu, filter or dialog found.</td></tr>'}</tbody></table></div>${discs(l).length ? `<details class="quiet"><summary>Checked, no trap needed (${discs(l).length})</summary><p>These open inline (accordions, dropdowns) and do not need to hold focus. Check that Escape or the button closes them.</p><ul>${discs(l).map((k) => `<li>${esc(k.opener)} <span class="meta">${esc(k.path)}</span></li>`).join('')}</ul></details>` : ''}`).join('') : '<p>The keyboard test was not run.</p>';
const pairHtml = pairs.length ? pairs.map((p, i) => {
  const two = first !== last;
  const src = (l) => `img/${l}-${p.name}.png`;
  return `<figure class="pair ${p.width < 1000 ? 'phone' : ''}" data-before="${src(first)}" data-after="${src(last)}"><figcaption><h3>${esc(p.fault)}: ${esc(p.path)} at ${p.width}px</h3>
${two ? `<div class="flip" role="group" aria-label="Show ${word[first].toLowerCase()} or ${word[last].toLowerCase()}"><button type="button" aria-pressed="true" data-v="before">${word[first]}</button><button type="button" aria-pressed="false" data-v="after">${word[last]}</button></div>` : ''}</figcaption>
<img src="${src(first)}" alt="Crop of ${esc(p.path)} at ${p.width}px wide with ${p.marks} numbered outline${p.marks === 1 ? '' : 's'} around the fault${p.marks === 1 ? '' : 's'}, ${word[first].toLowerCase()}" data-alt="${two ? `Same crop, ` : ''}${word[last].toLowerCase()}"></figure>`;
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
<p class="meta">${esc(site)} &middot; ${date} &middot; ${pages.length} page${pages.length === 1 ? '' : 's'} (${pages.map(esc).join(', ')}) &middot; widths ${widths.join(', ')}px &middot; rules: WCAG 2.0 and 2.1, levels A and AA${scans[first].bestPractice ? ', plus axe best-practice rules' : ''}</p></div></header>
<main id="main" class="wrap">
<section aria-labelledby="h-nums"><h2 id="h-nums">Faults found</h2><div class="hero">${hero}</div></section>
<section aria-labelledby="h-score"><h2 id="h-score">Score by page</h2><div class="scroll" role="region" aria-label="Score table" tabindex="0">${score}</div></section>
<section aria-labelledby="h-rules"><h2 id="h-rules">Faults by type</h2>${faults}</section>
<section aria-labelledby="h-keys"><h2 id="h-keys">Keyboard test</h2><p>Each menu, filter or panel is opened at phone width. Tab and Shift+Tab are pressed past its last item to see whether focus stays inside. Escape should close it and return focus to the opener. Only modal panels (dialogs, drawers) must hold focus; inline accordions and dropdowns are listed separately as not needing a trap.</p>${keyHtml}</section>
<section aria-labelledby="h-pairs"><h2 id="h-pairs">${first === last ? 'Where the faults are' : 'Before and after'}</h2>${pairHtml}</section>
<section aria-labelledby="h-note"><h2 id="h-note">What an automatic check cannot find</h2>${NOTE}</section>
</main>
<footer class="band"><div class="wrap meta">Accessibility check by Tideswell. Everything in this report was produced on this computer.</div></footer>
<script>${JS}</script></body></html>`);
console.log(`report: ${dir}/report/index.html (${sorted.length} rule${sorted.length === 1 ? '' : 's'}, ${pairs.length} pair${pairs.length === 1 ? '' : 's'})`);
