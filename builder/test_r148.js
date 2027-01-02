/* r148: HERO-ONLY placement + performance + moving text.
   - The spot picker keeps exactly ONE row (Hero banner); whole-store / product-page /
     middle rows are gone from the UI, but the hidden target select keeps ALL four
     options and the live target mapping is untouched, so OLD saved multi-spot stores
     still restore and render.
   - A new pick REPLACES the whole saved stack (one engine max -> less lag); "No
     template" clears the entire stack.
   - window.DK_MAX_DPR caps engine resolution everywhere (1 on customer devices, 1.5 in
     the editor preview); all four DPR sites in dk-templates.js respect it.
   - Moving text: controls, save, restore and live render wiring kept; a startup render
     call was added as reload insurance. */
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const editor = fs.readFileSync('editor.html', 'utf8');
const live = fs.readFileSync('../404.html', 'utf8');
const T = fs.readFileSync('dk-templates.js', 'utf8');

console.log('r148: hero-only picker (picker UI itself removed in r149)');
t('r149: no spot rows at all - the template cards are the only picker', () => {
  assert(!editor.includes('dk-spot-row') && !editor.includes('dkSpotRows'), 'spot rows gone (r149)');
  assert(!editor.includes('dk-spot-menu') && !editor.includes('dk-spot-opt'), 'picture dropdowns gone (r149)');
  assert(editor.includes('r149: SPOT PICKER REMOVED - THE CARDS ARE ENOUGH'));
  assert(editor.includes('the studio tabs on the left already switch the preview'), 'r149: preview top-nav buttons gone');
  const nav = editor.slice(editor.indexOf('<header class="store-nav">'), editor.indexOf('</header>', editor.indexOf('<header class="store-nav">')));
  assert(!nav.includes('store-nav-btn'), 'the store preview top bar has NO buttons left');
  assert(editor.includes('r149: the Overview / Product & Bundles buttons are gone'), 'r149 nav comment present');
  /* restore compat: hidden select + live mapping untouched */
  assert(editor.includes('<option value="middle">Middle banner (between hero &amp; products)</option>'));
  assert(live.includes("['hero', 'middle', 'products', 'all'].indexOf(e.target)"));
});
t('a new pick REPLACES the whole saved stack (one engine max)', () => {
  assert(editor.includes('r148: HERO-ONLY placement'));
  assert(editor.includes('window.dkEffects = [eff];'), 'applyTemplate swaps the entire stack');
  assert(!editor.includes('window.dkEffects.push(eff)'), 'no more pushing onto old stacks');
  assert(editor.includes("try { rootStyle.removeProperty('--dk-below-vars'); } catch (_eBelow) {}"),
    'the r144 below-hero theme is dropped with the old stack on a new pick');
});
t('r149: a template pick changes ONLY the hero - no theme vars anywhere', () => {
  assert(!editor.includes('Object.keys(tpl.vars).forEach'), 'no whole-store theme paint on a pick');
  assert(!editor.includes("window.dkApplyBelowTheme(tpl.vars);"), 'no below-hero theme paint on a pick');
  assert(editor.includes('r149: EFFECT ONLY - a template pick does NOT touch the theme any more'));
  assert(editor.includes('One tap - the effect plays on the hero. No theme, no colors, no other section changes.'));
});
t('r149: removing the effect via the list is the way to clear', () => {
  assert(editor.includes('window.dkRemoveEffect = function (i) {'), 'the remove button path stays');
  assert(!editor.includes('dkClearSpot'), 'the old dropdown clear path is gone with the dropdowns');
});

console.log('r148: performance - global engine resolution cap');
t('customer devices cap at 1x, editor preview at 1.5x', () => {
  const iLive = live.indexOf('window.DK_MAX_DPR = 1;');
  const iLiveScript = live.indexOf('<script src="/builder/dk-templates.js">');
  assert(iLive > -1 && iLive < iLiveScript, '404.html sets DK_MAX_DPR = 1 BEFORE the engines load');
  assert(live.includes('r148: cap template-engine resolution on customer devices'));
  const iEd = editor.indexOf('window.DK_MAX_DPR = 1.5;');
  const iEdScript = editor.indexOf('<script src="dk-templates.js">');
  assert(iEd > -1 && iEd < iEdScript, 'editor.html sets DK_MAX_DPR = 1.5 BEFORE the engines load');
});
t('all four DPR sites in dk-templates.js respect the cap', () => {
  assert(T.includes('view.ratio = Math.min(settings.dpr || window.devicePixelRatio || 1, window.DK_MAX_DPR || 2);'));
  assert(T.includes('dpr = Math.min(window.devicePixelRatio || 1, Math.max(maxDpr, 0.5), window.DK_MAX_DPR || 9);'));
  assert(T.includes('var dpr = Math.min(window.devicePixelRatio || 1, window.DK_MAX_DPR || 9);'));
  assert(T.includes('dpr = Math.min(window.DK_MAX_DPR || 2, window.devicePixelRatio || 1);'));
});

console.log('r148: moving text keeps working');
t('moving text wiring: controls, save, restore, live render, startup insurance', () => {
  assert(editor.includes("id=\"dkMoveText\""), 'text input present');
  assert(editor.includes("id=\"dkMoveTextOn\""), 'Show on store toggle present');
  assert(editor.includes('r148: draw the saved moving text once at startup'), 'startup render call added');
  assert(editor.includes('window.dkApplyMoveText();'));
  assert(editor.includes("--dk-move-text"), 'root vars still saved');
  assert(live.includes('dkMoveTextBob'), 'live animation keyframes still there');
  assert(live.includes("class=\"dk-move-text\"") || live.includes("dk-move-text"), 'live render block intact');
});

console.log('r148: nothing else moved');
t('trust-box order kept; effect rows keep pictures + remove only', () => {
  assert(editor.includes('r146: the trust boxes are back in their ORIGINAL spot'));
  assert(editor.includes('class="dk-eff-pic'), 'pictures button kept');
  assert(editor.includes('class="dk-eff-x"'), 'remove button kept');
  assert(!editor.includes('class="dk-eff-up"') && !editor.includes('class="dk-eff-down"'), 'up/down placement buttons removed (r149)');
  assert(!editor.includes(".dk-effect-row .dk-eff-up"), 'up/down CSS removed (r149)');
  assert(editor.includes('window.dkSyncSpotRows = function () {};'), 'sync stub keeps old callers safe');
});
t('hero -> proof -> products order holds in editor AND live', () => {
  const vh = editor.slice(editor.indexOf('<div class="view-panel active" id="view-home">'), editor.indexOf('<!-- VIEW 2'));
  assert(vh.indexOf('class="hero"') < vh.indexOf('<section class="proof-section">') &&
         vh.indexOf('<section class="proof-section">') < vh.indexOf('<section class="section-container">'),
    'editor order hero -> proof -> products');
  assert(live.includes('r146: the trust boxes are back in their ORIGINAL spot'));
});

process.exitCode = failed ? 1 : 0;
console.log(failed ? 'r148 FAILED: ' + failed + ' assertion(s)' : 'r148: all ' + passed + ' assertions passed');
