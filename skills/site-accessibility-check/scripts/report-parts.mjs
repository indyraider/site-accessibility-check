// Static parts of the report: rule wording, styles, flip-switch script, closing note.
export const RULES = {
  'color-contrast': ['Colour contrast', 'Text that is too faint against its background is hard or impossible to read for many people.', 'Darken the text or lighten the background until the ratio is at least 4.5 to 1 (3 to 1 for large text).'],
  'image-alt': ['Image without alt text', 'A screen reader has nothing to say about the picture, so blind visitors miss it.', 'Add an alt attribute that says what the picture shows, or alt="" if it is purely decorative.'],
  'button-name': ['Button without a name', 'A screen reader announces just "button", so the person cannot tell what it does.', 'Put visible text in the button or add an aria-label that says what it does.'],
  'link-name': ['Link without a name', 'A screen reader announces an empty link, so the person cannot tell where it goes.', 'Put text in the link, or an aria-label, that says where it goes.'],
  'label': ['Form field without a label', 'People using a screen reader do not know what to type, and the click target is smaller.', 'Connect a visible label with for/id, or wrap the field in the label.'],
  'heading-order': ['Heading levels skipped', 'People who move by headings get a confusing outline of the page.', 'Step down one level at a time (h2, then h3), and choose the level by structure, not by size.'],
  'landmark-one-main': ['No main area', 'Keyboard and screen reader users cannot jump straight to the page content.', 'Wrap the main content of each page in one main element.'],
  'region': ['Content outside landmarks', 'Content outside a header, nav, main or footer is skipped when people move by landmark.', 'Put all visible content inside header, nav, main, aside or footer elements.'],
  'document-title': ['Page without a title', 'The title is the first thing a screen reader reads and the label of the browser tab.', 'Add a short, unique title element to the head of every page.'],
  'html-has-lang': ['Page language not set', 'Screen readers guess the wrong accent and pronunciation without a language.', 'Add lang="en" (or the right code) to the html element.'],
  'nested-interactive': ['Control inside a control', 'A button or link inside another one confuses keyboards and screen readers.', 'Make the two controls siblings, or turn the outer one into a plain container.'],
  'aria-allowed-attr': ['ARIA attribute not allowed here', 'A wrong ARIA attribute gives assistive technology false information.', 'Remove the attribute or change the role to one that supports it.'],
  'aria-valid-attr-value': ['ARIA attribute with a bad value', 'Assistive technology ignores or misreads the attribute.', 'Fix the value, for example point aria-controls at an id that exists.'],
  'aria-required-attr': ['ARIA role missing a required attribute', 'The role promises behaviour the page does not describe.', 'Add the attribute the role requires, or use a native element instead.'],
  'link-in-text-block': ['Link not distinguishable from text', 'People who cannot see colour differences cannot find links inside paragraphs.', 'Underline links in running text, or give them a 3 to 1 contrast against the text around them.'],
};

export const NOTE = `<p>Automatic checks find only some accessibility problems. They cannot judge whether alt text is accurate, whether the reading order makes sense, whether a form can be completed, or whether a video needs captions.</p>
<p>A person should still go through the key pages with the keyboard alone (Tab, Shift+Tab, Enter, Escape) and with a screen reader such as VoiceOver, NVDA or TalkBack before calling a site accessible.</p>`;

export const JS = `document.querySelectorAll('.pair').forEach(function(f){var img=f.querySelector('img');var first=img.alt;f.querySelectorAll('button').forEach(function(b){b.addEventListener('click',function(){var a=b.dataset.v==='after';img.src=a?f.dataset.after:f.dataset.before;img.alt=a?img.dataset.alt:first;f.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-pressed',String(x===b))})})})});`;

