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

console.log('r148: hero-only picker');
t('exactly ONE spot row remains - Hero banner', () => {
  const n = (editor.match(/class="dk-spot-row" data-spot=/g) || []).length;
  assert(n === 1, 'exactly 1 spot row, found ' + n);
  assert(editor.includes('class="dk-spot-row" data-spot="hero"'), 'the remaining row is the hero row');
  assert(editor.includes('<span class="dk-spot-name">Hero banner</span>'));
  assert(editor.includes('the only spot templates go'), 'hero row desc says it is the only spot');
  assert(editor.includes('r148: HERO ONLY - templates and effects can be used on the HERO alone'));
  assert(!editor.includes('data-spot="all"'), 'whole-store (locked) row removed from the UI');
  assert(!editor.includes('data-spot="products"'), 'product-page row removed from the UI');
  assert(!editor.includes('data-spot="middle"'), 'middle row removed from the UI');
});
t('restore compat: hidden select keeps all four target options', () => {
  assert(editor.includes('<option value="hero"'));
  assert(editor.includes('<option value="middle">Middle banner (between hero &amp; products)</option>'));
  assert(editor.includes('<option value="products"'));
  assert(editor.includes('<option value="all"'));
  /* the live target mapping is UNCHANGED so old multi-spot saves still render */
  assert(live.includes("['hero', 'middle', 'products', 'all'].indexOf(e.target)"));
  /* r147 guarantees intact while we touched the picker */
  assert(editor.includes("dkTemplates.hostCss()"), 'editor still prefers hostCss() (r147)');
  assert(live.includes("root.removeAttribute('data-dk-tpl')"), 'live stack path still drops data-dk-tpl (r147)');
});
t('a new pick REPLACES the whole saved stack (one engine max)', () => {
  assert(editor.includes('r148: HERO-ONLY placement'));
  assert(editor.includes('window.dkEffects = [eff];'), 'applyTemplate swaps the entire stack');
  assert(!editor.includes('window.dkEffects.push(eff)'), 'no more pushing onto old stacks');
  assert(editor.includes("rootStyle.removeProperty('--dk-below-vars'); } catch (_eR2) {}"),
    'the r144 below-hero theme is dropped with the old stack on a new pick');
});
t('"No template" clears the ENTIRE stack', () => {
  assert(editor.includes('r148: "No template" - the hero is the ONLY spot, so clearing it clears the whole'));
  const fn = editor.slice(editor.indexOf('window.dkClearSpot = function (spot) {'), editor.indexOf('window.dkClearSpot = function (spot) {') + 500);
  assert(fn.includes('window.dkEffects = [];'), 'dkClearSpot empties the stack');
  assert(fn.includes('window.dkApplyBelowTheme(null)'), 'and drops the below-hero theme');
  assert(fn.includes("rootStyle.removeProperty('--dk-below-vars')"));
  assert(fn.includes('window.dkSaveEffects();\n      window.dkSyncSpotRows();'), 'clear still saves + syncs');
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
t('trust-box order + spot dropdown machinery kept', () => {
  assert(editor.includes('r146: the trust boxes are back in their ORIGINAL spot'));
  assert(editor.includes("(function dkBindSpotRows() {"), 'per-spot dropdown builder still bound');
  assert(editor.includes("none.setAttribute('data-none', '1');"), 'No template option still built');
  assert(editor.includes('<span class="dk-spot-opt-name">No template</span>'));
  assert(editor.includes("opt.innerHTML = '<span class=\"dk-spot-opt-art\">' + tplArtHtml(t) + '</span><span class=\"dk-spot-opt-name\">' + t.name + '</span>';"),
    'dropdown options still show the template picture');
  assert(editor.includes("if (target === 'products') {\n        window.dkApplyBelowTheme(tpl.vars);"),
    'r144 below-hero theme branch kept for old saved stores');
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
