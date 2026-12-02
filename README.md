# site-accessibility-check

A Claude Code plugin with one skill. It scans any website for accessibility faults (WCAG 2.0, 2.1 and 2.2, levels A and AA, using axe-core), tests keyboard focus in menus and dialogs, walks the whole page with Tab, checks reflow at 320px, text spacing and moving content, and builds a single HTML report with before and after pictures. If you have the site's code, it also guides the fixes.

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

Node 18 or newer, and about 300 MB of disk for Chromium. To verify the install, run `npm install && npx playwright install chromium && npm run selftest` in `skills/site-accessibility-check`.

## Privacy

Everything runs on your computer. Pages are opened by a local browser, reports are written to a local folder, and nothing is sent anywhere. The report page loads the Geist font from Google Fonts when you open it; without a connection it falls back to the system font. Site passwords are read only from the `A11Y_USER` and `A11Y_PASS` environment variables.

## Limits

Automatic checks find only part of the problems. The report ends with seven checks a person must do with a keyboard and a screen reader.

## Licence

MIT. See [LICENSE](LICENSE).
