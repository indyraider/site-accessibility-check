---
name: site-accessibility-check
description: Scan a website for accessibility faults and produce a before/after report. Use for "accessibility audit", "accessibility scan", "accessibility check", "WCAG", "ADA compliance", "colour contrast", "contrast check", "keyboard navigation", "focus trap", "screen reader", "alt text", or "is my site accessible".
---

# Site accessibility check

Scans pages with axe-core (WCAG 2.0, 2.1 and 2.2, levels A and AA), tests keyboard focus in menus and dialogs, walks the page with Tab, tests reflow, text spacing and moving content, and builds one HTML report. Works on any site. All scripts are in `scripts/` next to this file; run them from this skill folder.

## Safety lines

- Basic-auth credentials come only from the environment variables `A11Y_USER` and `A11Y_PASS`. Never type a password into a browser, never print it, never write it to a file.
- Never push, deploy or commit without the owner's clear yes. Commit only your own files.
- On a live site, scan a short page list, one page at a time, with `--delay 3000`. If the site returns 403 or 429 (bot protection), the scripts stop. Do not try to get around it; tell the owner.
- Automatic checks find only part of the problems. The report must say that a person using a keyboard and a screen reader should still test.

## Steps

1. **Ask the owner** (use the question tool if available): the site address (local, staging or live); which pages, or pick one page per template from `<site>/sitemap.xml` (home, a list page, a detail page, an article, a form page); whether the site has a password (if yes, tell them to set `A11Y_USER` and `A11Y_PASS` in their shell, then confirm); whether they have the site's code (fix mode) or not (report-only mode, for hosted themes they cannot edit).
2. **Set up once**: `npm install && npx playwright install chromium` in this skill folder. Needs Node 18+. Check `npm run selftest` passes if anything looks wrong.
3. **Baseline, label `before`**, runs all five tests in order:
   `node scripts/check.mjs --base URL --pages "/,/about" --label before --out ./a11y-out`
   Add `--pages-file pages.json` (a JSON array of paths) for long lists, `--delay 3000` on live sites, `--open "css selector"` (repeatable) for extra menu openers, and `--best-practice` for axe's best-practice rules (heading-order, landmark-one-main, region; off by default). A script that crashes does not stop the others; a 403 or 429 stops the whole run. The tests, which can also be run alone with the same arguments:
   - `scan.mjs`: axe-core rules at 1440 and 390 wide (reduced motion, scrolled to the bottom first), plus full-page screenshots.
   - `keys.mjs`: at 390 wide, opens each menu, filter or dialog; modal panels must trap Tab and Shift+Tab, close on Escape and return focus (a Shift+Tab right after opening that escapes is the common real fault), while inline accordions and dropdowns are reported as INFO and never fail.
   - `walk.mjs`: presses Tab through the whole page at 1440 and 390 and flags missing focus indicators, focus hidden behind sticky bars, unreachable clickable elements and positive tabindex.
   - `layout.mjs`: reflow at 320px wide and text spacing (WCAG 1.4.12) at 1440 and 390.
   - `motion.mjs`: things that move for more than 5 seconds with no pause or stop button.
4. **Look at the scan output** for crashes or "none found" lines before building the report.
5. **Build the report**: `node scripts/report.mjs --out ./a11y-out`, then open `a11y-out/report/index.html` and show it to the owner. Report-only mode stops here; give them the by-rule fixes from `references/fixes.md` to pass to whoever edits the site.
6. **Fix mode**: group faults by root cause and fix shared components and design tokens first, then single pages. Read `references/fixes.md` when fixing. Invisible fixes (labels, alt text, aria, focus order) may ship after the project's tests pass. Anything that changes how a page looks (colour, size, layout) must first be shown as before/after pairs and wait for the owner's clear yes. Afterwards scan the local copy again with `--label after` (`check.mjs --label after`), re-run `report.mjs`, and check with a script that every changed line differs only in the intended way (for example a diff that shows only an opacity number changed).
7. **After it ships**, scan the live site with `check.mjs --label live --delay 3000` (short page list), re-run `report.mjs`, and tell the owner the before, after and live totals.

Read `references/fixes.md` when fixing.
