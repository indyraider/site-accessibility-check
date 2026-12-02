// Full keyboard walk at 1440 and 390: Tab from the top, record every stop, flag focus problems.
// Also finds keyboard traps (2.1.2: focus loops inside a set of controls while others remain) and focus that changes the page by itself (3.2.1).
// Only Tab is pressed, never Enter, and the never-submit guard is on.
// node walk.mjs --base URL --pages "/,/x" --out DIR [--label before] [--delay ms]
import { chromium } from 'playwright';
import { parseArgs, pageList, slug, contextOptions, visit, scrollAll, sleep, SHOWN, FOCUSABLE, pageUrl, guard, save } from './lib.mjs';

const a = parseArgs();
if (!a.base || !a.out) { console.error('usage: walk.mjs --base URL --pages "/,/x" --out DIR [--label before]'); process.exit(1); }
const label = a.label || 'before';
const MAX = 250;

// Runs in the page after each Tab. Describes the focused element and marks it as seen.
const describe = () => {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return { end: 'focus reached the page body' };
  // Embedded frames, media players and shadow hosts keep themselves as the active element while focus moves inside them.
  const composite = !!el.shadowRoot || /^(IFRAME|AUDIO|VIDEO|OBJECT|EMBED)$/.test(el.tagName);
  if (el.hasAttribute('data-a11y-seen')) return { again: true, first: el.hasAttribute('data-a11y-first'), tag: el.tagName, composite, opened: window.__opened || 0 };
  if (!document.querySelector('[data-a11y-first]')) el.setAttribute('data-a11y-first', '');
  document.querySelectorAll('[data-a11y-cur]').forEach((e) => e.removeAttribute('data-a11y-cur'));
  el.setAttribute('data-a11y-seen', ''); el.setAttribute('data-a11y-cur', '');
  const r = el.getBoundingClientRect(), cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  const inView = r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  const top = cx >= 0 && cy >= 0 && cx < innerWidth && cy < innerHeight ? document.elementFromPoint(cx, cy) : null;
  const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('alt') || el.getAttribute('title') || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  return {
    opened: window.__opened || 0,
    dialogs: [...document.querySelectorAll('[role=dialog],[aria-modal=true],dialog')].filter((e) => window.__shown(e)).length,
    name: `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''} ${name}`.trim(),
    box: { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) },
    vp: { x: r.x, y: r.y, w: r.width, h: r.height }, inView, tiny: r.width < 3 || r.height < 3,
    covered: inView && !!top && !(top === el || el.contains(top) || top.contains(el)),
  };
};

// Runs once after the walk: pointer-cursor elements never reached, and positive tabindex.
const leftovers = (sel) => {
  const label = (e) => `${e.tagName.toLowerCase()} ${(e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50)}`;
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; };
  const ptr = (e) => getComputedStyle(e).cursor === 'pointer';
  const unreachable = [...document.body.querySelectorAll('*')].filter((e) =>
    window.__shown(e, true) && ptr(e) && !e.matches(sel) && !e.closest(sel) && !e.hasAttribute('data-a11y-seen') &&
    !['LABEL', 'SELECT', 'OPTION'].includes(e.tagName) && !(e.parentElement && ptr(e.parentElement)) && !e.querySelector(sel) &&
    !e.closest('label')).slice(0, 20).map((e) => ({ text: label(e), box: box(e) }));
  const positive = [...document.querySelectorAll('[tabindex]')].filter((e) => Number(e.getAttribute('tabindex')) > 0).slice(0, 20).map((e) => ({ text: label(e), box: box(e) }));
  return { unreachable, positive };
};

// Focusable controls that Tab has not reached yet (radio groups excluded: Tab visits one radio per group).
const unvisited = (sel) => [...document.querySelectorAll(sel)].filter((e) => window.__shown(e, true) && !e.hasAttribute('data-a11y-seen') && e.type !== 'radio' && e.tabIndex >= 0).length;
// Moves focus to the first unvisited control after the last new stop, so the walk can go on past a trap.
const skipPast = (sel) => {
  const cur = document.querySelector('[data-a11y-cur]');
  const next = [...document.querySelectorAll(sel)].find((e) => window.__shown(e, true) && !e.hasAttribute('data-a11y-seen') && e.type !== 'radio' && e.tabIndex >= 0 && (!cur || cur.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING));
  if (!next) return false; next.focus(); return true;
};

