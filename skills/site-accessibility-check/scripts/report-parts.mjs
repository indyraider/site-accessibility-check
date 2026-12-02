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

Object.assign(RULES, {
  'target-size': ['Touch target too small', 'Small buttons and links are hard to hit with a finger or an unsteady hand.', 'Make the target at least 24 by 24 CSS pixels, or leave 24px of clear space around it.'],
  'focus-visible': ['No visible focus indicator', 'People who use a keyboard cannot see which control is selected.', 'Give every control a visible outline with :focus-visible, and never remove the outline without a replacement.'],
  'focus-hidden': ['Focused control is hidden', 'The selected control is off-screen or sits behind a sticky header or banner, so the person loses their place.', 'Add scroll-padding-top equal to the sticky header height, and keep closed panels out of the tab order.'],
  'keyboard-unreachable': ['Clickable element a keyboard cannot reach', 'It looks clickable, but Tab never stops on it, so keyboard users cannot use it.', 'Make it a real button or link; if that is impossible, add tabindex="0", a role, and Enter and Space handling.'],
  'positive-tabindex': ['Positive tabindex', 'A tabindex above 0 forces a tab order that differs from the reading order.', 'Use tabindex 0 or -1 only, and fix the order in the page source instead.'],
  'reflow': ['Page scrolls sideways on a phone', 'At 320px wide the page needs sideways scrolling, which is hard for people who zoom in.', 'Let boxes shrink (min-width: 0, max-width: 100%, flex-wrap: wrap) and put wide tables in an overflow-x: auto box.'],
  'text-spacing': ['Text cut off when spacing grows', 'People who widen line, letter or word spacing lose words when a box has a fixed height.', 'Use min-height instead of height on text boxes, and avoid overflow: hidden and line clamps on text.'],
  'moving-no-pause': ['Moving content with no pause button', 'Content that moves for more than 5 seconds distracts people and can make the page unusable for some.', 'Add a visible pause or stop button, and stop the motion under prefers-reduced-motion.'],
});

