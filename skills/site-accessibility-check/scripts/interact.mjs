// Tests that act on the page, at 1440 wide. TYPE, NEVER SUBMIT: every request that is not GET or HEAD is aborted, every submit event is cancelled,
// Enter is never pressed in a form field and no submit button is clicked, so nothing is sent, ordered or signed up for.
//   2.1.4 character key shortcuts: single letters, digits and punctuation pressed with nothing focused.
//   3.2.2 on input: each select, radio and checkbox is changed; changing it alone must not open a window or load another page.
//   1.4.13 content on hover or focus: stays while the pointer moves onto it, and Escape closes it.
//   3.3.1 / 3.3.3 errors: bad values typed into form fields, then blur; the error must be announced and say how to fix it.
// node interact.mjs --base URL --pages "/,/x" --out DIR [--label before] [--delay ms]
import { chromium } from 'playwright';
import { parseArgs, pageList, contextOptions, visit, sleep, SHOWN, pageUrl, guard, save, row } from './lib.mjs';

const a = parseArgs();
if (!a.base || !a.out) { console.error('usage: interact.mjs --base URL --pages "/,/x" --out DIR [--label before]'); process.exit(1); }

const DIALOGS = '[role=dialog],[aria-modal=true],dialog';
const state = () => ({
  url: location.href.split('#')[0], same: window.__a11yMark === 1, title: document.title,
  active: `${document.activeElement?.tagName}#${document.activeElement?.id}.${document.activeElement?.className}`,
  dialogs: [...document.querySelectorAll('[role=dialog],[aria-modal=true],dialog')].filter((e) => window.__shown(e, true)).length,
  expanded: document.querySelectorAll('[aria-expanded=true]').length,
});
const arm = () => { window.__a11yMark = 1; document.activeElement?.blur?.(); if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) document.activeElement.blur(); };

// Marks everything shown now, so that later "new content" is whatever was not marked.
const markShown = () => {
  document.querySelectorAll('[data-a11y-s],[data-a11y-new]').forEach((e) => { e.removeAttribute('data-a11y-s'); e.removeAttribute('data-a11y-new'); });
  [...document.body.querySelectorAll('*')].slice(0, 6000).forEach((e) => { if (window.__shown(e)) e.setAttribute('data-a11y-s', ''); });
};
const newContent = () => {
  const fresh = [...document.body.querySelectorAll('*')].slice(0, 6000).filter((e) => !e.hasAttribute('data-a11y-s') && window.__shown(e));
  const tops = fresh.filter((e) => !fresh.some((o) => o !== e && o.contains(e))).map((e) => ({ e, r: e.getBoundingClientRect() }))
    .filter(({ e, r }) => r.width >= 24 && r.height >= 10 && ((e.textContent || '').trim() || e.querySelector('img,svg'))).sort((x, y) => y.r.width * y.r.height - x.r.width * x.r.height);
  if (!tops.length) return null;
  const { e, r } = tops[0]; e.setAttribute('data-a11y-new', '');
  const pos = getComputedStyle(e).position;
  return { cx: r.x + r.width / 2, cy: r.y + r.height / 2, overlay: pos === 'absolute' || pos === 'fixed', text: (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50), box: { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) } };
};
const stillShown = () => { const e = document.querySelector('[data-a11y-new]'); return !!e && document.contains(e) && window.__shown(e); };
const label = (e) => `${e.tagName.toLowerCase()} ${(e.getAttribute('aria-label') || e.textContent || e.name || e.id || '').trim().replace(/\s+/g, ' ').slice(0, 40)}`.trim();
const boxOf = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; };

const browser = await chromium.launch();
const ctx = await browser.newContext(contextOptions(1440, { reducedMotion: 'no-preference' }));
await ctx.addInitScript(SHOWN);
const log = await guard(ctx);
const page = await ctx.newPage();
const results = [];
const fresh = async (url) => { await visit(page, url); await page.waitForTimeout(400); await page.evaluate(arm); };

