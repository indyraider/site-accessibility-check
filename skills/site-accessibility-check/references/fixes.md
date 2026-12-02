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
