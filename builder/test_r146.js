/* r146: trust boxes back ABOVE the products (hero -> proof -> products, editor AND live);
   exactly THREE template spots (Locked whole store / Hero / Product page) - the middle
   spot row is gone from the UI but saved middle effects still restore and render;
   each spot row opens a DROPDOWN listing every template WITH its picture plus a
   "No template" choice that clears that spot; an explicitly EMPTY saved effect stack
   mounts NOTHING on the live store (only a missing stack falls back to the legacy hero). */
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const editor = fs.readFileSync('editor.html', 'utf8');
const live = fs.readFileSync('../404.html', 'utf8');

console.log('r146: trust boxes back above the products');
t('editor canvas: hero -> proof -> products, all inside #view-home', () => {
  const vh = editor.slice(editor.indexOf('<div class="view-panel active" id="view-home">'), editor.indexOf('<!-- VIEW 2'));
  const iHero = vh.indexOf('class="hero"');
  const iProof = vh.indexOf('<section class="proof-section">');
  const iCat = vh.indexOf('<section class="section-container">');
  assert(iHero > -1 && iProof > iHero && iCat > iProof, 'order must be hero -> proof -> products');
  assert(vh.includes('Nationwide Delivery'), 'proof boxes keep the universal live copy');
  assert(editor.includes('r146: the trust boxes are back in their ORIGINAL spot'));
});
t('live store mirrors the same order', () => {
  const iHero = live.indexOf("'<section class=\"hero'");
  const iProof = live.indexOf("(secOff.proof ? '' :", iHero);
  const iCat = live.indexOf("(secOff.catalog ? '' :", iHero);
  assert(iHero > -1 && iProof > iHero && iCat > iProof, 'live order must be hero -> proof -> catalog');
  assert(live.includes('r146: the trust boxes are back in their ORIGINAL spot'));
});

console.log('r146: exactly three template spots (UI reduced to cards-only in r149)');
t('NO spot rows at all - r149 removed the picker, cards are enough', () => {
  assert(!editor.includes('dk-spot-row'), 'no spot rows (r149)');
  /* restore compat: the hidden select keeps every option and the live code still
     knows all targets so old saved multi-spot stores keep working */
  assert(editor.includes('<option value="middle">Middle banner (between hero &amp; products)</option>'));
  assert(live.includes("['hero', 'middle', 'products', 'all'].indexOf(e.target)"));
  assert(editor.includes('window.dkEnsureMiddleSpot = function (canvas) {'));
  assert(live.includes('const dkEnsureMiddleSpot = function () {'));
});
t('r149: a template pick themes NOTHING - only the hero effect changes', () => {
  assert(!editor.includes('Object.keys(tpl.vars).forEach'), 'no whole-store theme paint on a pick');
  assert(editor.includes("'--dk-below-vars'"), 'below-vars plumbing stays for OLD saves');
  assert(live.includes("'--dk-effects','--dk-below-vars','--dk-banner-text']"));
});

console.log('r146: per-spot dropdowns with pictures + No template');
t('r149: dropdowns and spot rows are GONE - cards are the only picker', () => {
  assert(!editor.includes('dkBindSpotRows'), 'dropdown builder removed (r149)');
  assert(!editor.includes('dk-spot-menu'), 'no dropdown markup or CSS (r149)');
  assert(!editor.includes('dk-spot-opt'), 'no dropdown options (r149)');
  assert(!editor.includes('dkClearSpot'), 'dkClearSpot removed with its menus (r149)');
  /* the grainient guard lives on in the CARDS grid (r139 behaviour kept) */
  assert(editor.includes("const HIDDEN_TPL_GRADIENTS = { 'grainient': 1, 'grainient-ember': 1, 'grainient-violet': 1, 'grainient-lagoon': 1 };"),
    'the cards still hide the grainient color entries');
});
t('r149: removing an effect is the undo - the effects list with its remove button stays', () => {
  assert(editor.includes('window.dkRemoveEffect = function (i) {'));
  assert(editor.includes('class="dk-eff-x"'), 'the remove button stays');
  assert(editor.includes('No effects yet'), 'empty-state hint stays');
  assert(editor.includes('Tap a template card below - its effect goes on the hero'), 'simplified copy present');
});

console.log('r146: live store honours an explicitly empty stack');
t('empty --dk-effects mounts NOTHING; missing stack keeps the legacy hero fallback', () => {
  assert(live.includes('if (Array.isArray(effects) && window.dkTemplates && typeof window.dkTemplates.mount === \'function\') {'),
    'a valid (even empty) stack array takes the stack path');
  assert(live.includes('if (!mounted && effects.length) {'),
    'the no-targets hero fallback can never crash on an empty stack');
  assert(live.includes('r146: a stack that was saved EXPLICITLY EMPTY'));
  /* the pre-r129 legacy fallback string test_r127 checks stays intact */
  assert(live.includes('if (heroEl) window.dkTemplates.mount(heroEl, tpl, { images: dkStoreImages(\'products\') });'));
});

console.log('');
console.log('r146: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