Object.assign(RULES, {
  'keyboard-trap': ['Keyboard trap', 'Focus goes round in a loop, so a keyboard user cannot reach the rest of the page or leave the part they are in.', 'Let Tab and Shift+Tab move on past every component. Only a modal dialog may hold focus, and Escape must close it.'],
  'focus-context-change': ['Focus alone changes the page', 'Moving focus onto a control opens a window or dialog or loads another page, which throws away the keyboard user\'s place.', 'Do not act on focus. Run the action on click, Enter or Space instead.'],
  'char-shortcut': ['Single-key shortcut that cannot be turned off', 'Speech input and one-handed typing can set off a shortcut by accident.', 'Let the person turn the shortcut off or change the key, or make it work only while a control has focus.'],
  'input-context-change': ['Changing a control moves the person', 'Choosing an option in a select, checkbox or radio button loads another page or opens a window, with no warning and no button to confirm.', 'Add a button that applies the choice, or say beforehand that the change takes effect at once.'],
  'hover-not-persistent': ['Hover content disappears when the pointer reaches it', 'A person who zooms in or uses a magnifier cannot move onto the pop-up to read it.', 'Keep the content open while the pointer is over the trigger or over the content itself.'],
  'hover-not-dismissible': ['Hover or focus content cannot be closed with Escape', 'The pop-up covers other content and a keyboard user cannot get rid of it without moving focus.', 'Close the content on Escape, from a listener on the document.'],
  'error-not-announced': ['Form error a screen reader does not announce', 'The message is on screen, but a screen reader says nothing, so a blind person does not know the field is wrong.', 'Set aria-invalid="true" on the field and link the message with aria-describedby, or show it in a role="alert" region.'],
  'error-no-suggestion': ['Form error does not say how to fix it', 'A message like "Invalid" leaves people guessing what to type.', 'Say what is wrong and what is accepted, for example "Enter an email address like name@example.com".'],
  'orientation-locked': ['Page works in only one screen orientation', 'People whose device is fixed to a wheelchair mount, or who cannot turn it, are locked out.', 'Remove screen.orientation.lock, CSS that rotates the page, and "rotate your device" overlays.'],
  'nontext-contrast': ['Low contrast on a control or icon', 'A faint field border, icon or focus outline is hard to see for people with low vision.', 'Make borders, icons and focus outlines at least 3 to 1 against what is behind them.'],
  'image-of-text': ['Image that contains words', 'Text in an image cannot be resized, recoloured or read aloud like real text.', 'Use live text styled with CSS. If the image must stay, repeat its words in the alt text.'],
  'flash': ['Region that may flash too fast', 'More than three flashes a second over a large area can trigger seizures.', 'Remove the flashing, or slow it to three flashes a second or fewer.'],
  'nav-inconsistent': ['Navigation changes order between pages', 'People who learn where a link is on one page cannot find it on the next.', 'Keep shared header, menu and footer links in the same order on every page.'],
  'inconsistent-identification': ['Same link or field named differently', 'People using a screen reader or voice control meet two names for one thing.', 'Use one name for one function everywhere.'],
  'help-inconsistent': ['Help moves between pages', 'People who need contact or help details cannot rely on finding them in the same place.', 'Put contact, help, FAQ and chat links in the same place and order on every page.'],
  'media-audio-transcript': ['Audio with no transcript nearby', 'Deaf and hard-of-hearing people have no way to read what is said.', 'Add a transcript next to the audio.'],
  'media-video-captions': ['Video with no captions track', 'Deaf and hard-of-hearing people miss the speech and sounds.', 'Add a captions track (WebVTT) or burn in accurate captions.'],
  'media-video-no-alternative': ['Video with no transcript or description', 'Blind people miss what happens on screen.', 'Add a transcript that includes what is shown, or an audio description.'],
  'media-video-no-description': ['Video with no audio description', 'Blind people miss what happens on screen when it is not spoken.', 'Add an audio description track or a described version of the video.'],
  'media-embed': ['Embedded player to check by hand', 'The software cannot see inside an embedded player, so it cannot tell whether captions, descriptions or a transcript exist.', 'Play the video and check captions, audio description and a transcript.'],
  'reading-order': ['Order on screen differs from the source order', 'Screen readers and keyboard users follow the source order, so the page reads in a different order than it looks.', 'Put the source in reading order and use CSS only for looks, or remove reversed rows, order and absolute positioning on content.'],
  'sensory-wording': ['Instruction that relies on looks or position', 'Phrases like "the green button" or "on the right" mean nothing to a blind person or a phone user whose layout differs.', 'Name the control instead ("Choose Continue"), and keep the shape or colour only as extra help.'],
  'few-ways': ['Fewer than two ways to find pages', 'People who cannot use one way (a menu, say) need another, such as search or a site map.', 'Offer at least two of: menu, search, site map, links between related pages.'],
  'heading-empty': ['Empty heading', 'A screen reader announces a heading with nothing in it, and people moving by headings meet a blank stop.', 'Remove the heading element or give it text.'],
  'heading-duplicate': ['Same heading used more than once', 'People moving by headings cannot tell the sections apart.', 'Make each heading say what its own section is about.'],
  'label-vague': ['Vague heading, link, button or label', 'Words like "More" and "Click here" mean nothing when read out of context.', 'Say what it leads to or does, for example "Read the sizing guide".'],
  'gesture-handler': ['Swipe or pinch handler to check', 'People who cannot swipe or pinch, or use a head pointer, need a single tap or click alternative.', 'Add buttons for the same action, such as previous and next arrows.'],
  'drag-handler': ['Drag handler to check', 'People who cannot hold and move a pointer need another way to do the same thing.', 'Add buttons, a text field or arrow-key control that does the same as dragging.'],
  'pointer-down-activation': ['Acts when pressed, not when released', 'A slip of the finger cannot be taken back.', 'Run the action on click (release), or let the press be cancelled by moving away.'],
  'motion-actuation': ['Shake or tilt handler to check', 'People who cannot move their device, or whose device is fixed, cannot use the feature.', 'Add a button that does the same, and let the person turn motion off.'],
  'auth-captcha': ['CAPTCHA to check', 'A puzzle can lock out people with cognitive, visual or learning disabilities.', 'Offer a way in that needs no puzzle, such as an email link or passkey.'],
  'auth-paste-blocked': ['Pasting into a password field is blocked', 'People who use a password manager or cannot type long passwords are locked out.', 'Allow paste and autofill in sign-in fields.'],
  'auth-autocomplete-off': ['Autocomplete turned off on a password field', 'Password managers cannot fill the field, which makes signing in harder.', 'Use autocomplete="current-password" (or "new-password") instead of off.'],
  'status-no-live': ['Message or counter a screen reader will not announce', 'A blind person is not told that an item was added, an error appeared or a count changed.', 'Put the message in a role="status" or role="alert" region, or add aria-live="polite".'],
  'listeners-unread': ['Event listeners could not be read', 'The gesture, drag and motion checks did not run on this page.', 'Run the check again; look at touch, drag and motion handling by hand.'],
});

export const TESTS = [['scan', 'Automatic scan', 'WCAG rules from axe-core'], ['walk', 'Keyboard walk', 'Tab through the whole page; traps and focus that changes the page'], ['layout', 'Reflow and text spacing', '320px wide, and with widened text spacing'], ['motion', 'Moving and flashing content', 'Anything that moves for more than 5 seconds, and regions that flash'], ['interact', 'Keys, inputs, hover and form errors', 'Single-key shortcuts, changing selects and checkboxes, hover and focus content, and error messages. Nothing is sent.'], ['visual', 'Orientation, contrast and images of text', 'Portrait and landscape, borders and icons at 3 to 1, and words inside images'], ['flags', 'Places a person must judge', 'Media, reading order, wording, headings, handlers for gestures, drag and motion, CAPTCHA and status messages'], ['site', 'Consistency across pages', 'Navigation, names and help compared between the scanned pages']];


export const NOTE = `<p>An automatic check never proves a site is accessible or meets WCAG. It finds some faults and lists some places to look. It cannot judge whether alt text is accurate, whether the reading order makes sense, whether a form can be completed, or whether a video needs captions.</p>
<p>In the table of criteria, <strong>Pass</strong> means the automatic part found nothing. It does not mean the criterion is met. Every row says what a person must still check.</p>`;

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
ol.steps{padding-left:22px}ol.steps li{margin-bottom:8px;color:var(--text2);max-width:70ch}ul.moving{color:var(--text2);padding-left:20px}
footer{border-top:1px solid var(--border);margin-top:40px}
table.crit{min-width:980px}table.crit td,table.crit th{font-size:13px}
.cov td,.cov th{white-space:nowrap}
.pill.na{color:var(--text2)}
h3.group{margin-top:20px}
@media(max-width:600px){.stat b{font-size:30px}th,td{padding:8px 10px}}
`;
