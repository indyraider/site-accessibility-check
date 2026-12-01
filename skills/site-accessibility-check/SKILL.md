---
name: site-accessibility-check
description: Scan a website for accessibility faults and produce a before/after report. Use for "accessibility audit", "accessibility scan", "accessibility check", "WCAG", "ADA compliance", "colour contrast", "contrast check", "keyboard navigation", "focus trap", "screen reader", "alt text", or "is my site accessible".
---

# Site accessibility check

Scans pages with axe-core (WCAG 2.0 and 2.1, levels A and AA), tests keyboard focus in menus and dialogs, and builds one HTML report. Works on any site. All scripts are in `scripts/` next to this file; run them from this skill folder.

## Safety lines

- Basic-auth credentials come only from the environment variables `A11Y_USER` and `A11Y_PASS`. Never type a password into a browser, never print it, never write it to a file.
- Never push, deploy or commit without the owner's clear yes. Commit only your own files.
- On a live site, scan a short page list, one page at a time, with `--delay 3000`. If the site returns 403 or 429 (bot protection), the scripts stop. Do not try to get around it; tell the owner.
- Automatic checks find only part of the problems. The report must say that a person using a keyboard and a screen reader should still test.

## Steps

1. **Ask the owner** (use the question tool if available): the site address (local, staging or live); which pages, or pick one page per template from `<site>/sitemap.xml` (home, a list page, a detail page, an article, a form page); whether the site has a password (if yes, tell them to set `A11Y_USER` and `A11Y_PASS` in their shell, then confirm); whether they have the site's code (fix mode) or not (report-only mode, for hosted themes they cannot edit).
2. **Set up once**: `npm install && npx playwright install chromium` in this skill folder. Needs Node 18+. Check `npm run selftest` passes if anything looks wrong.
3. **Baseline scan**, label `before`:
   `node scripts/scan.mjs --base URL --pages "/,/about" --label before --out ./a11y-out`
   Add `--pages-file pages.json` (a JSON array of paths) for long lists, `--widths 1440,390` is the default. `--best-practice` also runs axe's best-practice rules (heading-order, landmark-one-main, region); it is off by default. It scrolls each page to the bottom first, uses reduced motion, and saves a full-page screenshot.
4. **Keyboard test** at 390px wide:
   `node scripts/keys.mjs --base URL --pages "/,/about" --label before --out ./a11y-out [--open "css selector" ...]`
   It finds buttons that are really on screen with `aria-expanded`, `aria-controls` or `aria-haspopup` and clicks each. Modal panels (dialog, `aria-modal`, `<dialog>`, or covering 60% of the screen) get PASS/FAIL: Shift+Tab then Tab (items + 2) times must keep focus inside, Escape must close the panel and return focus to the opener (a Shift+Tab right after opening that escapes is the common real fault), while inline accordions and dropdowns are reported as INFO and never fail.
5. **Build the report**: `node scripts/report.mjs --out ./a11y-out`, then open `a11y-out/report/index.html` and show it to the owner. Report-only mode stops here; give them the by-rule fixes from `references/fixes.md` to pass to whoever edits the site.
6. **Fix mode**: group faults by root cause and fix shared components and design tokens first, then single pages. Read `references/fixes.md` when fixing. Invisible fixes (labels, alt text, aria, focus order) may ship after the project's tests pass. Anything that changes how a page looks (colour, size, layout) must first be shown as before/after pairs and wait for the owner's clear yes. Afterwards scan the local copy again with `--label after` (and `keys.mjs --label after`), re-run `report.mjs`, and check with a script that every changed line differs only in the intended way (for example a diff that shows only an opacity number changed).
7. **After it ships**, scan the live site with `--label live --delay 3000` (short page list), re-run `report.mjs`, and tell the owner the before, after and live totals.

Read `references/fixes.md` when fixing.
