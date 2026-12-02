// Scans pages with axe-core (WCAG 2.0/2.1 A and AA) at each width and saves screenshots.
// Add --best-practice to include axe's best-practice rules (heading-order, landmark-one-main, region ...).
// node scan.mjs --base URL --pages "/,/about" | --pages-file pages.json --label before|after|live --out DIR [--widths 1440,390] [--delay ms] [--scheme dark|light]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { parseArgs, pageList, slug, contextOptions, visit, scrollAll, axeSource, TAGS, sleep, pageUrl } from './lib.mjs';

const a = parseArgs();
if (!a.base || !a.out) { console.error('usage: scan.mjs --base URL --pages "/,/x" --label before --out DIR [--widths 1440,390]'); process.exit(1); }
const label = a.label || 'before';
const widths = String(a.widths || '1440,390').split(',').map(Number);
const pages = pageList(a);
const tags = a['best-practice'] ? [...TAGS, 'best-practice'] : TAGS;
const dir = `${a.out}/${label}`;
mkdirSync(dir, { recursive: true });

const browser = await chromium.launch();
const results = [];
for (const width of widths) {
  const ctx = await browser.newContext(contextOptions(width, a.scheme ? { colorScheme: a.scheme } : {}));
  const page = await ctx.newPage();
  for (const path of pages) {
    await visit(page, pageUrl(a.base, path));
    await scrollAll(page);
    await page.addScriptTag({ content: axeSource });
    const violations = await page.evaluate(async (tags) => {
      const r = await axe.run(document, { runOnly: { type: 'tag', values: tags } });
      return r.violations.map((v) => ({
        id: v.id, impact: v.impact, help: v.help, description: v.description, helpUrl: v.helpUrl,
        count: v.nodes.length,
        nodes: v.nodes.slice(0, 40).map((n) => {
          let el = null;
          try { el = document.querySelector(n.target[0]); } catch {}
          const r = el?.getBoundingClientRect();
          const d = n.any[0]?.data || {};
          return {
            target: n.target.join(' '), html: n.html.slice(0, 200),
            text: (el?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60),
            box: r && r.width ? { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) } : null,
            contrast: d.contrastRatio ? { ratio: d.contrastRatio, fg: d.fgColor, bg: d.bgColor, size: d.fontSize } : undefined,
          };
        }),
      }));
    }, tags);
    const file = `${width}-${slug(path)}.png`;
    await page.screenshot({ path: `${dir}/${file}`, fullPage: true });
    const count = violations.reduce((s, v) => s + v.count, 0);
    results.push({ path, width, count, screenshot: file, violations });
    console.log(`${label} ${width} ${path} ${count} fault${count === 1 ? '' : 's'}`);
    if (a.delay) await sleep(Number(a.delay));
  }
  await ctx.close();
}
await browser.close();
writeFileSync(`${dir}/scan.json`, JSON.stringify({ label, bestPractice: !!a['best-practice'], base: a.base, date: new Date().toISOString(), widths, results }, null, 1));
