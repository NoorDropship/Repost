/* r149: SIMPLER + FASTER.
   1. The store preview top bar (editor AND the live builder mirror) shows the logo
      ONLY - the Overview / Product & Bundles buttons are gone (the live store never
      showed them; the studio tabs already switch the preview).
   2. Picking a template card changes ONLY the hero: no theme vars, no whole-store
      paint, no below-hero paint. The Full-System Themes tab remains the only themer.
   3. The spot picker UI (rows + picture dropdowns + "No template" escape) is GONE -
      the template cards are enough; the effects list with its remove button undoes.
      Old saved multi-spot stacks still restore on the live store (hidden select +
      live target mapping untouched).
   4. Performance: dk-templates.js installs a global 30fps cap on every engine
      animation loop, on top of the r148 DPR cap. */
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const editor = fs.readFileSync('editor.html', 'utf8');
const live = fs.readFileSync('../404.html', 'utf8');
const T = fs.readFileSync('dk-templates.js', 'utf8');

console.log('r149: top bar simplified');
t('editor preview top bar: logo only, no nav buttons', () => {
  const nav = editor.slice(editor.indexOf('<header class="store-nav">'), editor.indexOf('</header>', editor.indexOf('<header class="store-nav">')));
  assert(nav.includes('id="brandName"'), 'logo stays');
  assert(!nav.includes('store-nav-btn'), 'no nav buttons (r149)');
  assert(!nav.includes('>Overview<'), 'no Overview button');
  assert(!nav.includes('Product & Bundles</button>'), 'no Product & Bundles button');
  assert(editor.includes('r149: the Overview / Product & Bundles buttons are gone'));
});
t('live builder mirror: same simplification', () => {
  assert(live.includes('r149: the Overview / Product & Bundles buttons are GONE everywhere'));
  assert(!live.includes("class=\"store-nav-btn active\" data-nav=\"home\""), 'preview mirror no longer renders the Overview button');
  assert(!live.includes("data-nav=\"product\">Product &amp; Bundles</button>"), 'preview mirror no longer renders the Product & Bundles button');
  /* the follow-on-scroll wiring and the (now empty) click handler stay harmless */
  assert(live.includes("canvas.querySelectorAll('.store-nav-btn').forEach"), 'mirror nav wiring tolerates zero buttons');
});

console.log('r149: template pick = hero effect ONLY');
t('applyTemplate paints no theme at all', () => {
  assert(editor.includes('r149: EFFECT ONLY - a template pick does NOT touch the theme any more'));
  assert(!editor.includes('Object.keys(tpl.vars).forEach'), 'no whole-store var painting');
  assert(!editor.includes("window.dkApplyBelowTheme(tpl.vars);"), 'no below-hero painting');
  assert(!editor.includes("rootStyle.setProperty('--dk-below-vars', JSON.stringify(tpl.vars));"), 'no below-vars persisting');
  /* a fresh pick still clears leftovers from old saves */
  assert(editor.includes("if (typeof window.dkApplyBelowTheme === 'function') window.dkApplyBelowTheme(null);"));
  assert(editor.includes("try { rootStyle.removeProperty('--dk-below-vars'); } catch (_eBelow) {}"));
  /* the effect still lands on the hero and the stack is replaced */
  assert(editor.includes('window.dkEffects = [eff];'));
  assert(editor.includes("rootStyle.setProperty('--dk-tpl', window.dkEffects[0].id);"));
  assert(editor.includes('window.dkApplyAllEffects();'));
});
t('copy says what it does - hero only, nothing else changes', () => {
  assert(editor.includes('Tap a template card below - its effect goes on the hero and nothing else changes'));
  assert(editor.includes('One tap - the effect plays on the hero. No theme, no colors, no other section changes.'));
  assert(!editor.includes('One click restyles your whole store'), 'old whole-store copy is gone');
  assert(!editor.includes('Three spots'), 'old three-spots copy is gone');
});

console.log('r149: cards are the only picker');
t('spot picker UI fully removed, cards + effects list remain', () => {
  assert(!editor.includes('dkSpotRows') && !editor.includes('dk-spot-row'), 'rows gone');
  assert(!editor.includes('dk-spot-menu') && !editor.includes('dk-spot-opt'), 'picture dropdowns gone');
  assert(!editor.includes('dkBindSpotRows') && !editor.includes('dkClearSpot'), 'picker JS gone');
  assert(editor.includes('window.dkSyncSpotRows = function () {};'), 'no-op stub keeps callers safe');
  /* the cards grid + effects list are intact */
  assert(editor.includes('id="dkTplGrid"'), 'template cards stay');
  assert(editor.includes('id="dkEffectList"'), 'effects list stays');
  assert(editor.includes('class="dk-eff-x"'), 'remove button stays');
  assert(editor.includes('class="dk-eff-pic'), 'pictures button stays');
  assert(!editor.includes('class="dk-eff-up"') && !editor.includes('class="dk-eff-down"'), 'no up/down buttons');
  /* old saves keep restoring: hidden select + live mapping untouched */
  assert(editor.includes('<option value="all">Whole store (locked background)</option>'));
  assert(live.includes("['hero', 'middle', 'products', 'all'].indexOf(e.target)"));
  assert(editor.includes("String(dkT['--dk-below-vars'] || '').trim()"), 'old below-vars saves still restore');
});

console.log('r149: speed - global 30fps cap on engine loops');
t('dk-templates.js caps requestAnimationFrame before any engine mounts', () => {
  const i = T.indexOf('r149: GLOBAL 30fps CAP for every engine animation loop');
  const iPlumb = T.indexOf('Shared engine plumbing');
  assert(i > -1 && i < iPlumb, 'cap installed at the top, before engines');
  assert(T.includes('window.__dkRafCapped'), 'guard flag present (installed once)');
  assert(T.includes('if (now - __lastFrame >= 30)'), '30ms frame gate (~30fps)');
  assert(T.includes('window.requestAnimationFrame = function (cb) {'), 'rAF is wrapped');
  /* the r148 DPR cap still stands */
  assert(T.includes('window.DK_MAX_DPR || 2'), 'DPR cap sites intact');
});

console.log('r149: nothing else moved');
t('hero -> proof -> products order + trust copy hold', () => {
  const vh = editor.slice(editor.indexOf('<div class="view-panel active" id="view-home">'), editor.indexOf('<!-- VIEW 2'));
  assert(vh.indexOf('class="hero"') < vh.indexOf('<section class="proof-section">') &&
         vh.indexOf('<section class="proof-section">') < vh.indexOf('<section class="section-container">'),
    'editor order hero -> proof -> products');
  assert(live.includes('r146: the trust boxes are back in their ORIGINAL spot'));
  assert(vh.includes('Nationwide Delivery'));
});
t('moving text + middle banner untouched', () => {
  assert(editor.includes('window.dkApplyMoveText();'));
  assert(editor.includes('window.dkApplyBanner = function () {'));
  assert(editor.includes('id="dkBannerText" class="studio-input"'));
  assert(live.includes('dkMoveTextBob'));
});

process.exitCode = failed ? 1 : 0;
console.log(failed ? 'r149 FAILED: ' + failed + ' assertion(s)' : 'r149: all ' + passed + ' assertions passed');
