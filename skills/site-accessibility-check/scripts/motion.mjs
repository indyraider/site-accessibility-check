// Moving content (WCAG 2.2.2): finds things that move for more than 5 seconds and looks for a pause or stop control.
// Runs with motion allowed, then again with prefers-reduced-motion to note which items stop.
// Flashing (WCAG 2.3.1): records 3 seconds of what is painted and flags any region that flashes more than 3 times a second over a meaningful area.
// Skipped by --quick. node motion.mjs --base URL --pages "/,/x" --out DIR [--label before] [--delay ms] [--quick]
import { chromium } from 'playwright';
import { parseArgs, pageList, slug, contextOptions, visit, sleep, SHOWN, pageUrl, save } from './lib.mjs';

const a = parseArgs();
if (!a.base || !a.out) { console.error('usage: motion.mjs --base URL --pages "/,/x" --out DIR [--label before]'); process.exit(1); }
const label = a.label || 'before';

const browser = await chromium.launch();
const results = [], PAUSE = /pause|stop|play/i;
const decoder = a.quick ? null : await browser.newPage();

// Records frames with the Chrome screencast (frames arrive when the screen changes, up to 60 a second), then measures luminance per 30px block.
// A flash is a pair of opposing luminance changes of 0.1 or more (the darker side below 0.8). More than 3 in any second, over 24 blocks (about 21,800 px2) at once, is reported.
const flashes = async (ctx, page) => {
  const cdp = await ctx.newCDPSession(page), frames = [];
  cdp.on('Page.screencastFrame', (f) => { frames.push({ t: f.metadata.timestamp, b64: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  await page.evaluate(() => scrollTo(0, 0));
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: 480, maxHeight: 300, everyNthFrame: 1 });
  await page.waitForTimeout(3000);
  await cdp.send('Page.stopScreencast').catch(() => {});
  await cdp.detach().catch(() => {});
  if (frames.length < 8) return { frames: frames.length, hit: null };
  return { frames: frames.length, hit: await decoder.evaluate(async (frames) => {
    const W = 48, H = 30, cv = new OffscreenCanvas(480, 300), g = cv.getContext('2d', { willReadFrequently: true });
    const lin = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    const series = Array.from({ length: W * H }, () => []), ts = [];
    for (const f of frames) {
      const bmp = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + f.b64)).blob());
      g.drawImage(bmp, 0, 0, 480, 300);
      const d = g.getImageData(0, 0, 480, 300).data, sum = new Float32Array(W * H);
      for (let y = 0; y < 300; y++) for (let x = 0; x < 480; x++) { const i = (y * 480 + x) * 4; sum[Math.floor(y / 10) * W + Math.floor(x / 10)] += 0.2126 * lin[d[i]] + 0.7152 * lin[d[i + 1]] + 0.0722 * lin[d[i + 2]]; }
      sum.forEach((v, b) => series[b].push(v / 100)); ts.push(f.t);
    }
    const hits = [];
    series.forEach((L, b) => {
      let ref = L[0], last = 0; const ev = [];
      for (let i = 1; i < L.length; i++) {
        const dv = L[i] - ref;
        if (Math.abs(dv) >= 0.1 && Math.min(L[i], ref) < 0.8) { const sg = dv > 0 ? 1 : -1; if (sg !== last) { ev.push(ts[i]); last = sg; } ref = L[i]; }
      }
      let best = 0; for (let i = 0; i < ev.length; i++) best = Math.max(best, ev.filter((t) => t >= ev[i] && t < ev[i] + 1).length);
      if (best >= 7) hits.push({ b, best });
    });
    if (hits.length < 24) return null;
    const xs = hits.map((h) => h.b % W), ys = hits.map((h) => Math.floor(h.b / W));
    return { blocks: hits.length, events: Math.max(...hits.map((h) => h.best)), box: { x: Math.min(...xs) * 30, y: Math.min(...ys) * 30, w: (Math.max(...xs) - Math.min(...xs) + 1) * 30, h: (Math.max(...ys) - Math.min(...ys) + 1) * 30 } };
  }, frames) };
};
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
  const flash = a.quick ? null : await flashes(ctx, page);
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
  const count = findings.length;
  if (flash?.hit) findings.push({ id: 'flash', level: 'check', text: 'a flashing region', box: flash.hit.box, note: `about ${Math.round(flash.hit.events / 2)} flashes in one second over ${flash.hit.blocks} blocks of 30px (roughly ${(flash.hit.blocks * 900).toLocaleString('en-US')} px2); the general flash threshold is more than 3 in a second over 21,824 px2` });
  results.push({ path, width: 1440, count, checks: findings.length - count, screenshot: `1440-${slug(path)}.png`, items: found, findings, info: { flash: flash ? 1 : 0, frames: flash?.frames ?? 0 } });
  console.log(`motion 1440 ${path} ${found.length} moving item${found.length === 1 ? '' : 's'}, ${count} without a pause control${a.quick ? ' (flashing not tested: --quick)' : `, ${flash.frames} frames recorded, ${flash.hit ? 'FLASHING region' : 'no flashing region'}`}`);
  if (a.delay) await sleep(Number(a.delay));
}
await browser.close();
save(a, 'motion', [1440], results);
