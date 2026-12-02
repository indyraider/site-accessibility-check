// Things judged from how the page looks. node visual.mjs --base URL --pages "/,/x" --out DIR [--label before] [--delay ms] [--quick]
//   1.3.4 orientation: the page at 390x844 and again at 844x390; content locked, rotated or hidden in one of them is a fault.
//   1.4.11 non-text contrast: form field boundaries, bordered buttons, icon-only controls and focus outlines against what is behind them (3 to 1).
//   1.4.5 images of text: reads every sizeable image and background image with local OCR (tesseract.js, English data from npm, no network). Skipped by --quick.
// Tab is pressed to read focus outlines. Never Enter, and the never-submit guard is on.
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { parseArgs, pageList, contextOptions, visit, scrollAll, sleep, SHOWN, COLOUR, FOCUSABLE, pageUrl, guard, save, row } from './lib.mjs';

const a = parseArgs();
if (!a.base || !a.out) { console.error('usage: visual.mjs --base URL --pages "/,/x" --out DIR [--label before] [--quick]'); process.exit(1); }
const quick = !!a.quick;

// Orientation: what the page shows in this orientation. A lock request is recorded by the init script below.
const LOCK = `(() => { const keep = window.ScreenOrientation?.prototype; if (keep) keep.lock = function (o) { window.__orientLock = String(o); return Promise.reject(new DOMException('not allowed', 'NotSupportedError')); }; })();`;
const orientation = () => {
  const ROT = /(rotate|turn) (your|the) (device|phone|screen|tablet)|(best|only) (viewed|available|supported) in (portrait|landscape)|please (use|switch to) (portrait|landscape)|(portrait|landscape) (mode )?(only|required)/i;
  const rot = ['html', 'body'].map((t) => getComputedStyle(document.querySelector(t)).transform).filter((t) => t !== 'none').some((t) => { const m = t.match(/matrix\(([^)]+)\)/); return m && Math.abs(Number(m[1].split(',')[1])) > 0.5; });
  const overlay = [...document.body.querySelectorAll('*')].find((e) => window.__shown(e) && ROT.test((e.textContent || '').trim().slice(0, 200)) && (e.textContent || '').trim().length < 200 && !e.querySelector('*:not(br,b,i,span,strong,em,p)'));
  return { text: document.body.innerText.trim().length, lock: window.__orientLock || null, rotated: rot, overlay: overlay ? overlay.textContent.trim().replace(/\s+/g, ' ').slice(0, 80) : null };
};

// Non-text contrast on the page as loaded. Fields: boundary needs 3:1 against what is behind it, by border or by fill.
const contrast = () => {
  const out = [];
  const shown = (e) => window.__shown(e, true);
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; };
  const txt = (e) => (e.textContent || '').trim().replace(/\s+/g, ' ');
  const add = (level, e, note) => { if (out.length < 40) out.push({ id: 'nontext-contrast', level, text: `${e.tagName.toLowerCase()} ${txt(e) || e.getAttribute('aria-label') || e.name || e.type || ''}`.trim().slice(0, 50), box: box(e), note }); };
  const FIELD = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]):not([type=range]):not([type=color]):not([type=file]):not([type=checkbox]):not([type=radio]),textarea,select,input[type=checkbox],input[type=radio]';
  // Contrast of the border (best side) and of the fill against the colour behind the control.
  const boundary = (e) => {
    const cs = getComputedStyle(e), out = __bg(e.parentElement || e), borders = [];
    for (const s of ['Top', 'Right', 'Bottom', 'Left']) if (cs[`border${s}Style`] !== 'none' && parseFloat(cs[`border${s}Width`]) > 0) borders.push(__ratio(__over(__rgba(cs[`border${s}Color`]), out.rgb), out.rgb));
    const fillC = __rgba(cs.backgroundColor), fill = fillC[3] > 0 ? __ratio(__over(fillC, out.rgb), out.rgb) : 0;
    const border = borders.length ? Math.max(...borders) : 0;
    const unsure = out.unsure || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none' || (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0);
    return { best: Math.max(border, fill), border, fill, none: !borders.length && !fill, unsure };
  };
  for (const e of document.querySelectorAll(FIELD)) {
    if (!shown(e)) continue;
    if (/checkbox|radio/.test(e.type) && getComputedStyle(e).appearance !== 'none') continue; // native controls draw their own
    const b = boundary(e);
    if (b.best >= 3) continue;
    if (b.none) add('check', e, 'no visible border or fill: how does a person see where the field is?');
    else add(b.unsure ? 'check' : 'fail', e, `boundary contrast ${b.best.toFixed(2)} to 1 (needs 3 to 1)`);
  }
  for (const e of document.querySelectorAll('button,[role=button],input[type=button],input[type=submit]')) {
    if (!shown(e) || !(txt(e) || e.value)) continue;
    const b = boundary(e);
    if (b.border && b.border < 3 && b.fill < 1.1) add('check', e, `only a ${b.border.toFixed(2)} to 1 border marks the button; the text names it, so this may be fine`);
  }
  // Icon-only controls: the icon needs 3:1 against the control's own background.
  for (const e of document.querySelectorAll('a[href],button,[role=button]')) {
    if (!shown(e) || txt(e) || e.value) continue;
    const bg = __bg(e);
    const svg = e.querySelector('svg'), img = e.querySelector('img');
    let c = null, how = '';
    if (svg) {
      for (const s of svg.querySelectorAll('path,circle,rect,line,polyline,polygon,ellipse,use')) {
        const cs = getComputedStyle(s), f = __rgba(cs.fill), k = __rgba(cs.stroke);
        if (cs.fill !== 'none' && f[3] > 0.05) { c = f; break; } if (cs.stroke !== 'none' && k[3] > 0.05) { c = k; break; }
      }
      how = 'icon';
    } else if (img && img.complete && img.naturalWidth && img.getBoundingClientRect().width <= 64) { // small images only: a larger picture is not an icon
      try {
        const cv = document.createElement('canvas'); cv.width = Math.min(img.naturalWidth, 64); cv.height = Math.min(img.naturalHeight, 64);
        const g = cv.getContext('2d'); g.drawImage(img, 0, 0, cv.width, cv.height);
        const d = g.getImageData(0, 0, cv.width, cv.height).data; let r = 0, gg = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
        // An icon has see-through pixels around its shape. An opaque picture has no icon colour to measure, so it is skipped.
        if (n && n <= d.length / 4 * 0.8) c = [r / n, gg / n, b / n, 1];
      } catch { add('check', e, 'image icon could not be measured (cross-origin); check it is 3 to 1 against its background'); continue; }
      how = 'image icon';
    } else if (e.querySelector('i,[class*=icon i]')) { c = __rgba(getComputedStyle(e.querySelector('i,[class*=icon i]')).color); how = 'icon font'; }
    if (!c) continue;
    const ratio = __ratio(__over(c, bg.rgb), bg.rgb);
    if (ratio < 3) add(bg.unsure ? 'check' : 'fail', e, `${how} contrast ${ratio.toFixed(2)} to 1 against its background (needs 3 to 1)`);
  }
  return out;
};

