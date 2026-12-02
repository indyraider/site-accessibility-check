---
name: site-accessibility-check
description: Scan a website against all 55 WCAG 2.2 Level A and AA success criteria and produce a before/after report with a status for every criterion. Use for "accessibility audit", "accessibility scan", "accessibility check", "WCAG", "ADA compliance", "colour contrast", "contrast check", "keyboard navigation", "focus trap", "screen reader", "alt text", or "is my site accessible".
---

# Site accessibility check

Accounts for all 55 WCAG 2.2 Level A and AA success criteria. Nine tests run for each label (axe-core, keyboard menus and dialogs, Tab walk, reflow and text spacing, moving and flashing content, cross-page consistency, typing and hovering, orientation and contrast and OCR, places a person must judge), and one HTML report gives every criterion a status (Pass, Fail, Look at these, Do by hand, Not present), the evidence, and what a person must still do. Works on any site. All scripts are in `scripts/` next to this file; run them from this skill folder.

## Safety lines

- Basic-auth credentials come only from the environment variables `A11Y_USER` and `A11Y_PASS`. Never type a password into a browser, never print it, never write it to a file.
- Never push, deploy or commit without the owner's clear yes. Commit only your own files.
- On a live site, scan a short page list, one page at a time, with `--delay 3000`. If the site returns 403 or 429 (bot protection), the scripts stop. Do not try to get around it; tell the owner.
- **Type, never submit.** Every test that types, clicks or presses keys runs through `guard()` in `lib.mjs`: every request that is not GET or HEAD is aborted, every submit event is cancelled, dialogs are dismissed and pop-ups closed. Enter is never pressed in a form field and no submit button is clicked. Keep this when adding tests, and never turn it off. The JSON results keep a `requests` log (attempted and completed non-GET requests; completed must be 0).
- An automatic check never proves a site is accessible or meets WCAG. Pass means the automatic part found nothing. The report must say that a person using a keyboard and a screen reader should still test, and each row lists what they must do.

## Steps

1. **Ask the owner** (use the question tool if available): the site address (local, staging or live); which pages, or pick one page per template from `<site>/sitemap.xml` (home, a list page, a detail page, an article, a form page); whether the site has a password (if yes, tell them to set `A11Y_USER` and `A11Y_PASS` in their shell, then confirm); whether they have the site's code (fix mode) or not (report-only mode, for hosted themes they cannot edit).
2. **Set up once**: `npm install && npx playwright install chromium` in this skill folder. Needs Node 18+. Check `npm run selftest` passes if anything looks wrong.
3. **Baseline, label `before`**, runs all nine tests in order and prints a coverage line (counts of Pass, Fail, Look at these, Do by hand and Not present, adding up to 55):
   `node scripts/check.mjs --base URL --pages "/,/about" --label before --out ./a11y-out`
   Scan at least two pages (consistent navigation, identification and help need two; with one page those three rows say Do by hand). Add `--pages-file pages.json` (a JSON array of paths) for long lists, `--delay 3000` on live sites, `--open "css selector"` (repeatable) for extra menu openers, `--best-practice` for axe's best-practice rules (heading-order, landmark-one-main, region; off by default), and `--quick` to skip the two slow tests (OCR for images of text, flash detection; those two rows then say Do by hand). A script that crashes does not stop the others; a 403 or 429 stops the whole run. Time: about 45 seconds per page with everything on and about 42 with `--quick` (measured on the W3C demo; `--delay 3000` adds about 3 seconds per page per script). The tests, which can also be run alone with the same arguments:
   - `scan.mjs`: axe-core rules at 1440 and 390 wide (reduced motion, scrolled to the bottom first), plus full-page screenshots. The axe rules feed about 21 criteria.
   - `keys.mjs`: at 390 wide, opens each menu, filter or dialog; modal panels must trap Tab and Shift+Tab, close on Escape and return focus; inline accordions and dropdowns are INFO and never fail.
   - `walk.mjs`: presses Tab through the page at 1440 and 390: focus indicator (2.4.7), focus hidden (2.4.11), unreachable clickable elements (2.1.1), positive tabindex (2.4.3), keyboard traps (2.1.2), focus that opens a window or dialog (3.2.1).
   - `layout.mjs`: reflow at 320px wide (1.4.10) and text spacing (1.4.12).
   - `motion.mjs`: things that move for more than 5 seconds with no pause button (2.2.2), and 3 seconds of screen recording per page for regions that flash (2.3.1).
   - `site.mjs`: compares pages: navigation order, link and field names, help links (3.2.3, 3.2.4, 3.2.6).
   - `interact.mjs`: single-key shortcuts (2.1.4), changing selects, checkboxes and radios (3.2.2), hover and focus content (1.4.13), bad values typed into forms then blur, never submitted (3.3.1, 3.3.3).
   - `visual.mjs`: orientation at 390x844 and 844x390 (1.3.4), non-text contrast of borders, icons and focus outlines (1.4.11), OCR of images (1.4.5).
   - `flags.mjs`: lists places a person must judge: media (1.2.x), reading order (1.3.2), sensory wording (1.3.3), ways to find pages (2.4.5), headings and labels (2.4.6), gesture, drag, pointer and motion handlers read through the Chrome debugger (2.5.1, 2.5.2, 2.5.4, 2.5.7), CAPTCHA and blocked paste (3.3.8), status messages without a live region (4.1.3).
   `criteria.mjs` holds the 55 criteria and what feeds each; `coverage.mjs` turns results into statuses. Three criteria have no software check at all (1.2.4 live captions, 3.3.4, 3.3.7) and say Do by hand.
4. **Look at the scan output** for crashes or "none found" lines before building the report.
5. **Build the report**: `node scripts/report.mjs --out ./a11y-out`, then open `a11y-out/report/index.html` and show it to the owner. It has the 55-row table, the faults with before and after pictures, and a by-hand checklist grouped into sittings. Report-only mode stops here; give them the by-rule fixes from `references/fixes.md` to pass to whoever edits the site.
6. **Fix mode**: group faults by root cause and fix shared components and design tokens first, then single pages. Read `references/fixes.md` when fixing. Invisible fixes (labels, alt text, aria, focus order) may ship after the project's tests pass. Anything that changes how a page looks (colour, size, layout) must first be shown as before/after pairs and wait for the owner's clear yes. Afterwards scan the local copy again with `--label after` (`check.mjs --label after`), re-run `report.mjs`, and check with a script that every changed line differs only in the intended way (for example a diff that shows only an opacity number changed).
7. **After it ships**, scan the live site with `check.mjs --label live --delay 3000` (short page list), re-run `report.mjs`, and tell the owner the before, after and live totals.

Read `references/fixes.md` when fixing.
