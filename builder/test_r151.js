/* r151: ONE ENGINE + MOBILE DASHBOARD BREATHING ROOM.
   1. The "two prismas" bug: old pre-r148 saves could carry a hero effect AND a
      whole-store effect, so the SAME shader painted once in the hero and once
      behind the whole store. Both restore paths (editor preview + live store)
      now collapse the saved stack to a SINGLE effect, preferring the whole-store
      locked background ("fixed on") and falling back to the first saved effect.
   2. The Overview dashboard panel gets phone-only breathing room: more padding in
      the analytics card, bigger gaps between the shop cards / chart / product
      tiles, and a little more room under the Overview heading. Laptop untouched. */
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const editor = fs.readFileSync('editor.html', 'utf8');
const live = fs.readFileSync('../404.html', 'utf8');

console.log('r151: the editor restore keeps ONE engine');
t('dedupe exists in the editor restore path', () => {
  assert(editor.includes('r151: ONE engine only - old pre-r148 saves can carry a hero effect AND'), 'r151 comment present');
  assert(editor.includes("window.dkEffects.filter(function (e) { return e.target === 'all'; })[0] || window.dkEffects[0]"), 'prefers the whole-store locked effect, else the first saved effect');
  assert(editor.includes('if (window.dkEffects.length > 1) {'), 'only collapses when there is more than one');
});

console.log('r151: the live store restore keeps ONE engine');
t('dedupe exists in the live restore path', () => {
  assert(live.includes('r151: ONE engine only - old pre-r148 saves can carry a hero effect AND'), 'r151 comment present');
  assert(live.includes("effects.filter(function (e) { return e.target === 'all'; })[0] || effects[0]"), 'prefers the whole-store locked effect, else the first saved effect');
  assert(live.includes('if (effects.length > 1) {'), 'only collapses when there is more than one');
});

console.log('r151: the single kept engine still renders');
t('empty and single stacks are untouched', () => {
  /* editor: a zero-length stack still clears the legacy attribute and renders nothing */
  assert(editor.includes('const dkHasStack = window.dkEffects.length > 0;'), 'empty-stack guard intact');
  assert(editor.includes('if (dkHasStack) cv.removeAttribute(\'data-dk-tpl\'); else cv.setAttribute(\'data-dk-tpl\', tplId);'), 'legacy fallback for missing stacks intact');
  assert(editor.includes('window.dkApplyAllEffects();'), 'the kept effect is re-applied through the single mount path');
  /* live: with a real stack the legacy painted decorations stay OFF the root */
  assert(live.includes("root.removeAttribute('data-dk-tpl');"), 'r147 guarantee: no double paint from legacy decorations');
  assert(live.includes("root.setAttribute('data-dk-tpl', tpl);"), 'pre-r129 legacy saves keep the old mount');
  assert(live.includes('dkEnsureStoreBg'), 'whole-store locked background layer still available');
});

console.log('r151: mobile dashboard breathing room');
t('phone-only spacing block for the Overview panel', () => {
  assert(live.includes('r151: MOBILE DASHBOARD BREATHING ROOM'), 'r151 CSS comment present');
  assert(live.includes('@media (max-width: 640px) {'), 'phone-only media query');
  assert(live.includes('#panel-dash .glass-card {'), 'analytics card padding override');
  assert(live.includes('#panel-dash .dk-analytics-grid {'), 'gap between the cards column and the chart');
  assert(live.includes('#panel-dash .dk-analytics-cards {'), 'gap between the shop cards');
  assert(live.includes('#panel-dash #dashGrid {'), 'gap between the product tiles');
  /* the markup it targets is still there */
  assert(live.includes('id="panel-dash"'), 'Overview panel present');
  assert(live.includes('dk-analytics-grid'), 'analytics grid class present');
  assert(live.includes('id="dashGrid"'), 'product grid present');
});

console.log('r150 guarantees intact');
t('clean AI popup + monogram + no mobile buttons', () => {
  assert(!editor.includes('Assalamu Alaikum'), 'no salutation');
  assert(editor.includes('dk-brand-mark'), 'monogram present');
  assert(editor.includes(".studio-sidebar.dk-collapsed .studio-brand-word { display: none; }"), 'collapsed brand word hidden');
  assert(!editor.includes("id=\"dkMobileClose\"") && !editor.includes("id=\"dkMobileEditBtn\""), 'mobile buttons still gone');
});

console.log('r149/r148 guarantees intact');
t('hero-only picks, 30fps cap, DPR cap', () => {
  assert(editor.includes('r149: EFFECT ONLY - a template pick does NOT touch the theme any more'), 'hero-only pick comment');
  assert(editor.includes('window.dkEffects = [eff];'), 'a pick replaces the whole saved stack');
  assert(editor.includes('window.dkSyncSpotRows = function () {};'), 'spot picker still removed');
  assert(fs.readFileSync('dk-templates.js', 'utf8').includes('window.__dkRafCapped'), '30fps rAF cap still installed');
  assert(fs.readFileSync('dk-templates.js', 'utf8').includes('DK_MAX_DPR'), 'DPR cap sites still wired');
});

process.exitCode = failed ? 1 : 0;
console.log(failed ? 'r151 FAILED: ' + failed + ' assertion(s)' : 'r151: all ' + passed + ' assertions passed');
