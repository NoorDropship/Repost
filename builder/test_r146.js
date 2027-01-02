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

console.log('r146: exactly three template spots');
t('spot rows: Locked whole store / Hero banner / Product page - no middle row', () => {
  assert(editor.includes('<span class="dk-spot-name">Whole store</span>'));
  assert(editor.includes('<span class="dk-spot-name">Hero banner</span>'));
  assert(editor.includes('<span class="dk-spot-name">Product page</span>'));
  assert(!editor.includes('class="dk-spot-row" data-spot="middle"'), 'middle spot row removed from the UI');
  const n = (editor.match(/class="dk-spot-row" data-spot=/g) || []).length;
  assert(n === 3, 'exactly 3 spot rows, found ' + n);
  /* restore compat: the hidden select keeps the middle option and the live code still
     knows the middle target so old saved stores with a middle effect keep working */
  assert(editor.includes('<option value="middle">Middle banner (between hero &amp; products)</option>'));
  assert(live.includes("['hero', 'middle', 'products', 'all'].indexOf(e.target)"));
  assert(editor.includes('window.dkEnsureMiddleSpot = function (canvas) {'));
  assert(live.includes('const dkEnsureMiddleSpot = function () {'));
});
t('product-page pick still themes everything below the hero (r144 behaviour kept)', () => {
  assert(editor.includes("if (target === 'products') {\n        window.dkApplyBelowTheme(tpl.vars);"));
  assert(editor.includes("'--dk-below-vars'"));
  assert(live.includes("'--dk-effects','--dk-below-vars','--dk-banner-text']"));
});

console.log('r146: per-spot dropdowns with pictures + No template');
t('each spot row opens a dropdown menu built from the visible templates', () => {
  assert(editor.includes("(function dkBindSpotRows() {"));
  assert(editor.includes("r.insertAdjacentElement('afterend', buildMenu(spot));"));
  assert(editor.includes("const DK_SPOT_HIDDEN = { 'grainient': 1, 'grainient-ember': 1, 'grainient-violet': 1, 'grainient-lagoon': 1 };"),
    'dropdowns hide the same grainient color entries the cards hide (r139)');
  assert(editor.includes("menu.className = 'dk-spot-menu';"));
  assert(editor.includes("opt.className = 'dk-spot-opt';"));
  /* every option shows the template's OWN picture (same art the cards use) */
  assert(editor.includes("opt.innerHTML = '<span class=\"dk-spot-opt-art\">' + tplArtHtml(t) + '</span><span class=\"dk-spot-opt-name\">' + t.name + '</span>';"));
  assert(editor.includes("menu.classList.add('open')"));
  assert(editor.includes("if (rowsHost && rowsHost.contains(ev.target)) return;"), 'clicking elsewhere closes the dropdowns');
});
t('picking a template from the dropdown applies it to THAT spot', () => {
  assert(editor.includes("if (ts) ts.value = spot;\n            window.dkSyncSpotRows();\n            applyTemplate(t);"));
});
t('"No template" clears just that one spot', () => {
  assert(editor.includes('window.dkClearSpot = function (spot) {'));
  assert(editor.includes("window.dkEffects = (window.dkEffects || []).filter(function (e) { return e && e.target !== spot; });"));
  /* a product-page clear also drops the r144 below-hero theme */
  assert(editor.includes("if (spot === 'products') {\n        if (typeof window.dkApplyBelowTheme === 'function') window.dkApplyBelowTheme(null);\n        try { rootStyle.removeProperty('--dk-below-vars'); } catch (_eR) {}\n      }"));
  assert(editor.includes('none.setAttribute(\'data-none\', \'1\');'));
  assert(editor.includes('<span class="dk-spot-opt-name">No template</span>'));
  assert(editor.includes('window.dkClearSpot(spot);'));
  /* the stack save path (dkSaveEffects) keeps --dk-tpl / --dk-effects consistent */
  assert(editor.includes('window.dkSaveEffects();\n      window.dkSyncSpotRows();'));
});
t('dropdown CSS present (desktop + phone)', () => {
  assert(editor.includes('.dk-spot-menu { display: none;'));
  assert(editor.includes('.dk-spot-menu.open { display: block; }'));
  assert(editor.includes('.dk-spot-opt-art { width: 42px; height: 27px;'));
  assert(editor.includes('.dk-spot-opt { padding: 9px 10px; font-size: 13px; }'));
  assert(editor.includes('.dk-spot-menu { max-height: 46vh; }'));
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
