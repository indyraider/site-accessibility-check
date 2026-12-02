// Finds places a person must judge, at 1440 wide: media, reading order, sensory wording, ways to find pages, headings and labels,
// gesture / drag / motion / pointer handlers (read through the Chrome debugger, DOMDebugger.getEventListeners), CAPTCHA and blocked paste, status messages.
// Nothing is clicked or typed. node flags.mjs --base URL --pages "/,/x" --out DIR [--label before] [--delay ms]
import { chromium } from 'playwright';
import { parseArgs, pageList, contextOptions, visit, scrollAll, sleep, SHOWN, pageUrl, save, row } from './lib.mjs';

const a = parseArgs();
if (!a.base || !a.out) { console.error('usage: flags.mjs --base URL --pages "/,/x" --out DIR [--label before]'); process.exit(1); }

// Runs in the page. Returns findings plus counts of what exists (info), so "nothing found" can be told apart from "nothing there".
const scanDom = () => {
  const out = [], info = { media: 0, decorativeVideo: 0, password: 0, captcha: 0, waysSearch: 0, waysSitemap: 0, waysNav: 0 };
  const shown = (e) => window.__shown(e, true);
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; };
  const txt = (e) => (e.textContent || '').trim().replace(/\s+/g, ' ');
  const by = (e) => (e.getAttribute('aria-labelledby') || '').split(/\s+/).map((i) => txt(document.getElementById(i) || e)).join(' ').trim();
  const name = (e) => (e.getAttribute('aria-label') || (e.getAttribute('aria-labelledby') ? by(e) : '') || txt(e) || e.getAttribute('alt') || e.getAttribute('title') || '').trim();
  const add = (id, e, note, extra = {}) => { if (out.filter((f) => f.id === id).length < 12) out.push({ id, level: 'check', text: `${e.tagName.toLowerCase()} ${txt(e).slice(0, 50)}`.trim(), box: box(e), note, ...extra }); };
  const nearby = (e) => { let n = e; for (let i = 0; i < 4 && n.parentElement && n.parentElement !== document.body; i++) n = n.parentElement; return n; };

  // Media (1.2.1, 1.2.2, 1.2.3, 1.2.5)
  const PLAYER = /youtube|youtu\.be|vimeo|wistia|brightcove|jwplayer|dailymotion|spotify|soundcloud|podcast|loom|twitch|player/i;
  for (const m of document.querySelectorAll('audio,video')) {
    if (!shown(m) && !m.controls) continue;
    info.media++;
    const near = nearby(m), nt = near.textContent || '';
    const transcript = /transcript/i.test(nt) || !!near.querySelector('a[href*=transcript i]');
    if (m.tagName === 'VIDEO' && m.muted && m.autoplay && !m.controls) { info.decorativeVideo++; continue; }
    if (m.tagName === 'AUDIO') { if (!transcript) add('media-audio-transcript', m, 'audio with no transcript link nearby'); continue; }
    const tracks = [...m.querySelectorAll('track')].map((t) => t.kind);
    if (!tracks.some((k) => k === 'captions' || k === 'subtitles')) add('media-video-captions', m, 'video with no captions track');
    const described = tracks.includes('descriptions') || /audio.?description|described version/i.test(nt);
    if (!described && !transcript) add('media-video-no-alternative', m, 'video with no transcript, description track or description link nearby');
    if (!described) add('media-video-no-description', m, 'video with no audio description track or link nearby');
  }
  for (const f of document.querySelectorAll('iframe,object,embed')) {
    if (!shown(f) || !PLAYER.test(f.src || f.data || '') || /recaptcha|hcaptcha|turnstile/i.test(f.src || '')) continue;
    info.media++;
    add('media-embed', f, `embedded player ${(f.src || f.data || '').slice(0, 60)}: check captions, description and transcript by hand`);
  }

  // Visual order differs from source order (1.3.2)
  const FOC = 'a[href],button,input,select,textarea,[tabindex]';
  for (const c of document.body.querySelectorAll('*')) {
    if (out.filter((f) => f.id === 'reading-order').length >= 8) break;
    const cs = getComputedStyle(c);
    if (!/flex|grid/.test(cs.display)) continue;
    const kids = [...c.children].filter((k) => shown(k) && (txt(k) || k.matches(FOC) || k.querySelector(FOC)));
    if (kids.length < 2) continue;
    const cause = /reverse/.test(cs.flexDirection) ? `flex-direction: ${cs.flexDirection}` : kids.some((k) => getComputedStyle(k).order !== '0') ? 'CSS order' : kids.some((k) => getComputedStyle(k).position === 'absolute') ? 'absolute positioning' : '';
    if (!cause) continue;
    const rects = kids.map((k) => k.getBoundingClientRect());
    const vis = kids.map((_, i) => i).sort((i, j) => Math.abs(rects[i].top - rects[j].top) > 8 ? rects[i].top - rects[j].top : rects[i].left - rects[j].left);
    if (vis.some((v, i) => v !== i)) add('reading-order', c, `${cause}: the order on screen differs from the order in the source`);
  }

  // Sensory wording (1.3.3)
  const COLOUR = '(red|green|blue|yellow|orange|purple|pink|grey|gray|black|white)';
  const SENSORY = new RegExp(`\\b((on|at|to|in) the (left|right|top|bottom)(-hand)?( side| corner| column| menu| of the (page|screen))?|(round|square|circular|rectangular|triangular|large|big|small) (button|icon|box|link)|(click|press|tap|select|choose|use) the ${COLOUR}|${COLOUR} (button|link|icon|box|arrow)|(see|use|click|press|tap|select|read) the (form|button|link|menu|image|box|field) (above|below)|(above|below) (button|link|menu|image|form|field|icon|box))\\b`, 'i');
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n && out.filter((f) => f.id === 'sensory-wording').length < 10; n = walker.nextNode()) {
    const p = n.parentElement;
    if (!p || /SCRIPT|STYLE|NOSCRIPT|TEXTAREA/.test(p.tagName) || !shown(p)) continue;
    const m = n.textContent.match(SENSORY);
    if (m) add('sensory-wording', p, `"${m[0]}"`);
  }

  // Ways to find pages (2.4.5)
  info.waysSearch = document.querySelectorAll('[role=search],input[type=search],form[action*=search i],input[name=q],input[name=s]').length ? 1 : 0;
  info.waysSitemap = [...document.querySelectorAll('a[href]')].some((l) => /sitemap|site map/i.test(l.getAttribute('href') + ' ' + txt(l))) ? 1 : 0;
  info.waysNav = [...document.querySelectorAll('nav,[role=navigation],[id*=nav i],[class*=nav i],[id*=menu i],[class*=menu i]')].some((n) => n.querySelectorAll('a[href]').length >= 3) ? 1 : 0;

  // Headings and labels (2.4.6)
  const VAGUE = /^(more|click here|click|here|details|read more|read|learn more|link|info|tap here|see more|view more|more info|more details|this|this link)\.?$/i;
  const heads = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')].filter((h) => h.checkVisibility() && !h.closest('[inert],[aria-hidden="true"]'));
  const seen = {};
  for (const h of heads) {
    const t = name(h).toLowerCase();
    if (!t && !h.querySelector('img[alt]:not([alt=""])')) add('heading-empty', h, 'heading with no text');
    else if (VAGUE.test(t)) add('label-vague', h, `heading "${t}"`);
    else if (t.length > 2) (seen[h.tagName + t] ||= []).push(h);
  }
  for (const list of Object.values(seen)) if (list.length > 1) add('heading-duplicate', list[1], `"${txt(list[1]).slice(0, 40)}" is used as a heading ${list.length} times`);
  for (const l of document.querySelectorAll('a[href],button,[role=button],label,legend')) {
    if (!shown(l)) continue;
    const t = name(l);
    if (VAGUE.test(t)) add('label-vague', l, `"${t}" does not say what it is for`);
  }

  // Sign-in (3.3.8)
  for (const p of document.querySelectorAll('input[type=password]')) {
    if (!shown(p)) continue;
    info.password++;
    if (!p.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: new DataTransfer() }))) add('auth-paste-blocked', p, 'pasting into the password field is blocked');
    if (p.getAttribute('autocomplete') === 'off' || p.form?.getAttribute('autocomplete') === 'off') add('auth-autocomplete-off', p, 'autocomplete is off on the password field');
  }
  const cap = [...document.querySelectorAll('iframe[src*=recaptcha i],iframe[src*=hcaptcha i],iframe[src*=turnstile i],iframe[src*=captcha i],.g-recaptcha,.h-captcha,.cf-turnstile,[data-sitekey],img[src*=captcha i],[class*=captcha i],[id*=captcha i],[src*=funcaptcha i],[src*=arkoselabs i]')];
  if (cap.length) { info.captcha = cap.length; add('auth-captcha', cap[0], 'a CAPTCHA is present; is there a way in that does not need solving a puzzle?'); }

  // Status messages without a live region (4.1.3)
  const LIVE = '[role=status],[role=alert],[role=log],[aria-live]:not([aria-live=off])';
  const STATUS = '[class*=toast i],[class*=snackbar i],[class*=notification i],[class*=flash-message i],[class*=alert i],[class*=cart-count i],[class*=cart-bubble i],[class*=cart-counter i],[class*=minicart-count i],[class*=notice i],[id*=toast i]';
  for (const s of document.querySelectorAll(STATUS)) {
    if (!shown(s) || !txt(s) || txt(s).length > 200 || s.closest(LIVE) || s.querySelector(`${LIVE},input,select,textarea,form`) || s.matches('[role=alertdialog],[role=dialog],dialog')) continue;
    add('status-no-live', s, 'message or counter that can change, with no role=status, role=alert or aria-live');
  }
  return { findings: out, info };
};

