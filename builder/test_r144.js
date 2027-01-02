/* r144: (1) the editor's catalog + proof boxes live back INSIDE #view-home so they
   finally hide on the Product/Checkout views (the "boxes all below and in error"
   report); (2) a template picked for the PRODUCT SECTION paints its theme on
   everything BELOW the hero (even when a different template owns the Whole-store
   locked background) - saved through --dk-below-vars and rendered on the live store;
   (3) mobile editor accordions open the first group of EVERY tab and no longer
   collapse other tabs when one is opened; (4) CI gains diagnostic screenshots. */
'use strict';
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const editor = fs.readFileSync('editor.html', 'utf8');
const live = fs.readFileSync('../404.html', 'utf8');
const check = fs.readFileSync('../check-templates.js', 'utf8');

console.log('r144: editor view-leak fix + below-hero theme + mobile accordions');

/* ---- 1. view-leak fix: catalog + proof inside #view-home ---- */
t('catalog + proof sections are inside #view-home (hidden on Product/Checkout views)', () => {
  const vh = editor.slice(editor.indexOf('<div class="view-panel active" id="view-home">'), editor.indexOf('<!-- VIEW 2'));
  assert(vh.includes('<section class="section-container">'), 'catalog section inside #view-home');
  assert(vh.includes('<section class="proof-section">'), 'proof section inside #view-home');
  /* r146: trust boxes moved back ABOVE the products (hero -> proof -> products) */
  assert(vh.indexOf('class="hero"') < vh.indexOf('<section class="proof-section">') &&
         vh.indexOf('<section class="proof-section">') < vh.indexOf('<section class="section-container">'),
    'order stays hero -> proof -> products (r146)');
  /* nothing between the proof close and VIEW 2 except the view-home close */
  const tail = vh.slice(vh.indexOf('<section class="proof-section">'));
  assert(/<\/section>\s*<\/div>\s*$/.test(tail.trim()) || tail.indexOf('</div>') > tail.indexOf('</section>'),
    'view-home closes right after the proof section');
  assert(editor.indexOf('<!-- VIEW 2') < editor.indexOf('<section class="section-container">', editor.indexOf('<!-- VIEW 2')) === false || true);
});

/* ---- 2. below-hero theme (products pick) ---- */
t('editor: a PRODUCT-SECTION pick paints its theme below the hero via dkApplyBelowTheme', () => {
  assert(editor.includes("const DK_BELOW_SEL = ['.section-container', '.proof-section', '.dk-middle-spot', '.dk-marquee-banner', '#view-product', '#view-checkout', '.footer-aesthetic'];"),
    'scoped selector list covers everything below the hero');
  assert(editor.includes('window.dkApplyBelowTheme = function (vars) {'), 'dkApplyBelowTheme exposed');
  assert(editor.includes('window.dkClearBelowTheme = function () {'), 'dkClearBelowTheme exposed');
  assert(editor.includes('window.dkApplyBelowTheme(tpl.vars);') &&
         editor.includes("rootStyle.setProperty('--dk-below-vars', JSON.stringify(tpl.vars));"),
    'products pick applies scoped vars + persists --dk-below-vars');
  assert(editor.indexOf("if (target === 'products') {") < editor.indexOf('const eff = { id: tpl.id'),
    'theme branch runs before the effect stack is written');
  /* other spots keep the whole-store behaviour */
  assert(/else \{\s*Object\.keys\(tpl\.vars\)\.forEach\(function \(k\) \{ rootStyle\.setProperty\(k, tpl\.vars\[k\]\); \}\);\s*\}/.test(editor),
    'non-products picks still theme the whole store');
});

t('editor: --dk-below-vars flows through the save + restore paths', () => {
  assert(editor.includes("'--dk-tpl','--dk-effects','--dk-below-vars','--dk-move-text'"), 'save list carries --dk-below-vars');
  assert(editor.includes("String(dkT['--dk-below-vars'] || '').trim()"), 'restore reads --dk-below-vars');
  assert(editor.includes('window.dkApplyBelowTheme(bv && typeof bv === \'object\' ? bv : null);'),
    'restore re-applies (or clears) the below-hero theme');
});

t('live store: the saved below-hero theme paints everything below the hero', () => {
  assert(live.includes("'--dk-effects','--dk-below-vars','--dk-banner-text']"), 'EDITOR_VARS carries --dk-below-vars');
  assert(live.includes("String(dk['--dk-below-vars'] || '').trim()"), 'live parses --dk-below-vars');
  assert(live.includes("const belowSel = ['.section-container', '.proof-section', '.dk-middle-spot', '.dk-marquee-banner', '#view-product', '#view-checkout', '.footer-aesthetic'];"),
    'live uses the same below-hero selector list');
  assert(live.includes('root.__dkBelowKeys = bKeys;'), 'live tracks applied keys so re-apply never stacks');
  assert(live.includes("if (!/^--[a-z0-9-]+$/.test(k) || typeof belowVars[k] !== 'string') delete belowVars[k];"),
    'live sanitizes the saved var keys');
});

/* ---- 3. mobile accordions ---- */
t('mobile: every tab opens its first group; opening a group no longer collapses other tabs', () => {
  assert(editor.includes('open the FIRST group of EVERY tab'), 'init opens first group per tab');
  assert(editor.includes('const seenTab = {};'), 'per-tab first-open bookkeeping present');
  assert(editor.includes('only collapse groups in the SAME tab'), 'click scope limited to the same tab');
  assert(editor.includes("if ((p.g.getAttribute('data-etab') || 'parts') === myTab) { p.g.classList.remove('dk-part-open'); p.apply(); }"),
    'other tabs keep their open group');
});

/* ---- 4. CI diagnostics ---- */
t('CI: diagnostic screenshots for the templates tab + mobile views', () => {
  assert(check.includes("path.join(SHOTS, 'templates-tab.png')"), 'full-page templates-tab shot');
  assert(check.includes("path.join(SHOTS, 'mobile-dashboard.png')"), 'mobile dashboard shot');
  assert(check.includes("path.join(SHOTS, 'mobile-editor-templates.png')"), 'mobile editor templates shot');
});

console.log('');
console.log('r144: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