const browser = await chromium.launch();
const results = [], reqs = { attempted: 0, completed: 0, blocked: [] };
for (const width of [1440, 390]) {
  const ctx = await browser.newContext(contextOptions(width));
  await ctx.addInitScript(SHOWN);
  await ctx.addInitScript(() => { const open = window.open; window.open = function (...a) { window.__opened = (window.__opened || 0) + 1; return open.apply(this, a); }; }); // counts new windows the moment they are asked for
  const log = await guard(ctx);
  const page = await ctx.newPage();
  for (const path of pageList(a)) {
    await visit(page, pageUrl(a.base, path));
    await scrollAll(page);
    await page.evaluate(() => { document.activeElement?.blur?.(); scrollTo(0, 0); });
    const findings = []; let stops = 0, why = `stopped after ${MAX} presses`, last = { name: 'the page', box: undefined }, frames = 0, traps = 0;
    const url0 = page.url(); let pops = 0, dlgs = await page.evaluate(() => [...document.querySelectorAll('[role=dialog],[aria-modal=true],dialog')].filter((e) => window.__shown(e)).length);
    for (let n = 0; n < MAX; n++) {
      await page.keyboard.press('Tab');
      let f = await page.evaluate(describe);
      // Did focusing the element just reached cause a new window, another page or a dialog? Called after every focus move, including the one skipPast makes.
      const ctxCheck = () => {
        const hit = (note) => findings.push({ id: 'focus-context-change', level: 'fail', text: f.name || last.name, box: f.box || last.box, note });
        if (f.opened > pops) { hit('focusing it opened a new window'); pops = f.opened; }
        if (f.dialogs > dlgs) hit('focusing it opened a dialog');
        dlgs = Math.max(dlgs, f.dialogs ?? 0);
      };
      if (page.url() !== url0) { findings.push({ id: 'focus-context-change', level: 'fail', text: f.name || last.name, box: f.box || last.box, note: 'focusing it moved the page to another address' }); why = 'focus moved the page to another address'; break; }
      ctxCheck();
      if (f.end) { why = f.end; break; }
      if (f.again) {
        // Focus inside a frame or player keeps the host element active; give it room, then move on.
        if (f.composite && frames++ < 40) continue;
        if (f.first) { why = 'focus wrapped back to the first element'; break; }
        if (f.composite) { findings.push({ id: 'keyboard-trap', level: 'check', text: last.name, box: last.box, note: 'focus stayed inside an embedded frame or player; check it by hand' }); why = 'focus stayed in an embedded frame or player'; break; }
        const left = await page.evaluate(unvisited, FOCUSABLE);
        if (!left || traps >= 3) { why = 'focus came back to an element already seen'; break; }
        traps++;
        findings.push({ id: 'keyboard-trap', level: 'fail', text: last.name, box: last.box, note: `Tab went round in a loop while ${left} other control${left === 1 ? '' : 's'} were never reached` });
        if (!(await page.evaluate(skipPast, FOCUSABLE))) { why = 'focus was trapped'; break; }
        f = await page.evaluate(describe);
        ctxCheck();
        if (f.end || f.again) { why = 'focus was trapped'; break; }
      }
      frames = 0;
      stops++; last = { name: f.name, box: f.box };
      const at = (id, level, extra = {}) => findings.push({ id, level, text: f.name, box: f.box, ...extra });
      if (f.tiny) continue;
      if (f.inView) {
        // Same padded box while focused and after blur: identical pixels mean no visible focus indicator.
        const x = Math.max(0, Math.floor(f.vp.x - 6)), y = Math.max(0, Math.floor(f.vp.y - 6));
        const clip = { x, y, width: Math.max(1, Math.min(Math.ceil(f.vp.w + 12), 1440 - x, width - x)), height: Math.max(1, Math.min(Math.ceil(f.vp.h + 12), 900 - y)) };
        const on = await page.screenshot({ clip }).catch(() => null);
        await page.evaluate(() => document.activeElement.blur());
        const off = await page.screenshot({ clip }).catch(() => null);
        await page.evaluate(() => document.querySelector('[data-a11y-cur]')?.focus({ preventScroll: true }));
        if (on && off && on.equals(off)) at('focus-visible', 'fail');
      }
      if (!f.inView || f.covered) at('focus-hidden', 'fail', { note: f.covered ? 'covered by another element' : 'outside the viewport' });
    }
    const left = await page.evaluate(leftovers, FOCUSABLE);
    for (const u of left.unreachable) findings.push({ id: 'keyboard-unreachable', level: 'check', ...u });
    for (const u of left.positive) findings.push({ id: 'positive-tabindex', level: 'check', ...u });
    const count = findings.filter((f) => f.level === 'fail').length, checks = findings.length - count;
    results.push({ path, width, stops, stoppedBecause: why, count, checks, screenshot: `${width}-${slug(path)}.png`, findings });
    console.log(`walk ${width} ${path} ${stops} stops, ${count} fault${count === 1 ? '' : 's'}, ${checks} to check (${why})`);
    if (a.delay) await sleep(Number(a.delay));
  }
  reqs.attempted += log.attempted; reqs.completed += log.completed; reqs.blocked.push(...log.blocked);
  await ctx.close();
}
await browser.close();
save(a, 'walk', [1440, 390], results, { requests: reqs });