for (const path of pageList(a)) {
  const url = pageUrl(a.base, path);
  const findings = [], seenHover = new Set(), info = { chars: 0, inputs: 0, hoverTried: 0, hoverContent: 0, forms: 0, formsTested: 0, formsInline: 0, formsNative: 0, formsNone: 0 };
  await fresh(url);

  // 2.1.4 character key shortcuts
  const KEYS = [...'abcdefghijklmnopqrstuvwxyz0123456789?/.,;-=[]\\\'`'];
  let s0 = await page.evaluate(state);
  for (const k of KEYS) {
    await page.keyboard.press(k);
    await page.waitForTimeout(60);
    const s1 = await page.evaluate(state);
    info.chars++;
    const diff = s1.url !== s0.url || !s1.same ? 'loaded another page' : s1.dialogs !== s0.dialogs ? 'opened or closed a dialog' : s1.active !== s0.active ? 'moved focus' : s1.expanded !== s0.expanded ? 'opened or closed a menu' : s1.title !== s0.title ? 'changed the page title' : '';
    if (diff) {
      findings.push({ id: 'char-shortcut', level: 'fail', text: `key "${k}"`, note: `pressing the single key "${k}" with nothing focused ${diff}; it needs a way to turn it off, change the key, or only work while a control has focus` });
      await fresh(url); s0 = await page.evaluate(state);
    }
  }

  // 3.2.2 on input
  const inputs = await page.evaluate(() => [...document.querySelectorAll('select,input[type=radio],input[type=checkbox]')].filter((e) => window.__shown(e, true) && !e.disabled).slice(0, 20).map((e, i) => { e.setAttribute('data-a11y-in', i); return i; }));
  for (const i of inputs) {
    const loc = page.locator(`[data-a11y-in="${i}"]`);
    if (!(await loc.count())) continue;
    const before = await page.evaluate(state), pops = log.popups, tries = log.attempted;
    const info2 = await loc.evaluate((e) => ({ name: `${e.tagName.toLowerCase()} ${e.getAttribute('aria-label') || e.labels?.[0]?.textContent?.trim() || e.name || e.id}`.trim().slice(0, 50), box: (() => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; })(), tag: e.tagName, opts: e.options ? [...e.options].filter((o) => !o.disabled).length : 0, cur: e.selectedIndex })).catch(() => null);
    if (!info2) continue;
    const ok = info2.tag === 'SELECT'
      ? info2.opts > 1 && await loc.selectOption({ index: (info2.cur + 1) % info2.opts }, { timeout: 2000 }).then(() => true, () => false)
      : await loc.click({ timeout: 2000 }).then(() => true, () => false);
    if (!ok) continue;
    info.inputs++;
    await page.waitForTimeout(500);
    const after = await page.evaluate(state).catch(() => ({ same: false, url: '', dialogs: 0 }));
    const what = log.attempted > tries ? 'tried to send the form (blocked)' : !after.same || after.url !== before.url ? 'loaded another page' : log.popups > pops ? 'opened a new window' : after.dialogs > before.dialogs ? 'opened a dialog' : '';
    if (what) {
      findings.push({ id: 'input-context-change', level: 'fail', text: info2.name, box: info2.box, note: `changing it ${what} without any warning or button press` });
      await fresh(url);
      await page.evaluate(() => [...document.querySelectorAll('select,input[type=radio],input[type=checkbox]')].filter((e) => window.__shown(e, true) && !e.disabled).slice(0, 20).forEach((e, i) => e.setAttribute('data-a11y-in', i)));
    }
  }
  await fresh(url);

  // 1.4.13 content on hover or focus
  const CAND = '[aria-describedby],[aria-haspopup]:not([aria-haspopup=false]),[data-tooltip],[data-tip],[class*=tooltip i],[class*=tip i],[class*=dropdown i] > a,[class*=dropdown i] > button,nav li > a,nav li > button,header a,header button';
  const cands = await page.evaluate((sel) => [...new Set(document.querySelectorAll(sel))].filter((e) => window.__shown(e)).slice(0, 20).map((e, i) => { e.setAttribute('data-a11y-hv', i); return i; }), CAND);
  for (const i of cands) {
    const loc = page.locator(`[data-a11y-hv="${i}"]`);
    if (!(await loc.count())) continue;
    info.hoverTried++;
    const name = await loc.evaluate(label).catch(() => 'control');
    const found = async (how) => {
      if (how === 'hover') { await page.evaluate(markShown); await loc.hover({ timeout: 2000 }).catch(() => {}); }
      else { await page.mouse.move(2, 2); await page.evaluate(markShown); await loc.focus({ timeout: 2000 }).catch(() => {}); }
      await page.waitForTimeout(280);
      return page.evaluate(newContent);
    };
    for (const how of ['hover', 'focus']) {
      const c = await found(how);
      if (!c) continue;
      if (how === 'hover') {
        info.hoverContent++;
        await page.mouse.move(c.cx, c.cy, { steps: 12 });
        await page.waitForTimeout(280);
        if (!(await page.evaluate(stillShown))) { if (!seenHover.has('p' + c.text)) findings.push({ id: 'hover-not-persistent', level: 'fail', text: name, box: c.box, note: `"${c.text}" disappears when the pointer moves from the trigger onto it, so it cannot be read or zoomed` }), seenHover.add('p' + c.text); continue; }
      }
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
      if ((await page.evaluate(stillShown)) && !seenHover.has('d' + c.text)) findings.push({ id: 'hover-not-dismissible', level: c.overlay ? 'fail' : 'check', text: name, box: c.box, note: `"${c.text}" stays open after Escape (shown by ${how}, pointer and focus not moved)${c.overlay ? '' : '; it may not cover other content'}` }), seenHover.add('d' + c.text);
    }
    await page.mouse.move(2, 2); await page.evaluate(() => document.activeElement?.blur?.());
  }

  // 3.3.1 / 3.3.3 form errors: type bad values, blur, read what appears. Never submit.
  await fresh(url);
  const TEXTY = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]):not([type=file]):not([type=range]):not([type=color]):not([type=search]):not([type=number]):not([type=date]),textarea';
  const forms = await page.evaluate((sel) => [...document.forms].filter((f) => window.__shown(f, true) && !f.matches('[role=search]') && !(f.method === 'get' && (f.querySelector('input[type=search],input[name=q],input[name=s]') || /search/i.test(f.action))) && f.querySelector(`${sel},[required],input[type=radio],input[type=checkbox]`)).slice(0, 4).map((f, i) => { f.setAttribute('data-a11y-form', i); return i; }), TEXTY);
  info.forms = forms.length;
  for (const i of forms) {
    const ids = await page.evaluate(([i, sel]) => [...document.querySelector(`[data-a11y-form="${i}"]`).querySelectorAll(sel)].filter((e) => window.__shown(e, true) && !e.disabled && !e.readOnly).slice(0, 6).map((e, n) => { e.setAttribute('data-a11y-f', `${i}-${n}`); return `${i}-${n}`; }), [i, TEXTY]);
    let kind = 'none', tested = 0;
    for (const id of ids) {
      const loc = page.locator(`[data-a11y-f="${id}"]`);
      const meta = await loc.evaluate((e) => ({ type: e.type, required: e.required || e.getAttribute('aria-required') === 'true', pattern: !!e.pattern, min: e.minLength > 0 })).catch(() => null);
      if (!meta) continue;
      const bad = meta.type === 'email' ? 'not-an-email' : meta.type === 'url' ? 'not a url' : meta.type === 'tel' && meta.pattern ? 'abc' : meta.pattern ? 'x!@#' : meta.min ? 'a' : meta.required ? '' : null;
      if (bad === null) continue;
      tested++;
      // Visible text and live-region text near the field before, then after the bad value and blur.
      const snap = () => loc.evaluate((e) => {
        const scope = e.form || e.closest('section,fieldset,div') || document.body;
        const texts = [...scope.querySelectorAll('*')].filter((x) => window.__shown(x) && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((x) => [...x.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' '));
        const refs = ['aria-describedby', 'aria-errormessage'].flatMap((a) => (e.getAttribute(a) || '').split(/\s+/)).map((i) => document.getElementById(i)).filter((x) => x && window.__shown(x) && x.textContent.trim());
        return { texts, invalid: e.getAttribute('aria-invalid') === 'true', described: refs.map((x) => x.textContent.trim().replace(/\s+/g, ' ')), native: !e.validity.valid, nativeMsg: e.validationMessage,
          live: [...scope.querySelectorAll('[role=alert],[role=status],[aria-live]:not([aria-live=off])')].map((x) => x.textContent.trim()).filter(Boolean) };
      });
      const b = await snap();
      await loc.fill(bad, { timeout: 2000 }).catch(() => {});
      await loc.evaluate((e) => e.blur());
      await page.waitForTimeout(450);
      const af = await snap();
      const fresh1 = af.texts.filter((t) => !b.texts.includes(t));
      const message = af.described[0] || fresh1[0] || '';
      const inline = fresh1.length > 0 || af.invalid || af.described.length > 0 || af.live.some((t) => !b.live.includes(t));
      const meta2 = await loc.evaluate((e) => `${e.tagName.toLowerCase()} ${e.getAttribute('aria-label') || e.labels?.[0]?.textContent?.trim() || e.name || e.id}`.trim().slice(0, 50) ).catch(() => 'field');
      const box = await loc.evaluate(boxOf).catch(() => undefined);
      if (inline) {
        kind = 'inline';
        const announced = af.invalid || af.described.length > 0 || af.live.some((t) => !b.live.includes(t));
        if (!announced) findings.push({ id: 'error-not-announced', level: 'fail', text: meta2, box, note: `an error appears ("${message.slice(0, 60)}") but the field is not marked aria-invalid, not linked with aria-describedby and not in a live region, so a screen reader says nothing` });
        const hint = /\b(enter|include|use|must|should|format|example|e\.g\.|such as|valid|like|add|type|contain|at least|between|digits?|numbers?|letters?|characters?|fill|provide|select|choose|required)\b|@/i;
        if (bad !== '' && (!message || /^(invalid( \w+)?|error|wrong|incorrect|bad( \w+)?|oops.*|try again)[.!]*$/i.test(message) || !hint.test(message))) findings.push({ id: 'error-no-suggestion', level: 'check', text: meta2, box, note: `the error "${message.slice(0, 60)}" does not say how to fix it` });
      } else if (af.native) { if (kind === 'none') kind = 'native'; }
      await loc.fill('', { timeout: 2000 }).catch(() => {});
    }
    if (tested) { info.formsTested++; info[kind === 'inline' ? 'formsInline' : kind === 'native' ? 'formsNative' : 'formsNone']++; }
    else info.formsNone++;
  }
  results.push(row(path, 1440, findings, { info }));
  console.log(`interact 1440 ${path} ${findings.filter((f) => f.level === 'fail').length} faults, ${findings.filter((f) => f.level === 'check').length} to check (${info.chars} keys, ${info.inputs} inputs changed, ${info.hoverTried} hover/focus triggers, ${info.formsTested}/${info.forms} forms typed into)`);
  if (a.delay) await sleep(Number(a.delay));
}
await browser.close();
console.log(`requests: ${log.attempted} non-GET tried and blocked, ${log.completed} got an answer (must be 0)`);
save(a, 'interact', [1440], results, { requests: log });
