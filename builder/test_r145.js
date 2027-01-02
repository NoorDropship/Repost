/* r145: (1) on a phone the Dashboard / Store Products / Store Editor switcher replaces
   the DOKKANIO BUILDER wordmark and shares the full row — no sideways scrolling;
   (2) the editor preview's trust boxes now say the same thing every live store says
   (Nationwide Delivery / Easy Payments / Quality Checked) instead of the old techy
   placeholders; (3) the editor is easier on a phone: bigger tabs, fat section headers,
   thumb-sized tool buttons. */
'use strict';
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const editor = fs.readFileSync('editor.html', 'utf8');
const styles = fs.readFileSync('styles.css', 'utf8');
const storefront = fs.readFileSync('../storefront/index.html', 'utf8');

console.log('r145: phone top bar + real trust boxes + easier mobile editor');

t('phone: switcher buttons replace the wordmark, no sideways scrolling', () => {
  const m = styles.slice(styles.indexOf('r145: on a phone the three switcher buttons'));
  assert(m.includes('.topbar .brand { display: none; }'), 'wordmark hidden on phones');
  assert(m.includes('.topnav button { flex: 1 1 0;'), 'the three buttons share the full row');
  assert(m.includes('overflow-x: visible;'), 'no horizontal scroll on the switcher');
  assert(m.includes('text-overflow: ellipsis;'), 'long labels never overflow their button');
  /* the same stylesheet serves the storefront copy */
  assert(storefront.includes('/builder/styles.css'), 'storefront shares the same stylesheet');
});

t('editor preview: trust boxes match every live store', () => {
  assert(editor.includes('<h4>Nationwide Delivery</h4>') && editor.includes('<h4>Easy Payments</h4>') && editor.includes('<h4>Quality Checked</h4>'),
    'the three universal trust boxes are the canvas defaults');
  assert(!editor.includes('<h4>Architectural Glass</h4>'), 'old techy placeholder gone');
  assert(editor.includes('r145: the editor preview now shows the SAME trust boxes'), 'r145 note present');
  /* the AI setup can still overwrite them with niche copy */
  assert(editor.includes('proofItems.forEach((item, i) => {'), 'AI/wizard proof overwrite still wired');
  assert(editor.includes("['Nationwide Delivery', 'Delivered to all 64 districts across Bangladesh"), 'live universal proof unchanged');
});

t('phone: the editor is easier — big tabs, fat headers, thumb-sized buttons', () => {
  const m = editor.slice(editor.indexOf('r145: EASIER EDITOR ON A PHONE'));
  assert(m.includes('.etab { padding: 12px 6px; font-size: 13.5px; }'), 'bigger tabs');
  assert(m.includes('.studio-scroll > .control-group > .control-title { font-size: 14px; padding: 14px 2px; }'), 'fat accordion headers');
  assert(m.includes('#dkUndoBtn, #dkInlineEditBtn, #dkFullscreenBtn { padding: 11px 16px !important;'), 'thumb-sized tool buttons');
  assert(m.includes('.studio-input { min-height: 42px; font-size: 14px; }'), 'bigger inputs');
  assert(m.includes('.dk-spot-row { padding: 11px 13px; }'), 'fatter spot rows');
});

console.log('');
console.log('r145: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