// Focus outline of the element that has focus. Returns null when the browser's own ring is used or no outline is drawn (walk.mjs covers "none").
const focusOutline = () => {
  const e = document.activeElement; if (!e || e === document.body) return null;
  const cs = getComputedStyle(e);
  if (cs.outlineStyle === 'none' || cs.outlineStyle === 'auto' || parseFloat(cs.outlineWidth) <= 0) return null;
  const bg = __bg(e.parentElement || e), c = __over(__rgba(cs.outlineColor), bg.rgb), r = e.getBoundingClientRect();
  return { ratio: __ratio(c, bg.rgb), unsure: bg.unsure, text: `${e.tagName.toLowerCase()} ${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 40)}`, box: { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) } };
};

// Candidate images of text: sizeable img elements and background images on elements with no text of their own.
const candidates = () => {
  const LOGO = /logo|brand|wordmark|favicon|sprite/i;
  const list = [];
  document.querySelectorAll('*').forEach((e) => {
    if (!window.__shown(e, true) || list.length >= 40) return;
    const r = e.getBoundingClientRect(); if (r.width < 80 || r.height < 24) return;
    const isImg = e.tagName === 'IMG' || (e.tagName === 'INPUT' && e.type === 'image');
    const bgUrl = /url\(/.test(getComputedStyle(e).backgroundImage);
    if (!isImg && !(bgUrl && !(e.textContent || '').trim() && !e.querySelector('img'))) return;
    const src = isImg ? e.currentSrc || e.src : getComputedStyle(e).backgroundImage;
    if (LOGO.test(`${src} ${e.alt || ''} ${e.className} ${e.id}`) || e.closest('[class*=logo i],[id*=logo i]')) return;
    e.setAttribute('data-a11y-img', String(list.length));
    list.push({ i: list.length, alt: isImg ? e.getAttribute('alt') : null, src: String(src).slice(0, 80), box: { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) } });
  });
  return list;
};

const browser = await chromium.launch();
const results = [], reqs = { attempted: 0, completed: 0, blocked: [] };
let worker = null;
const ocr = async (png) => {
  if (!worker) {
    const { createWorker } = await import('tesseract.js');
    const langPath = dirname(createRequire(import.meta.url).resolve('@tesseract.js-data/eng/4.0.0/eng.traineddata.gz'));
    worker = await createWorker('eng', 1, { langPath, cacheMethod: 'none' }); // English data comes from the npm package: nothing is downloaded
  }
  return (await worker.recognize(png)).data;
};

