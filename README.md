# site-accessibility-check

A Claude Code plugin with one skill. It accounts for all 55 WCAG 2.2 Level A and AA success criteria. Nine tests run against a site (axe-core, keyboard menus and dialogs, a Tab walk, reflow and text spacing, moving and flashing content, consistency across pages, typing and hovering, orientation and contrast and OCR of images, and a list of places a person must judge). One HTML report has a 55-row table with a status for each criterion (Pass, Fail, Look at these, Do by hand or Not present), the evidence, before and after pictures, and a by-hand checklist grouped so a person can do it in a few sittings. If you have the site's code, the skill also guides the fixes.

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

## Limits

An automatic check never proves a site is accessible or meets WCAG. Pass means the automatic part found nothing, and every row says what a person must still check. Three criteria have no software check at all (1.2.4 live captions, 3.3.4 error prevention, 3.3.7 redundant entry). Several results are heuristics that list places for a person to judge, not verdicts: non-text contrast, content on hover, reading order, sensory wording, images of text and the gesture, drag and motion handlers. Errors that only appear after a form is submitted cannot be tested without submitting, so those rows say Do by hand. Playwright's Chromium cannot play every video format (for example H.264), so flash detection and the media checks can miss video that does not play. Cross-page checks need at least two scanned pages.

## Licence

MIT. See [LICENSE](LICENSE).
