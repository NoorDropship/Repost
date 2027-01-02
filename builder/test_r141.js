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

console.log('r141: picker per spot');
t('three spot rows exist (Whole store / Hero / Product page) — middle removed in r146', () => {
  assert(editor.includes('id="dkSpotRows" class="dk-spot-rows"'));
  for (const spot of ['all', 'hero', 'products']) {
    assert(editor.includes('class="dk-spot-row" data-spot="' + spot + '"'), 'missing row ' + spot);
  }
  assert(!editor.includes('class="dk-spot-row" data-spot="middle"'), 'middle spot row must be gone from the UI (r146)');
  /* the hidden select keeps its middle option so saved stores with a middle effect still restore */
  assert(editor.includes('<option value="middle">Middle banner (between hero &amp; products)</option>'));
  assert(editor.includes('<span class="dk-spot-name">Whole store</span><span class="dk-spot-desc">locked background behind everything</span>'));
});
t('rows drive the same #dkEffectTarget the template cards read', () => {
  assert(editor.includes('window.dkSyncSpotRows = function () {'));
  assert(editor.includes("if (ts) ts.value = spot;"));
  assert(editor.includes("window.dkSyncSpotRows();"));
  /* the select stays in the DOM (hidden) as the state holder */
  assert(editor.includes('id="dkEffectTarget" class="studio-input" aria-label="Effect placement" style="display:none;"'));
  /* rows show the template currently on each spot */
  assert(editor.includes("c.textContent = eff ? (eff.name || eff.id) : 'Empty';"));
});
t('spot rows refresh after every effect-list render', () => {
  assert(editor.includes("window.dkSyncSpotRows();\n        return;"));
  assert(editor.includes("      });\n      window.dkSyncSpotRows();\n    };\n    window.dkRemoveEffect"));
});
t('spot row CSS present', () => {
  assert(editor.includes('.dk-spot-rows { display: flex; flex-direction: column; gap: 6px;'));
  assert(editor.includes('.dk-spot-row.active { border-color: #6758df;'));
  assert(editor.includes('.dk-spot-cur { margin-left: auto;'));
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