for (const path of pageList(a)) {
  const url = pageUrl(a.base, path);

  // 1.3.4 Orientation, on a phone-like browser
  const oc = await browser.newContext(contextOptions(390, { isMobile: true, hasTouch: true }));
  await oc.addInitScript(SHOWN); await oc.addInitScript(LOCK);
  const op = await oc.newPage();
  const seen = {};
  for (const [name, w, h] of [['portrait', 390, 844], ['landscape', 844, 390]]) {
    await op.setViewportSize({ width: w, height: h });
    await visit(op, url);
    await op.waitForTimeout(600);
    seen[name] = await op.evaluate(orientation);
  }
  await oc.close();
  const of = [], P = seen.portrait, L = seen.landscape;
  const fail = (note) => of.push({ id: 'orientation-locked', level: 'fail', text: 'the whole page', note });
  const lock = P.lock || L.lock;
  if (lock) fail(`the page asks the browser to lock the screen to ${lock}`);
  for (const [n, s] of Object.entries(seen)) if (s.overlay) fail(`in ${n} a message hides the page: "${s.overlay}"`);
  if (P.rotated !== L.rotated) fail('the page is turned by a CSS transform in one orientation only');
  if (P.text > 200 && L.text < P.text * 0.4) fail(`in landscape only ${L.text} characters of text show, against ${P.text} in portrait`);
  if (L.text > 200 && P.text < L.text * 0.4) fail(`in portrait only ${P.text} characters of text show, against ${L.text} in landscape`);

  // 1.4.11 and 1.4.5 on the desktop page
  const ctx = await browser.newContext(contextOptions(1440, { reducedMotion: 'no-preference', deviceScaleFactor: 2 })); // 2x pixels read better with OCR
  await ctx.addInitScript(SHOWN); await ctx.addInitScript(COLOUR);
  const log = await guard(ctx);
  const page = await ctx.newPage();
  await visit(page, url);
  await scrollAll(page);
  const findings = await page.evaluate(contrast);
  await page.evaluate(() => { document.activeElement?.blur?.(); scrollTo(0, 0); });
  // Real Tab once so the browser is in keyboard mode, then focus up to 40 controls in turn and read their outline.
  await page.keyboard.press('Tab');
  const outlines = await page.evaluate(([sel, focusOutlineSrc]) => {
    const read = new Function(`return (${focusOutlineSrc})`)();
    const out = [], seen = new Set();
    for (const e of [...document.querySelectorAll(sel)].filter((x) => window.__shown(x, true)).slice(0, 40)) { e.focus({ preventScroll: true }); const f = read(); if (f && !seen.has(f.text)) { seen.add(f.text); out.push(f); } }
    return out;
  }, [FOCUSABLE, focusOutline.toString()]);
  for (const f of outlines) if (f.ratio < 3) findings.push({ id: 'nontext-contrast', level: f.unsure ? 'check' : 'fail', text: f.text, box: f.box, note: `focus outline contrast ${f.ratio.toFixed(2)} to 1 (needs 3 to 1)` });
  const info = { ocr: 0, images: 0 };
  if (!quick) {
    await page.evaluate(() => { scrollTo(0, 0); document.activeElement?.blur?.(); });
    const list = await page.evaluate(candidates);
    info.ocr = 1; info.images = list.length;
    await page.addStyleTag({ content: 'html.__ocr body *{visibility:hidden!important}html.__ocr body *[data-a11y-img].__on{visibility:visible!important}' });
    for (const c of list.slice(0, 25)) {
      await page.evaluate((i) => { document.documentElement.classList.add('__ocr'); document.querySelector(`[data-a11y-img="${i}"]`).classList.add('__on'); }, c.i);
      const png = await page.screenshot({ clip: { x: c.box.x, y: c.box.y, width: Math.min(c.box.w, 1400), height: Math.min(c.box.h, 900) }, fullPage: true }).catch(() => null);
      await page.evaluate((i) => { document.documentElement.classList.remove('__ocr'); document.querySelector(`[data-a11y-img="${i}"]`).classList.remove('__on'); }, c.i);
      if (!png) continue;
      const d = await ocr(png);
      const words = (d.text.match(/[A-Za-z]{3,}/g) || []);
      if (words.length >= 2 && d.confidence >= 65) findings.push({ id: 'image-of-text', level: 'check', text: `image: ${d.text.trim().replace(/\s+/g, ' ').slice(0, 60)}`, box: c.box, note: `OCR read ${words.length} words (confidence ${Math.round(d.confidence)}); alt text is ${c.alt === null ? 'not an image element' : c.alt ? `"${c.alt.slice(0, 40)}"` : 'empty'}; if it is real content, use live text instead` });
    }
  }
  reqs.attempted += log.attempted; reqs.completed += log.completed; reqs.blocked.push(...log.blocked);
  await ctx.close();
  results.push(row(path, 1440, findings, { info }), row(path, 390, of));
  console.log(`visual 1440 ${path} ${findings.filter((f) => f.level === 'fail').length} faults, ${findings.filter((f) => f.level === 'check').length} to check${quick ? ' (images not read: --quick)' : `, ${info.images} images read`}; orientation ${of.length ? of.length + ' fault' : 'ok'}`);
  if (a.delay) await sleep(Number(a.delay));
}
if (worker) await worker.terminate();
await browser.close();
save(a, 'visual', [1440, 390], results, { requests: reqs });
