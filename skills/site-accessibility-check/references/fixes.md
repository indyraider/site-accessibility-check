# Fixes by rule

## Colour contrast (`color-contrast`)

Ratio = (L1 + 0.05) / (L2 + 0.05), where L1 is the lighter colour's relative luminance and L2 the darker's.
Luminance L = 0.2126 R + 0.7152 G + 0.0722 B, with each channel c (0 to 1) converted by c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)^2.4.
Targets: 4.5:1 for normal text, 3:1 for large text (18.66px bold or 24px) and for UI borders and icons.

When the faint text is "text colour at N% opacity" (for example a utility class like `text-black/40` or `opacity: .4`), raise only that number in steps and re-run the scan until the ratio passes. Do not touch size, weight, hue or spacing. Prove it with a script: diff the changed files and assert that every changed line differs from its old line only by the opacity number.

Exempt by the rules: placeholder text in empty inputs, disabled controls, purely decorative text, and logos. Do not "fix" those.

## Keyboard trap for menus, drawers and dialogs

Rules for any modal panel: move focus into it on open (to the first control, or the panel itself with `tabindex="-1"`); keep Tab and Shift+Tab inside; close on Escape; return focus to the opener; mark the rest of the page `inert` while open; give the panel `role="dialog"` and `aria-modal="true"` and a name (`aria-label`).

Right after opening, focus can sit on the panel itself or still on the opener. Neither is in the panel's item list, so the first Shift+Tab or Tab would escape. The function below treats "focus is not on a listed item" as "send it to the first or last item".

```js
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

// Call from a keydown listener on the panel (or on document while it is open).
function trapTab(e, panel) {
  if (e.key !== 'Tab' || !panel) return;
  const items = [...panel.querySelectorAll(FOCUSABLE)]
    .filter((el) => !el.closest('[inert]') && (el.checkVisibility?.() ?? true));
  if (!items.length) return e.preventDefault();
  const first = items[0], last = items[items.length - 1];
  const active = document.activeElement;
  // Right after opening, focus sits on the panel itself (or the opener), which is not in the list.
  const offList = active === panel || !panel.contains(active);
  if (e.shiftKey && (offList || active === first)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (offList || active === last)) { e.preventDefault(); first.focus(); }
}
```

Attach it to `document` (not only the panel) when focus may still be on the opener at the first keypress.

## The ten most common axe rules

- `image-alt`: add `alt="what the picture shows"`; use `alt=""` for decoration. Never repeat nearby text.
- `button-name`: give the button text or `aria-label="Close menu"`. Icon-only buttons need the label.
- `link-name`: link text that says where it goes; for icon links add `aria-label`. Avoid "click here".
- `label`: `<label for="email">Email</label>` with a matching `id`, or wrap the input. A placeholder is not a label.
- `heading-order` (only with --best-practice): one `h1`, then step down one level at a time. Pick levels by structure and style them with CSS.
- `landmark-one-main` (only with --best-practice): wrap the page content in exactly one `<main>`.
- `region` (only with --best-practice): put visible content inside `header`, `nav`, `main`, `aside` or `footer`. Cookie banners and skip links too.
- `document-title` and `html-has-lang`: a unique `<title>` per page and `<html lang="en">` (or the right code).
- `aria-*` basics: use native elements first. Every `aria-controls`/`aria-labelledby` must point to an id that exists; only use attributes the role allows; `aria-hidden="true"` must never sit on or around focusable elements.
- `nested-interactive`: never put a link or button inside another. Make a card's outer element a plain container with one real link inside (stretch it with CSS if the whole card should be clickable).

## Checks added for WCAG 2.2 and keyboard, layout and motion