const browser = await chromium.launch();
const results = [];
const ctx = await browser.newContext(contextOptions(1440, { reducedMotion: 'no-preference' }));
await ctx.addInitScript(SHOWN);
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const DOWN = ['mousedown', 'pointerdown', 'touchstart'], MOVE = ['touchmove', 'pointermove', 'mousemove'], GEST = ['gesturestart', 'gesturechange', 'gestureend'], MOTION = ['devicemotion', 'deviceorientation'];
const NOTABLE = new Set([...DOWN, ...MOVE, ...GEST, ...MOTION, 'dragstart', 'drag']);
// What the browser says is listening for events. Returns [{ types, el: {...description} }] for the interesting ones.
const listeners = async () => {
  const ev = async (expression) => (await cdp.send('Runtime.evaluate', { expression, objectGroup: 'a11y' })).result;
  const arr = await ev('Array.from(document.querySelectorAll("*")).slice(0, 8000)');
  const props = (await cdp.send('Runtime.getProperties', { objectId: arr.objectId, ownProperties: true })).result.filter((p) => /^\d+$/.test(p.name) && p.value?.objectId).map((p) => p.value.objectId);
  const win = (await ev('window')).objectId, doc = (await ev('document')).objectId;
  const found = [];
  const look = async (objectId, isRoot) => {
    const ls = (await cdp.send('DOMDebugger.getEventListeners', { objectId })).listeners;
    const types = new Set(ls.map((l) => l.type).filter((t) => NOTABLE.has(t)));
    if (types.size) found.push({ objectId, types: [...types], isRoot });
  };
  await look(win, true); await look(doc, true);
  for (let i = 0; i < props.length; i += 100) await Promise.all(props.slice(i, i + 100).map((o) => look(o, false).catch(() => {})));
  for (const f of found) {
    f.el = f.isRoot ? { tag: 'WINDOW' } : (await cdp.send('Runtime.callFunctionOn', { objectId: f.objectId, returnByValue: true, functionDeclaration: `function () {
      const cs = getComputedStyle(this), r = this.getBoundingClientRect();
      return { tag: this.tagName, shown: window.__shown(this, true), text: (this.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 50),
        interactive: this.matches('a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=switch],[role=checkbox]') || cs.cursor === 'pointer',
        box: { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) } }; }` })).result.value;
  }
  return found;
};

