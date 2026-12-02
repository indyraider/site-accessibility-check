// Compares the scanned pages with each other, at 1440 wide. Needs at least 2 pages; with one page the three rows become "Do by hand".
//   3.2.3 consistent navigation: header, menu and footer links keep the same relative order on every page.
//   3.2.4 consistent identification: the same link or field is named the same way on every page.
//   3.2.6 consistent help: contact, help, FAQ, chat and phone sit in the same place and order on every page.
// Nothing is clicked or typed. node site.mjs --base URL --pages "/,/x" --out DIR [--label before] [--delay ms]
import { chromium } from 'playwright';
import { parseArgs, pageList, contextOptions, visit, scrollAll, sleep, SHOWN, pageUrl, save, row } from './lib.mjs';

const a = parseArgs();
if (!a.base || !a.out) { console.error('usage: site.mjs --base URL --pages "/,/x" --out DIR [--label before]'); process.exit(1); }

const extract = () => {
  const shown = (e) => window.__shown(e, true);
  const txt = (e) => (e.textContent || '').trim().replace(/\s+/g, ' ');
  const nameOf = (e) => (e.getAttribute('aria-label') || txt(e) || e.querySelector('img[alt]')?.getAttribute('alt') || e.getAttribute('title') || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const norm = (h) => { try { const u = new URL(h, location.href); return u.origin === location.origin ? u.pathname.replace(/(.)\/$/, '$1') + u.search : u.href; } catch { return null; } };
  const regionOf = (e) => e.closest('footer,[role=contentinfo]') ? 'footer' : e.closest('header,[role=banner]') ? 'header' : e.closest('nav,[role=navigation]') ? 'menu' : e.closest('main,[role=main]') ? 'main' : 'other';
  const links = [...document.querySelectorAll('a[href]')].filter(shown).map((e) => ({ href: norm(e.getAttribute('href')), name: nameOf(e), region: regionOf(e) })).filter((l) => l.href && !/^#|^javascript:/i.test(l.href) && l.name);
  const fields = [...document.querySelectorAll('input[name],select[name],textarea[name]')].filter((e) => shown(e) && e.type !== 'hidden').map((e) => ({ key: `${e.type}:${e.name}`, name: (e.labels?.[0] ? txt(e.labels[0]) : e.getAttribute('aria-label') || e.placeholder || '').toLowerCase() })).filter((f) => f.name);
  const KINDS = { contact: /\b(contact( us)?|get in touch|email us|write to us)\b/i, faq: /\bfaqs?\b|frequently asked/i, help: /\b(help( centre| center)?|support|customer (service|care))\b/i, chat: /\b(live )?chat\b|messenger|whatsapp/i, phone: /^tel:|\bcall us\b|\(\d{3}\) ?\d{3}-\d{4}|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/i };
  const help = [];
  for (const e of document.querySelectorAll('a[href],button,[role=button],iframe,[class*=chat i],[id*=chat i]')) {
    if (!shown(e)) continue;
    const s = `${e.getAttribute('href') || ''} ${e.tagName === 'IFRAME' ? e.src : ''} ${nameOf(e)}`;
    const chatWidget = e.tagName === 'IFRAME' ? /chat|intercom|zendesk|drift|tawk|crisp|hubspot/i.test(e.src) : !/^(A|BUTTON)$/.test(e.tagName) && /chat/i.test(`${e.className} ${e.id}`);
    for (const [k, re] of Object.entries(KINDS)) if ((re.test(s) || (k === 'chat' && chatWidget)) && !help.some((h) => h.kind === k)) { let fixed = false; for (let p = e; p; p = p.parentElement) if (getComputedStyle(p).position === 'fixed') fixed = true; help.push({ kind: k, region: fixed ? 'floating' : regionOf(e) }); }
  }
  return { links, fields, help };
};

const browser = await chromium.launch();
const ctx = await browser.newContext(contextOptions(1440, { reducedMotion: 'no-preference' }));
await ctx.addInitScript(SHOWN);
const page = await ctx.newPage();
const pages = pageList(a), data = [];
for (const path of pages) {
  await visit(page, pageUrl(a.base, path));
  await scrollAll(page);
  data.push({ path, ...(await page.evaluate(extract)) });
  if (a.delay) await sleep(Number(a.delay));
}
await browser.close();

const findings = [], info = { pages: pages.length, helpKinds: new Set(data.flatMap((d) => d.help.map((h) => h.kind))).size };
const add = (id, level, text, note) => findings.push({ id, level, text, note });
if (pages.length >= 2) {
  const first = data[0];
  // Relative order of the links two pages share, per region. Only runs where they share 3 or more.
  for (const d of data.slice(1)) for (const region of ['header', 'menu', 'footer']) {
    const seq = (x) => [...new Set(x.links.filter((l) => l.region === region).map((l) => l.href))];
    const s1 = seq(first), s2 = seq(d), common = s1.filter((h) => s2.includes(h));
    if (common.length < 3) continue;
    const o1 = common, o2 = s2.filter((h) => common.includes(h));
    if (o1.join('|') !== o2.join('|')) add('nav-inconsistent', 'fail', `${region} links`, `the shared ${region} links are in a different order on ${first.path} and ${d.path}: ${o1.slice(0, 5).join(', ')} against ${o2.slice(0, 5).join(', ')}`);
  }
  // Same link, same name. Names compared as sets per page, so a page that names one address two ways is not blamed.
  const byHref = new Map();
  for (const d of data) for (const l of d.links) { const m = byHref.get(l.href) || new Map(); const s = m.get(d.path) || { names: new Set(), regions: new Set() }; s.names.add(l.name); s.regions.add(l.region); m.set(d.path, s); byHref.set(l.href, m); }
  for (const [href, m] of byHref) {
    if (m.size < 2) continue;
    const sets = [...m.values()];
    if ([...sets[0].names].some((n) => sets.every((s) => s.names.has(n)))) continue;
    // Only header, menu and footer links are compared: link text in the page body names the story or product, which differs by design.
    if (!sets.every((s) => [...s.regions].some((r) => r !== 'main' && r !== 'other'))) continue;
    add('inconsistent-identification', 'fail', href, `the same link is named ${[...m].map(([p, s]) => `"${[...s.names][0]}" on ${p}`).join(' and ')}`);
  }
  const byField = new Map();
  for (const d of data) for (const f of d.fields) { const m = byField.get(f.key) || new Map(); m.set(d.path, f.name); byField.set(f.key, m); }
  for (const [key, m] of byField) if (m.size > 1 && new Set(m.values()).size > 1) add('inconsistent-identification', 'check', `field ${key}`, `the same field is labelled ${[...m].map(([p, n]) => `"${n}" on ${p}`).join(' and ')}`);
  // Help: the same kind of help in the same region, and the kinds in the same order.
  const kinds = new Map();
  for (const d of data) for (const h of d.help) { const m = kinds.get(h.kind) || new Map(); m.set(d.path, h.region); kinds.set(h.kind, m); }
  for (const [kind, m] of kinds) if (m.size > 1 && new Set(m.values()).size > 1) add('help-inconsistent', 'fail', `${kind} help`, `${kind} help is in a different place on different pages: ${[...m].map(([p, r]) => `${r} on ${p}`).join(', ')}`);
  for (const d of data.slice(1)) {
    const common = first.help.map((h) => h.kind).filter((k) => d.help.some((h) => h.kind === k));
    if (common.length > 1 && common.join() !== d.help.map((h) => h.kind).filter((k) => common.includes(k)).join()) add('help-inconsistent', 'fail', 'help order', `help links come in a different order on ${first.path} (${common.join(', ')}) and ${d.path}`);
  }
}
console.log(`site ${pages.length} page${pages.length === 1 ? '' : 's'} compared: ${findings.filter((f) => f.level === 'fail').length} faults, ${findings.filter((f) => f.level === 'check').length} to check${pages.length < 2 ? ' (needs 2 or more pages)' : ''}; help kinds found: ${info.helpKinds}`);
save(a, 'site', [1440], [row(pages[0], 1440, findings, { info })]);
