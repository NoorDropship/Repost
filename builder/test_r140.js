/* r140: a "Whole store" effect mounts ONE locked full-bleed background layer
   (.dk-store-bg behind all store content) in BOTH the editor and the live store —
   no more double hero+products overlay mount (the "adding instead of background" glitch).
   'all' is now its own displacement spot and can coexist with spot overlays. */
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const editor = fs.readFileSync('editor.html', 'utf8');
const live = fs.readFileSync('../404.html', 'utf8');

console.log('r140: editor — whole-store background layer');
t('editor: dkEnsureStoreBg exists and builds a first-child .dk-store-bg layer', () => {
  assert(editor.includes('window.dkEnsureStoreBg = function (canvas)'));
  assert(editor.includes("bg.className = 'dk-store-bg';"));
  assert(editor.includes("canvas.insertBefore(bg, canvas.firstChild);"));
  assert(editor.includes("canvas.classList.add('dk-has-store-bg');"));
  assert(editor.includes('position:absolute !important;left:0;top:0;width:100%;z-index:0;overflow:hidden;pointer-events:none;'));
});
t('editor: background height tracks the scrollable store (ResizeObserver fit)', () => {
  assert(editor.includes('bg.style.height = Math.max(canvas.scrollHeight, canvas.clientHeight') || editor.includes('canvas.scrollHeight'));
  assert(editor.includes('new ResizeObserver(fit)'));
});
t('editor: target \'all\' now resolves to the background layer, NOT hero+products', () => {
  assert(editor.includes("if (target === 'all') { const bg = window.dkEnsureStoreBg(canvas); if (bg) out.push(bg); }"));
  assert(!editor.includes("if (target === 'all') { if (hero) out.push(hero); if (products && products !== hero) out.push(products); }"), 'old double-mount still present');
});
t('editor: re-applying effects removes leftover background layers (no stacking)', () => {
  assert(editor.includes("canvas.querySelectorAll(':scope > .dk-store-bg')"));
  assert(editor.includes("canvas.classList.remove('dk-has-store-bg');"));
  assert(editor.includes('el.__dkBgRo.disconnect'));
});
t('editor: CSS scopes the locked background layer', () => {
  assert(editor.includes('#storeCanvas > .dk-store-bg { position: absolute; left: 0; top: 0; width: 100%; z-index: 0; overflow: hidden; pointer-events: none; }'));
  assert(editor.includes('#storeCanvas.dk-has-store-bg > *:not(.dk-store-bg):not(style) { position: relative; z-index: 1; }'));
});

console.log('r140: live store (404.html) — mirrored background layer');
t('live: dkEnsureStoreBg exists (root-scoped) and raises content above the layer', () => {
  assert(live.includes('const dkEnsureStoreBg = function () {'));
  assert(live.includes("bg.className = 'dk-store-bg';"));
  assert(live.includes("root.classList.add('dk-has-store-bg');"));
  assert(live.includes(".dk-has-store-bg > *:not(.dk-store-bg):not(style){position:relative;z-index:1;}"));
});
t('live: target \'all\' mounts the background, old double-mount is gone', () => {
  assert(live.includes("if (eff.target === 'all') { const bgEl = dkEnsureStoreBg(); if (bgEl) targets.push(bgEl); }"));
  assert(!live.includes("if (eff.target === 'all') { if (heroEl) targets.push(heroEl); if (productsEl && productsEl !== heroEl) targets.push(productsEl); }"), 'old double-mount still present');
});
t('live: leftover background layers are cleaned before re-mounting', () => {
  assert(live.includes("root.querySelectorAll(':scope > .dk-store-bg')"));
  assert(live.includes("root.classList.remove('dk-has-store-bg');"));
});

console.log('r140: displacement — \'all\' is its own spot');
t('editor: whole-store no longer displaces hero/products effects (and vice versa)', () => {
  assert(!editor.includes("const eSpots = e.target === 'all' ? ['hero', 'products'] : [e.target];"));
  assert(!editor.includes("const effSpots = target === 'all' ? ['hero', 'products'] : [target];"));
  /* r148: applyTemplate replaces the whole stack, so only dkMoveEffect still carries the r140 marker */
  assert((editor.match(/const eSpots = \[e.target\]; \/\* r140: 'all' is its own spot \(the locked background\) \*\//g) || []).length === 1);
  assert(editor.includes("window.dkEffects = [eff];"), 'r148: a new pick replaces the whole stack');
});
t('other spot targets unchanged (hero / middle / products)', () => {
  assert(editor.includes("if (target === 'hero' && hero) out.push(hero);"));
  assert(editor.includes("if (target === 'middle') { const mid = window.dkEnsureMiddleSpot(canvas); if (mid) out.push(mid); }"));
  assert(editor.includes("if (target === 'products' && products) out.push(products);"));
  assert(live.includes("if (eff.target === 'hero' && heroEl) targets.push(heroEl);"));
  assert(live.includes("if (eff.target === 'middle') { const mid = dkEnsureMiddleSpot(); if (mid) targets.push(mid); }"));
  assert(live.includes("if (eff.target === 'products' && productsEl) targets.push(productsEl);"));
});
t('save pipeline intact (--dk-effects still saved + validated whitelist keeps \'all\')', () => {
  assert(editor.includes("'--dk-effects'"));
  assert(live.includes("'hero', 'middle', 'products', 'all'"));
  assert(editor.includes('window.dkSaveEffects'));
});

console.log('');
console.log('r140: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