for (const path of pageList(a)) {
  await visit(page, pageUrl(a.base, path));
  await scrollAll(page);
  const { findings, info } = await page.evaluate(scanDom);
  info.ways = info.waysSearch + info.waysSitemap + info.waysNav;
  info.auth = info.password + info.captcha;
  if (info.ways < 2) findings.push({ id: 'few-ways', level: 'check', text: 'this page', note: `only ${info.ways} way to find pages found (${[info.waysNav && 'menu', info.waysSearch && 'search', info.waysSitemap && 'site map link'].filter(Boolean).join(', ') || 'none'}); a second way is needed` });
  Object.assign(info, { gesture: 0, drag: 0, pointerDown: 0, motion: 0 });
  const add = (id, e, note) => { if (findings.filter((f) => f.id === id).length < 12) findings.push({ id, level: 'check', text: `${e.tag.toLowerCase()} ${e.text || ''}`.trim(), box: e.box, note }); };
  try {
    for (const f of await listeners()) {
      const t = f.types, e = f.el;
      if (t.some((x) => MOTION.includes(x))) { info.motion++; add('motion-actuation', e, `listens for ${t.filter((x) => MOTION.includes(x)).join(', ')}: is there another way to do the same thing?`); continue; }
      if (f.isRoot || !e.shown || /^(HTML|BODY)$/.test(e.tag)) continue;
      if (t.some((x) => ['touchmove', ...GEST].includes(x))) { info.gesture++; add('gesture-handler', e, `listens for ${t.filter((x) => ['touchmove', ...GEST].includes(x)).join(', ')}: swipe or pinch needs a single-tap alternative`); }
      if (t.includes('dragstart') || t.includes('drag') || (t.some((x) => DOWN.includes(x)) && t.some((x) => MOVE.includes(x)))) { info.drag++; add('drag-handler', e, 'can be dragged: needs a way to do it without dragging'); }
      if (e.interactive && t.some((x) => DOWN.includes(x))) { info.pointerDown++; add('pointer-down-activation', e, `acts on ${t.filter((x) => DOWN.includes(x)).join(', ')} (the moment of pressing), so a slip cannot be cancelled`); }
    }
  } catch (e) { console.error(`flags: event listeners could not be read on ${path} (${e.message})`); findings.push({ id: 'listeners-unread', level: 'check', text: 'this page', note: 'the browser would not list event listeners' }); }
  const dom = await page.evaluate(() => ({
    drag: document.querySelectorAll('[draggable=true],input[type=range],[role=slider],[class*=swiper i],[class*=slick i],[class*=carousel i],[class*=flickity i],[class*=splide i],[class*=embla i]').length,
  }));
  if (dom.drag) {
    const els = await page.evaluate(() => [...document.querySelectorAll('[draggable=true],input[type=range],[role=slider],[class*=swiper i],[class*=slick i],[class*=carousel i],[class*=flickity i],[class*=splide i],[class*=embla i]')].filter((e) => window.__shown(e, true)).slice(0, 8).map((e) => { const r = e.getBoundingClientRect(); return { tag: e.tagName, text: (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40), box: { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) }, kind: e.draggable ? 'draggable item' : e.type === 'range' || e.getAttribute('role') === 'slider' ? 'slider' : 'carousel' }; }));
    for (const e of els) { info.drag++; add('drag-handler', e, `${e.kind}: needs a way to do it without dragging`); }
  }
  results.push(row(path, 1440, findings, { info }));
  console.log(`flags 1440 ${path} ${findings.length} place${findings.length === 1 ? '' : 's'} to look at (media ${info.media}, ways to find pages ${info.ways}, sign-in fields ${info.password}, drag ${info.drag}, gesture ${info.gesture})`);
  if (a.delay) await sleep(Number(a.delay));
}
await browser.close();
save(a, 'flags', [1440], results);
