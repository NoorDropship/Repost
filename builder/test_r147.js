/* r147: NO DOUBLE TEMPLATE - the legacy painted hero decorations (LEGACY_CSS keyed on
   [data-dk-tpl=...], e.g. one beams/halftone/aurora pattern inside the hero) must never
   fire while the REAL engine is also mounted. Stores with a real effect stack (the only
   kind the editor saves since r129) keep data-dk-tpl OFF and inject HOST_CSS only, in the
   editor preview AND on the live store; pre-r129 legacy saves keep the old behaviour. */
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

/* run dk-templates.js in a sandbox to inspect its exports */
const T = (function () {
  const src = fs.readFileSync(__dirname + '/dk-templates.js', 'utf8');
  const sandbox = { window: {}, console };
  new Function('window', 'console', src)(sandbox.window, console);
  return sandbox.window.dkTemplates;
})();

console.log('r147: dk-templates exports');
t('hostCss() ships ONLY the engine host CSS - no painted legacy decorations', () => {
  assert(typeof T.hostCss === 'function', 'hostCss must be a function');
  const host = T.hostCss();
  assert(host.includes('[data-dk-engine]') && host.includes('.dk-engine-target') && host.includes('.grainient-canvas'),
    'hostCss keeps the engine host positioning rules');
  /* the positioning rule in HOST_CSS may MENTION those ids, but it must never PAINT anything:
     no generated layers (::before/::after) and no legacy animation keyframes */
  assert(!host.includes('::before') && !host.includes('::after') &&
         !host.includes('dkAurora') && !host.includes('dkBeams') && !host.includes('dkPulse'),
    'hostCss must NOT contain the painted legacy hero decorations');
  /* canvasCss (legacy stores) still carries them */
  const full = T.canvasCss();
  assert(full.includes('[data-dk-tpl="aurora"]') && full.includes('[data-dk-tpl="beams"]'),
    'canvasCss keeps LEGACY_CSS for pre-r129 stores');
  assert(full === T.hostCss() + '\n' + full.slice(full.indexOf('[data-dk-engine]') === 0 ? T.hostCss().length + 1 : 0) || full.includes(T.hostCss()),
    'canvasCss still includes the host CSS');
});

const editor = fs.readFileSync('editor.html', 'utf8');
const live = fs.readFileSync('../404.html', 'utf8');

console.log('r147: editor preview matches (no second copy)');
t('editor canvas CSS prefers hostCss', () => {
  assert(editor.includes("typeof window.dkTemplates.hostCss === 'function') ? window.dkTemplates.hostCss()"),
    'DK_TPL_CSS must use hostCss when available');
  assert(editor.includes('r147: HOST_CSS only for the editor canvas'));
});
t('editor restore of a stack save: attr off + hostCss only', () => {
  assert(editor.includes('const dkHasStack = window.dkEffects.length > 0;'));
  assert(editor.includes("if (dkHasStack) cv.removeAttribute('data-dk-tpl'); else cv.setAttribute('data-dk-tpl', tplId);"));
  assert(editor.includes("(dkHasStack && typeof window.dkTemplates.hostCss === 'function') ? window.dkTemplates.hostCss() : window.dkTemplates.canvasCss();"));
  /* legacy single-id saves keep the old canvasCss path (substring kept for test_r127) */
  assert(editor.includes('window.dkTemplates.canvasCss()'));
});

console.log('r147: live store honours it too');
t('stack saves: data-dk-tpl OFF + hostCss-only injection', () => {
  assert(live.includes('function dkEnsureTplStyle(withLegacy) {'));
  assert(live.includes("withLegacy === false && typeof window.dkTemplates.hostCss === 'function' ? window.dkTemplates.hostCss() : window.dkTemplates.canvasCss()"));
  assert(live.includes("root.removeAttribute('data-dk-tpl');\n              dkEnsureTplStyle(false);"),
    'the stack path must drop data-dk-tpl and skip LEGACY_CSS');
  assert(live.includes("root.setAttribute('data-dk-tpl', tpl);\n              dkEnsureTplStyle();"),
    'pre-r129 saves keep the old attribute + full CSS');
  assert(live.includes('r147: with a real effect stack, data-dk-tpl stays OFF the root'));
});
t('earlier guarantees intact (r146 empty stack + legacy fallback)', () => {
  assert(live.includes('if (Array.isArray(effects) && window.dkTemplates && typeof window.dkTemplates.mount === \'function\') {'));
  assert(live.includes('if (!mounted && effects.length) {'));
  assert(live.includes("if (heroEl) window.dkTemplates.mount(heroEl, tpl, { images: dkStoreImages('products') });"));
  assert(live.includes("'--dk-effects','--dk-below-vars','--dk-banner-text']"));
});
t('old orders and r146 features untouched', () => {
  const vh = editor.slice(editor.indexOf('<div class="view-panel active" id="view-home">'), editor.indexOf('<!-- VIEW 2'));
  assert(vh.indexOf('class="hero"') < vh.indexOf('<section class="proof-section">') &&
         vh.indexOf('<section class="proof-section">') < vh.indexOf('<section class="section-container">'),
    'hero -> proof -> products stays');
  assert(!editor.includes('class="dk-spot-row" data-spot="middle"'), 'middle spot row stays gone');
  assert(!editor.includes('dk-spot-row'), 'r149: the whole spot-row UI is gone');
  assert(editor.includes('r149: SPOT PICKER REMOVED'), 'r149 marker present');
});

console.log('');
console.log('r147: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
