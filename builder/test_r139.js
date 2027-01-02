/* r139: mobile fixes (catalog search + top view switcher back) + editor Colors keeps
   only the 3 official Grainient gradients + Templates area has NO gradient colors
   and two clear AREAS (Effects / Templates) */
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const editor = fs.readFileSync('editor.html', 'utf8');
const styles = fs.readFileSync('styles.css', 'utf8');

console.log('r139: mobile — search + top switcher');
t('mobile: only the header search stays hidden, catalog search is back', () => {
  assert(styles.includes('.shell-header .search-box { display: none; }'));
  assert(styles.includes('.card .search-box { flex: 1 1 100%; }'));
  assert(styles.includes('.card .search-box input { width: 100%; }'));
  assert(styles.includes('.card-head { flex-wrap: wrap; }'));
  /* the old blanket hide must be gone from the mobile block */
  assert(!styles.includes('\n  .search-box { display: none; }'), 'blanket .search-box hide still present');
});
t('mobile: Dashboard / Store Products / Store Editor buttons are back on top', () => {
  /* r145: on a phone the three buttons now REPLACE the wordmark and share the full
     row — no sideways scrolling (the r139 scrollable row was the "scrolly thingy") */
  assert(styles.includes('.topbar .brand { display: none; }'), 'wordmark hidden on phones (r145)');
  assert(styles.includes('.topnav button { flex: 1 1 0;'), 'buttons share the full row (r145)');
  assert(styles.includes('overflow-x: visible;'), 'no horizontal scroll on the switcher (r145)');
  assert(!styles.includes('\n  .topnav { display: none; }'), 'topnav must not be hidden on mobile any more');
});

console.log('r139: editor Colors — only the 3 official Grainient gradients');
t('generic gradient backdrops removed, official 3 kept', () => {
  for (const g of ['Grainient \\u2014 Ember', 'Grainient \\u2014 Violet', 'Grainient \\u2014 Lagoon']) {
    assert(editor.includes(g), 'missing ' + g);
  }
  for (const g of ['Grainient Dusk', 'Aurora Mint', 'Ember Glow', 'Ocean Deep', 'Blush Studio', 'Forest Calm', 'Carbon', 'Sandstone']) {
    assert(!editor.includes("'" + g + "'"), 'generic gradient still present: ' + g);
  }
  assert(editor.includes("linear-gradient(55deg, #120f17 0%, #2a0f0a 25%, #9a3412 50%, #f97316 75%, #fed7aa 100%)"));
});

console.log('r139: Templates tab — two AREAS, no gradient colors');
t('two labeled areas: Effects and Templates (hidden on other tabs)', () => {
  assert((editor.match(/class="tpl-area-head" data-etab="templates"/g) || []).length === 2, 'expected 2 area heads');
  assert(editor.includes('.studio-scroll:not([data-etab="templates"]) > .tpl-area-head { display: none; }'), 'area heads must hide on other tabs');
  assert(editor.includes('<strong>Effects</strong>'));
  assert(editor.includes('<strong>Templates</strong>'));
  assert(editor.includes('.tpl-area-head { display: flex;'));
  assert(editor.includes('html[data-dk-chrome="light"] .tpl-area-head'));
});
t('no gradient-color cards render in the Templates grid (kept in array for saved stores)', () => {
  assert(editor.includes("const HIDDEN_TPL_GRADIENTS = { 'grainient': 1, 'grainient-ember': 1, 'grainient-violet': 1, 'grainient-lagoon': 1 };"));
  assert(editor.includes('if (HIDDEN_TPL_GRADIENTS[tpl.id]) return;'));
  /* backward compat: the ids remain in the TEMPLATES array for restore + effect rows */
  for (const id of ['grainient', 'grainient-ember', 'grainient-violet', 'grainient-lagoon']) {
    assert(editor.includes("id: '" + id + "'"), 'TEMPLATES array must keep ' + id);
  }
  /* the other 8 effect templates still render */
  for (const id of ['shader-hero', 'horizon', 'beams', 'halftone', 'image-stream', 'astro', 'ips', 'rail-gallery']) {
    assert(editor.includes("id: '" + id + "'"), 'missing effect template ' + id);
  }
});
t('real effect engines untouched (dk-templates.js MOUNTS intact)', () => {
  const dk = fs.readFileSync('dk-templates.js', 'utf8');
  for (const k of ['shader-hero', 'horizon', 'beams', 'halftone', 'image-stream', 'astro', 'ips', 'rail-gallery', 'grainient']) {
    assert(dk.includes("'" + k + "'") || dk.includes('"' + k + '"'), 'engine missing: ' + k);
  }
});

t('CI template check scrolls the template cards into view before counting thumbnails', () => {
  const chk = fs.readFileSync('../check-templates.js', 'utf8');
  assert(chk.includes("g.scrollIntoView({ block: 'start' })"), 'check must scroll #dkTplGrid into view');
});

console.log('r139: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