- `target-size`: make buttons and links at least 24 by 24 CSS pixels, or leave 24px of clear space around small ones.
- `focus-visible` (no visible focus): add `:focus-visible { outline: 2px solid currentColor; outline-offset: 2px }` and never use `outline: none` without a replacement.
- `focus-hidden` (focus behind a sticky bar): set `scroll-padding-top` on `html` to the sticky header's height; make closed menus and drawers `inert` or `visibility: hidden` so Tab skips them.
- `keyboard-unreachable` (clickable div): make it a `<button>` or `<a href>`; do not rebuild their behaviour on a div.
- `positive-tabindex`: use only `tabindex="0"` or `"-1"`; fix the source order instead of forcing a tab order.
- `reflow` (sideways scroll at 320px): add `min-width: 0` to flex and grid children, `flex-wrap: wrap`, `max-width: 100%` on media and boxes, and put wide tables in a wrapper with `overflow-x: auto`.
- `text-spacing` (cut-off text): use `min-height` instead of `height` on text boxes, and avoid `overflow: hidden` and line clamps on text.
- `moving-no-pause`: add a visible pause or stop button for anything that moves for more than 5 seconds, and stop the motion under `@media (prefers-reduced-motion: reduce)`.

## Checks added for the other WCAG 2.2 criteria

Statuses in the report: Pass (the automatic part found nothing, which is not the same as meeting the criterion), Fail, Look at these (a person must judge), Do by hand, Not present.

- `keyboard-trap` (2.1.2): let Tab and Shift+Tab leave every widget. Only a modal dialog may hold focus, and Escape must close it.
- `focus-context-change` (3.2.1): do nothing on focus except show it. Open windows, dialogs and navigation on click, Enter or Space.
- `char-shortcut` (2.1.4): let the person turn single-key shortcuts off or remap them, or make them work only while a control has focus.
- `input-context-change` (3.2.2): do not navigate when a select, checkbox or radio changes. Add a button, or say beforehand what the change does.
- `hover-not-persistent`, `hover-not-dismissible` (1.4.13): keep hover and focus content open while the pointer is on the trigger or on the content, and close it on Escape from a `document` keydown listener. Use a short hide delay (about 250 ms) cancelled when the pointer enters the content.
- `error-not-announced` (3.3.1): `aria-invalid="true"` on the field, the message linked with `aria-describedby`, or the message in a `role="alert"` region.
- `error-no-suggestion` (3.3.3): say what is accepted, for example "Enter an email address like name@example.com", never just "Invalid".
- `orientation-locked` (1.3.4): remove `screen.orientation.lock`, CSS transforms that rotate the page, and "rotate your device" overlays.
- `nontext-contrast` (1.4.11): borders of form fields, icon-only controls and focus outlines need 3 to 1 against what is behind them. Define one `--ui-border` token at 3 to 1 or more and use it everywhere.
- `image-of-text` (1.4.5): use live text styled with CSS. If the image must stay, put its words in the alt text. Logos are exempt.
- `flash` (2.3.1): stay at three flashes a second or fewer, or keep the flashing area small. Test video with a flash analyser such as PEAT.
- `nav-inconsistent`, `inconsistent-identification`, `help-inconsistent` (3.2.3, 3.2.4, 3.2.6): build header, menu, footer and help links from one shared component, so order and names cannot drift between pages.
- `media-*` (1.2.x): captions track (WebVTT) on every video with speech, a transcript next to audio, and an audio description track or a described version of any video whose pictures carry meaning. Check embedded players by hand.
- `reading-order` (1.3.2): put the source in reading order and use CSS for looks. Avoid `flex-direction: *-reverse`, `order` and absolute positioning on content.
- `sensory-wording` (1.3.3): name the control ("Choose Continue"), and keep colour, shape or position only as extra help.
- `few-ways` (2.4.5): offer at least two of menu, search, site map and links between related pages.
- `heading-empty`, `heading-duplicate`, `label-vague` (2.4.6, 2.4.4): headings, links and labels that say what they are for ("Read the sizing guide", not "More").
- `gesture-handler`, `drag-handler`, `pointer-down-activation`, `motion-actuation` (2.5.1, 2.5.7, 2.5.2, 2.5.4): add a plain button for every swipe, pinch, drag and shake. Run actions on click (release), not on pointer-down.
- `auth-captcha`, `auth-paste-blocked`, `auth-autocomplete-off` (3.3.8): allow paste and password managers (`autocomplete="current-password"`), and offer a way in that needs no puzzle.
- `status-no-live` (4.1.3): `role="status"` for polite messages and cart counts, `role="alert"` for errors, or `aria-live="polite"` on a container that exists before its text changes.
