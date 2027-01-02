/* r141: PICKER PER SPOT — labeled rows (Whole store / Hero / Product page) each
   showing what template sits there and driving the spot the template cards apply to;
   r146: exactly THREE spots (the middle-banner row is gone from the UI) and each row
   opens a dropdown of templates with pictures + a "No template" escape;
   plus the OPTIONAL middle text banner — a scrolling strip between hero and products
   (glides left to right), saved via --dk-banner-text and rendered on the live store. */
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const editor = fs.readFileSync('editor.html', 'utf8');
const live = fs.readFileSync('../404.html', 'utf8');

console.log('r141: picker per spot (REMOVED in r149 - the cards are enough)');
t('NO spot rows at all - r149 removed the picker UI, template cards only', () => {
  assert(!editor.includes('id="dkSpotRows"'), 'spot rows host is gone (r149)');
  assert(!editor.includes('dk-spot-row'), 'no spot row markup or CSS (r149)');
  assert(!editor.includes('dk-spot-menu'), 'no picture dropdown (r149)');
  assert(!editor.includes('dk-spot-opt'), 'no dropdown options (r149)');
  /* the hidden select keeps every option so saved multi-spot stores still restore */
  assert(editor.includes('<option value="middle">Middle banner (between hero &amp; products)</option>'));
  assert(editor.includes('id="dkEffectTarget" class="studio-input" aria-label="Effect placement" style="display:none;"'));
});
t('dkSyncSpotRows is a safe no-op stub (old callers keep working)', () => {
  assert(editor.includes('r149: SPOT PICKER REMOVED - THE CARDS ARE ENOUGH'));
  assert(editor.includes('window.dkSyncSpotRows = function () {};'));
  assert(editor.includes('window.dkRenderEffectList = function () {'));
});
t('effect-list render still calls the (no-op) sync', () => {
  assert(editor.includes("window.dkSyncSpotRows();\n        return;"));
  assert(editor.includes("      });\n      window.dkSyncSpotRows();\n    };\n    window.dkRemoveEffect"));
});

console.log('r141: optional middle text banner');
t('editor control: text input + Show on store toggle (off by default)', () => {
  assert(editor.includes('id="dkBannerText" class="studio-input"'));
  assert(editor.includes('id="dkBannerOn" class="dk-part-btn" aria-pressed="false"'));
  assert(editor.includes('Middle text banner (optional)'));
});
t('editor renders the marquee between hero and products, left to right', () => {
  assert(editor.includes('window.dkApplyBanner = function () {'));
  assert(editor.includes("el.innerHTML = '<div class=\"dk-marquee-track\"><span></span><span></span></div>';"));
  assert(editor.includes('hero.parentNode.insertBefore(el, hero.nextSibling);'));
  assert(editor.includes('@keyframes dkMarquee { from { transform: translateX(-50%); } to { transform: translateX(0); } }'));
  assert(editor.includes('.dk-marquee-banner { position: relative; overflow: hidden;'));
  assert(editor.includes('@media (prefers-reduced-motion: reduce) { .dk-marquee-track { animation: none; } }'));
});
t('banner text flows through the dk_theme save path (--dk-banner-text)', () => {
  assert(editor.includes("rs.setProperty('--dk-banner-text', on && text ? text : '');"));
  assert(editor.includes("'--dk-move-text-on','--dk-banner-text'].forEach"));
  assert(editor.includes('window.dkSyncBannerVars = function () {'));
  /* restore path */
  assert(editor.includes("const bnSaved = String(dkT['--dk-banner-text'] || '').trim();"));
});
t('live store renders the same banner (and only when saved)', () => {
  assert(live.includes("'--dk-effects','--dk-below-vars','--dk-banner-text'];"));
  assert(live.includes("const bnText = String(dk['--dk-banner-text'] || '').trim();"));
  assert(live.includes('heroBn.parentNode.insertBefore(bnEl, heroBn.nextSibling);'));
  assert(live.includes('@keyframes dkMarquee{from{transform:translateX(-50%)}to{transform:translateX(0)}}'));
  /* old banner removed before re-render (no stacking) */
  assert(live.includes("const oldBn = root.querySelector('.dk-marquee-banner');"));
  assert(live.includes('if (oldBn) oldBn.remove();'));
});

console.log('r141: nothing else broken');
t('r140 whole-store background untouched', () => {
  assert(editor.includes('window.dkEnsureStoreBg = function (canvas) {'));
  assert(editor.includes("if (target === 'all') { const bg = window.dkEnsureStoreBg(canvas); if (bg) out.push(bg); }"));
  assert(live.includes("if (eff.target === 'all') { const bgEl = dkEnsureStoreBg(); if (bgEl) targets.push(bgEl); }"));
});
t('moving text + middle effect spot untouched', () => {
  assert(editor.includes('window.dkApplyMoveText = function () {'));
  assert(editor.includes('window.dkEnsureMiddleSpot = function (canvas) {'));
  assert(live.includes('const dkEnsureMiddleSpot = function () {'));
});

console.log('');
console.log('r141: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
