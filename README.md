# site-accessibility-check

A Claude Code plugin with one skill. It accounts for all 55 WCAG 2.2 Level A and AA success criteria. Nine tests run against a site (axe-core, keyboard menus and dialogs, a Tab walk, reflow and text spacing, moving and flashing content, consistency across pages, typing and hovering, orientation and contrast and OCR of images, and a list of places a person must judge). One HTML report has a 55-row table with a status for each criterion (Pass, Fail, Look at these, Do by hand or Not present), the evidence, before and after pictures, and a by-hand checklist grouped so a person can do it in a few sittings. If you have the site's code, the skill also guides the fixes.

## What it covers

Every one of the 55 WCAG 2.2 Level A and AA success criteria gets a row in the report: Pass, Fail, Look at these, Do by hand, or Not present.

- **Automatic tests (pass or fail):** colour contrast, missing alt text, labels, headings, page language and the other axe-core rules; touch target size at desktop and phone width; a full keyboard walk (focus you cannot see, focus hidden behind other content, keyboard traps, menus and dialogs that lose focus); reflow at 320px, wider text spacing, and portrait or landscape; moving and flashing content; single-key shortcuts and controls that load a new page as soon as you change them; hover pop-ups that vanish or will not close; form errors a screen reader does not announce; menus, names and help links that change from page to page.
- **Places to look:** for 52 of the 55 criteria the scan either decides automatically or finds the exact places a person must judge, such as images that contain text, videos with no captions track, vague headings, drag and swipe controls, and sign-in puzzles.
- **A by-hand checklist** for what software cannot judge, grouped so a person can do it in a few sittings.
- **A before and after report** with pictures, and code fixes if you want them.

## What it does not cover

- **It does not prove compliance.** Pass means the automatic part found nothing, not that the criterion is met. The report is not legal advice.
- **It does not judge quality.** It finds alt text, captions and headings, but cannot tell whether they make sense.
- **It never submits a form,** so errors that appear only after Submit, and checkout, payment and sign-up flows, stay on the by-hand list.
- **Three criteria have no software check at all:** 1.2.4 live captions, 3.3.4 confirmation before legal or payment steps, and 3.3.7 not having to type the same thing twice.
- **It checks only the pages you list.** It does not crawl the site, and it cannot sign in beyond a simple site-wide password. Cross-page checks need at least two pages.
- **It does not use a real screen reader or a real phone.** It runs one browser (Chromium) at desktop and phone sizes.
- **It does not test AAA criteria, PDFs, documents, emails or native apps.**
- **Some checks are educated guesses,** such as icon contrast, reading order and hover pop-ups. The report lists those as "Look at these", not as failures.
- **It cannot play some video formats** (for example H.264), so it can miss flashes or caption problems in those videos.

## Install

In Claude Code:

```
/plugin marketplace add indyraider/site-accessibility-check
/plugin install site-accessibility-check@site-accessibility-check
```

Or clone this repo and copy `skills/site-accessibility-check` into `~/.claude/skills`.

## Start

Say "check my site for accessibility". Claude asks for the address, the pages, whether the site has a password and whether you have its code. The first run installs Playwright and its Chromium browser inside the skill folder.

## Requirements

Node 18 or newer, and about 360 MB of disk: about 300 MB for Chromium and about 60 MB for the OCR engine and its English data (the `tesseract.js`, `tesseract.js-core` and `@tesseract.js-data/eng` npm packages). To verify the install, run `npm install && npx playwright install chromium && npm run selftest` in `skills/site-accessibility-check`.

## Time

Measured on the W3C Before and After Demo (static pages, no delay): about 45 seconds per page with everything on, and about 42 seconds per page with `--quick`. Each page is loaded by nine scripts at several widths. Flash detection adds a fixed 3 seconds of recording per page, and OCR adds roughly 0.1 to 1 second per image (up to 25 images per page), so image-heavy pages take longer. With `--delay 3000`, as advised for live sites, the four-page W3C run took 5 minutes 25 seconds.

Use `--quick` to skip the two slow tests, OCR for images of text (1.4.5) and flash detection (2.3.1). Those two rows then say Do by hand.

## Safe on live sites

The tests that type, click or press keys type but never submit. Every request that is not GET or HEAD is aborted before it leaves the browser, every form submit event is cancelled, Enter is never pressed in a form field, no submit button is clicked, and dialogs and pop-up windows are closed. Nothing is sent, ordered or signed up for. Each result file records how many non-GET requests were attempted and how many completed (always 0). Pages that are scanned still get ordinary GET requests, so use `--delay 3000` and a short page list on a live site.

## Privacy

Everything runs on your computer. Pages are opened by a local browser, reports are written to a local folder, and nothing is sent anywhere. OCR runs locally with tesseract.js and English data installed from npm, so nothing is downloaded when a scan runs. The report page loads the Geist font from Google Fonts when you open it; without a connection it falls back to the system font. Site passwords are read only from the `A11Y_USER` and `A11Y_PASS` environment variables.

## Licence

MIT. See [LICENSE](LICENSE).