export const CSS = `
:root{color-scheme:dark light;--page:oklch(0.145 0 0);--surface:oklch(0.178 0 0);--surface2:oklch(0.203 0 0);--border:oklch(0.270 0 0);--hair:oklch(1 0 0 / 6%);--text:oklch(0.966 0 0);--text2:oklch(0.717 0 0);--text3:oklch(0.548 0 0);--cyan:#1AE4E4;--deep:#009BA9;--rose:oklch(0.72 0.17 22);--green:oklch(0.78 0.15 150);--amber:oklch(0.80 0.14 75);--wordmark:#E6E6E6}
@media(prefers-color-scheme:light){:root{--page:#fafafa;--surface:#ffffff;--surface2:#f4f4f5;--border:oklch(0.90 0 0);--hair:oklch(0 0 0 / 6%);--text:oklch(0.245 0 0);--text2:oklch(0.470 0 0);--text3:oklch(0.600 0 0);--cyan:#007A85;--deep:#006872;--rose:oklch(0.50 0.19 27);--green:oklch(0.45 0.13 150);--amber:oklch(0.47 0.10 68);--wordmark:#1f1f1f}}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--page);color:var(--text);font:14px/1.55 Geist,system-ui,-apple-system,"Segoe UI",sans-serif;font-variant-numeric:tabular-nums;overflow-x:clip}
.band{padding:24px 0}
.wrap{max-width:1040px;margin:0 auto;padding:0 max(16px,env(safe-area-inset-left)) 0 max(16px,env(safe-area-inset-right))}
header.band{border-bottom:1px solid var(--border)}
.logo{display:block;width:auto;margin-bottom:20px}.logo path[fill="#E6E6E6"]{fill:var(--wordmark)}.logo path[fill="#1AE4E4"]{fill:var(--cyan)}
h1{font-size:24px;font-weight:600;letter-spacing:-.01em;margin:0 0 6px}
h2{font-size:15px;font-weight:600;margin:40px 0 12px}
h3{font-size:14px;font-weight:600;margin:0 0 6px}
p{margin:0 0 10px;max-width:70ch;color:var(--text2)}p strong{color:var(--text);font-weight:500}
.meta{font-size:13px;color:var(--text2)}
code{font:13px ui-monospace,SFMono-Regular,Menlo,monospace;overflow-wrap:anywhere;color:var(--text)}
.sr,.skip:not(:focus){position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.skip:focus{position:fixed;top:8px;left:8px;z-index:9;background:var(--surface2);color:var(--text);padding:10px 14px;border-radius:8px}
:focus-visible{outline:2px solid var(--cyan);outline-offset:2px}
.hero{display:flex;flex-wrap:wrap;align-items:flex-end;gap:12px 20px}
.stat b{display:block;font-size:34px;line-height:1.1;font-weight:600;letter-spacing:-.02em}
.stat span{font-size:13px;color:var(--text2)}.stat.later b{color:var(--cyan)}
.arrow{font-size:28px;color:var(--text3);padding-bottom:18px}
.scroll{overflow-x:auto;border:1px solid var(--border);border-radius:12px;background:var(--surface)}
table{border-collapse:collapse;width:100%}
caption{text-align:left}
th,td{padding:10px 14px;border-bottom:1px solid var(--border);text-align:left;vertical-align:top;font-weight:400}
thead th{font-weight:500;color:var(--text2);background:var(--surface2)}tbody th{font-weight:500}
tr:last-child>*{border-bottom:0}.n{text-align:right}
.card{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:16px;margin-bottom:12px}
.pill{display:inline-block;font-size:12px;font-weight:500;padding:1px 8px;border-radius:99px;border:1px solid currentColor;margin-left:6px;white-space:nowrap}
.ok{color:var(--green)}.bad{color:var(--rose)}.warn{color:var(--amber)}
h3+.scroll,h3+table{margin-top:6px}
.pair{margin:0 0 24px}.pair figcaption{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;justify-content:space-between;margin-bottom:8px}
.pair img{display:block;width:100%;max-width:1100px;height:auto;border:1px solid var(--border);border-radius:12px;background:var(--surface)}
.flip{display:inline-flex;border:1px solid var(--border);border-radius:10px;overflow:hidden}
.flip button{font:inherit;font-weight:500;min-height:44px;min-width:88px;padding:0 18px;border:0;background:var(--surface);color:var(--text);cursor:pointer}
.flip button[aria-pressed=true]{background:var(--cyan);color:var(--page)}
.flip button:focus-visible{outline-offset:-3px}
details.quiet{margin:10px 0;color:var(--text2)}details.quiet summary{cursor:pointer;min-height:44px;display:flex;align-items:center}details.quiet ul{margin:0 0 10px;padding-left:20px}
/* phone crops show at their real size */
.pair.phone img{max-width:390px}
p a{color:var(--cyan);text-decoration:underline;text-underline-offset:2px}
footer{border-top:1px solid var(--border);margin-top:40px}
@media(max-width:600px){.stat b{font-size:30px}th,td{padding:8px 10px}}
`;
