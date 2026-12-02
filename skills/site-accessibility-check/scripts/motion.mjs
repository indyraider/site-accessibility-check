// Moving content (WCAG 2.2.2): finds things that move for more than 5 seconds and looks for a pause or stop control.
// Runs with motion allowed, then again with prefers-reduced-motion to note which items stop.
// node motion.mjs --base URL --pages "/,/x" --out DIR [--label before] [--delay ms]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { parseArgs, pageList, slug, contextOptions, visit, sleep, SHOWN, pageUrl } from './lib.mjs';

const a = parseArgs();
if (!a.base || !a.out) { console.error('usage: motion.mjs --base URL --pages "/,/x" --out DIR [--label before]'); process.exit(1); }
const label = a.label || 'before';

const browser = await chromium.launch();
const results = [], PAUSE = /pause|stop|play/i;
for (const path of pageList(a)) {
  const url = pageUrl(a.base, path);
  const ctx = await browser.newContext(contextOptions(1440, { reducedMotion: 'no-preference' }));
  await ctx.addInitScript(SHOWN);
  const page = await ctx.newPage();
  await visit(page, url);
  await page.waitForTimeout(1000);
  // Everything is gathered in one evaluate so element handles never cross the boundary.
  const found = await page.evaluate(async (pauseSrc) => {
    const pause = new RegExp(pauseSrc, 'i');
    const sel = (el) => { const p = []; for (; el && el.nodeType === 1 && el !== document.body; el = el.parentElement) p.unshift(el.tagName.toLowerCase() + ':nth-child(' + ([...el.parentElement.children].indexOf(el) + 1) + ')'); return 'body > ' + p.join(' > '); };
    const box = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; };
    const text = (e) => `${e.tagName.toLowerCase()} ${(e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50)}`;
    const items = [], targets = [];
    for (const an of document.getAnimations()) {
      const el = an.effect?.target, t = an.effect?.getComputedTiming();
      if (!el || an instanceof CSSTransition || an.playState !== 'running' || !t) continue;
      if ((t.iterations === Infinity || t.endTime > 5000) && window.__shown(el, true) && !targets.includes(el)) { targets.push(el); items.push({ kind: 'animation', el }); }
    }
    for (const v of document.querySelectorAll('video')) if (!v.paused && !v.ended && !(v.duration <= 5) && window.__shown(v, true)) { targets.push(v); items.push({ kind: 'video', el: v }); }
    const snap = (e) => { const c = getComputedStyle(e); return [c.transform, c.left, c.top, c.backgroundPosition, e.scrollLeft].join('|'); };
    const before = new Map();
    for (const e of [...document.body.querySelectorAll('*')].slice(0, 3000)) if (window.__shown(e, true)) before.set(e, snap(e));
    await new Promise((r) => setTimeout(r, 5500));
    const moved = [...before].filter(([e, s]) => document.contains(e) && snap(e) !== s).map(([e]) => e);
    for (const e of moved) if (!moved.some((o) => o !== e && o.contains(e)) && !targets.some((t) => t === e || t.contains(e) || e.contains(t))) items.push({ kind: 'moving', el: e });
    const named = (b) => (b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent || b.value || '').trim();
    return items.map(({ kind, el }) => {
      let control = el.tagName === 'VIDEO' && el.controls ? 'native video controls' : null;
      const scopes = [el.closest('section,[role=region],[role=group],main,aside,header,footer,nav,[role=banner],[role=complementary]')];
      for (let p = el, n = 0; p && n < 5; p = p.parentElement, n++) scopes.push(p);
      for (const s of scopes) {
        if (control || !s) continue;
        const b = [...s.querySelectorAll('button,[role=button],input[type=button]')].find((x) => pause.test(named(x)) && x.checkVisibility());
        if (b) control = named(b).slice(0, 40);
      }
      return { kind, text: text(el), sel: sel(el), box: box(el), control };
    });
  }, PAUSE.source);
  await ctx.close();

  // Same page with prefers-reduced-motion: does each item stop?
  const rctx = await browser.newContext(contextOptions(1440, { reducedMotion: 'reduce' }));
  await rctx.addInitScript(SHOWN);
  const rpage = await rctx.newPage();
  if (found.length) {
    await visit(rpage, url);
    await rpage.waitForTimeout(1000);
    const read = (sels) => rpage.evaluate((sels) => sels.map((s) => { const e = document.querySelector(s); const c = e && getComputedStyle(e); return e ? [c.transform, c.left, c.top, e.scrollLeft, e.tagName === 'VIDEO' ? e.paused : '', e.getAnimations().filter((x) => x.playState === 'running' && x.effect.getComputedTiming().iterations === Infinity).length].join('|') : 'gone'; }), sels);
    const s1 = await read(found.map((f) => f.sel));
    await rpage.waitForTimeout(2000);
    const s2 = await read(found.map((f) => f.sel));
    found.forEach((f, i) => { f.stopsWithReducedMotion = s1[i] === s2[i] && !/\|[1-9]\d*$/.test(s2[i]) && !(f.kind === 'video' && s2[i].split('|')[4] === 'false'); });
  }
  await rctx.close();
  const findings = found.filter((f) => !f.control).map((f) => ({ id: 'moving-no-pause', level: 'fail', text: f.text, box: f.box, note: `${f.kind}; ${f.stopsWithReducedMotion ? 'stops' : 'does not stop'} with reduced motion` }));
  results.push({ path, width: 1440, count: findings.length, checks: 0, screenshot: `1440-${slug(path)}.png`, items: found, findings });
  console.log(`motion 1440 ${path} ${found.length} moving item${found.length === 1 ? '' : 's'}, ${findings.length} without a pause control`);
  if (a.delay) await sleep(Number(a.delay));
}
await browser.close();
mkdirSync(`${a.out}/${label}`, { recursive: true });
writeFileSync(`${a.out}/${label}/motion.json`, JSON.stringify({ label, base: a.base, date: new Date().toISOString(), widths: [1440], results }, null, 1));
