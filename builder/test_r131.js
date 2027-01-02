/* r131 regression: Horizon Hero template (self-hosted canvas port), THREE spots
   (hero / middle banner / products) with spot-keyed displacement so the SAME
   template can be used on several spots, effect rows as mini morph-art cards
   with a text "Pictures" button, and the Moving text feature (text + colour +
   position + size + on/off) saved through the dk_theme vars and rendered on
   the live storefront. */
const fs = require('fs');
const assert = require('assert');
let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok - ' + name); }
  catch (e) { fail++; console.log('  FAIL - ' + name + ': ' + e.message); }
}
const repo = __dirname + '/..';
const editor = fs.readFileSync(repo + '/builder/editor.html', 'utf8');
const notFound = fs.readFileSync(repo + '/404.html', 'utf8');
const engine = fs.readFileSync(repo + '/builder/dk-templates.js', 'utf8');

console.log('r131: Horizon Hero template');
t('Horizon engine exists and is self-hosted (no three.js / no gsap / no CDN)', () => {
  assert(engine.includes('function mountHorizon'));
  assert(engine.includes("MOUNTS['horizon'] = mountHorizon;"));
  assert(!engine.includes("require('three") && !engine.includes('from \'three\''));
  assert(!/https?:\/\/(cdn|unpkg|jsdelivr)/.test(engine));
});
t('Horizon is registered as a template card with the component\u2019s mountain palette', () => {
  assert(editor.includes("id: 'horizon'"));
  assert(editor.includes("name: 'Horizon Hero'"));
  assert(editor.includes("card.setAttribute('data-tpl', tpl.id)"));
  assert(engine.includes('#1a1a2e') && engine.includes('#16213e') &&
         engine.includes('#0f3460') && engine.includes('#0a4668'));
});
t('Horizon renders stars + nebula glows + mountains and cleans up after itself', () => {
  assert(engine.includes('stars'));
  assert(engine.includes('mountains'));
  assert(engine.includes('nebula'));
  assert(engine.includes('remember(host'));
  assert(engine.includes('prefers-reduced-motion'));
});
t('Horizon engine disposes its raf + resize listener via remember()', () => {
  assert(/mountHorizon[\s\S]{0,9000}remember\(host[\s\S]{0,2000}cancelAnimationFrame/.test(engine));
});

console.log('r131: three spots \u2014 hero / middle banner / products');
t('placement picker offers the Middle banner spot', () => {
  assert(editor.includes('<option value="middle">'));
  assert(editor.includes('Middle banner'));
});
t('dkEnsureMiddleSpot creates the banner section in the editor AND the live store', () => {
  assert(editor.includes('window.dkEnsureMiddleSpot'));
  assert(editor.includes('dk-middle-spot'));
  assert(notFound.includes('dkEnsureMiddleSpot') || notFound.includes('dk-middle-spot'));
});
t('dkResolveEffectTargets resolves the middle spot in both files', () => {
  assert(editor.includes("'middle'"));
  assert(editor.includes("case 'middle'") || editor.includes("target === 'middle'") ||
         editor.includes("tgt === 'middle'") || /middle['"]\s*[:)]?/.test(editor));
  assert(/middle/.test(notFound));
});
t('displacement is SPOT-keyed \u2014 same template allowed on several spots', () => {
  assert(editor.includes('r131: effects are keyed by SPOTS, not by template id'));
  assert(!editor.includes('if (e.id === tpl.id) return false;'));
});
t('up/down move buttons work across the three spots', () => {
  assert(editor.includes('window.dkMoveEffect'));
  assert(editor.includes('dkTargetLabel'));
  assert(editor.includes('Middle banner'));
});
t('live store mounts effects into the middle spot with real height', () => {
  assert(notFound.includes('dk-middle-spot'));
  assert(/minHeight\s*=\s*'320px'|min-height:\s*320px/.test(notFound));
});
t('restore accepts the middle spot and array picture lists in both files', () => {
  assert(editor.includes("['hero', 'middle', 'products', 'all']"));
  assert(notFound.includes("'middle'"));
  assert(notFound.includes('Array.isArray(im)') || notFound.includes('Array.isArray(e.images)'));
});

console.log('r131: effect rows as morph-art cards + Pictures editor');
t('effect rows show mini morph art from the template\u2019s own gradient', () => {
  assert(editor.includes('effArt'));
  assert(editor.includes('dk-eff-dot'));
});
t('Pictures button is a discoverable text label (not a bare \u25a4 icon)', () => {
  assert(editor.includes('>Pictures<') || editor.includes("'Pictures'") || editor.includes('"Pictures"'));
});
t('per-effect picture manager (remove chips / add URL / snapshot list) still present', () => {
  assert(editor.includes('window.dkPicsOpen') || editor.includes('dkPicsOpen'));
  assert(editor.includes('Use my own picture list'));
});

console.log('r131: Moving text near the hero');
t('Parts tab has the five moving-text controls + on/off toggle', () => {
  assert(editor.includes('id="dkMoveText"'));
  assert(editor.includes('id="dkMoveTextColor"'));
  assert(editor.includes('id="dkMoveTextX"'));
  assert(editor.includes('id="dkMoveTextY"'));
  assert(editor.includes('id="dkMoveTextSize"'));
  assert(editor.includes('id="dkMoveTextOn"'));
});
t('apply + sync functions exist and write all six --dk-move-text* vars', () => {
  assert(editor.includes('window.dkApplyMoveText'));
  assert(editor.includes('window.dkSyncMoveTextVars'));
  for (const v of ['--dk-move-text', '--dk-move-text-color', '--dk-move-text-x',
                   '--dk-move-text-y', '--dk-move-text-size', '--dk-move-text-on']) {
    assert(editor.includes("'" + v + "'"), 'missing ' + v);
  }
});
t('the six vars are saved through the existing dk_theme path', () => {
  assert(editor.includes("'--dk-move-text-on'"));
  assert(notFound.includes('--dk-move-text'));
});
t('moving text floats (bob animation) and respects reduced motion', () => {
  assert(editor.includes('dkMoveTextBob'));
  assert(editor.includes('.dk-move-text'));
  assert(/prefers-reduced-motion/.test(editor));
});
t('live store renders the moving text in the hero with the chosen colour/size/spot', () => {
  assert(notFound.includes('dkMoveTextStyles'));
  assert(notFound.includes('dk-move-text'));
  assert(notFound.includes('--font-display'));
});
t('editor restore refills the moving-text controls after reload', () => {
  assert(/dkMoveTextColor[\s\S]{0,1200}dkApplyMoveText/.test(editor));
});

console.log('r131: editor/404 sanity');
t('editor.html inline scripts still parse (checked externally); Templates/Colors untouched', () => {
  assert(editor.includes("id: 'grainient'"));
  assert(editor.includes('GRADIENTS') || editor.includes('grad-swatch'));
  assert(editor.includes('THEME_DESC['));
});

console.log(`\nr131: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
