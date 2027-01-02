/* r150: POLISH ROUND.
   1. The first-store AI popup reads as a clean guided setup: a "Set up your store"
      header, a professional opening line with NO salutation, and quiet, professional
      acknowledgement/summary copy (no emoji clutter).
   2. When the editor sidebar is collapsed to the slim rail, the "Dokkanio" word is
      replaced by a small monogram - the word can no longer render past the rail and
      look glitched.
   3. The mobile "Edit Store" floating button and the "Close Editor" header button are
      GONE - the editor panel stays open on phones and the sidebar's own smaller/bigger
      toggle is the only size control. */
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const editor = fs.readFileSync('editor.html', 'utf8');

console.log('r150: AI setup popup is clean and professional');
t('no salutation anywhere in the builder greeting', () => {
  assert(!editor.includes('Assalamu Alaikum'), 'the greeting no longer opens with a salutation');
  assert(editor.includes('r150: clean, professional opening'));
  assert(editor.includes("Welcome to <b>Dokkanio</b>"), 'simple professional opening');
  assert(editor.includes("just five quick questions"), 'no fluff in the opening');
});
t('popup reads as a guided setup, not a chat', () => {
  assert(editor.includes("head.className = 'dk-ai-head';"), 'header block added');
  assert(editor.includes('Set up your store'), 'clean title');
  assert(editor.includes('Five quick questions'), 'clean subtitle');
  assert(editor.includes('.dk-ai-head { border-bottom'), 'header CSS present');
  assert(editor.includes('.dk-ai-title { font-size: 17px'), 'title CSS present');
  assert(editor.includes('.dk-ai-sub { font-size: 12.5px'), 'subtitle CSS present');
});
t('quiet, professional copy through the whole flow', () => {
  assert(editor.includes('<b>Your website is ready'), 'summary keeps its lead');
  assert(editor.includes("Press <b>Save & Preview Live Store</b>"), 'quiet call to action');
  assert(editor.includes("when you"), 'summary closing present');
  assert(!editor.includes('\uD83C\uDF89'), 'no party emoji');
  assert(!editor.includes('\u2728'), 'no sparkle emoji');
  assert(!editor.includes('\uD83E\uDD16'), 'no robot emoji in the greeting');
  assert(editor.includes("Your address will be <b>"), 'slug ack professional');
  assert(editor.includes("store \\u2014 got it."), 'niche ack professional');
  /* the wizard still asks all five steps and still builds */
  assert(editor.includes("<b>Step 1 of 5:</b> What is your store name?"));
  assert(editor.includes("<b>Step 5 of 5:</b>"));
  assert(editor.includes('function buildWebsite'), 'build path intact');
});

console.log('r150: collapsed sidebar brand fits the rail');
t('the Dokkanio word is replaced by a monogram when collapsed', () => {
  assert(editor.includes('<span class="studio-brand-word">Dokkanio</span>'), 'brand word wrapped');
  assert(editor.includes('.studio-sidebar.dk-collapsed .studio-brand-word { display: none; }'), 'word hidden when collapsed');
  assert(editor.includes('.studio-sidebar.dk-collapsed .dk-brand-mark { display: flex; }'), 'monogram shown when collapsed');
  assert(editor.includes('.dk-brand-mark { display: none;'), 'monogram hidden when expanded');
  assert(editor.includes('r150: when collapsed, the "Dokkanio" word is REPLACED by a small monogram'), 'r150 comment present');
  /* collapse machinery untouched */
  assert(editor.includes('id="dkCollapseBtn"'));
  assert(editor.includes('.studio-sidebar.dk-collapsed { width: 62px; min-width: 62px; }'));
});

console.log('r150: mobile buttons removed');
t('no Edit Store / Close Editor buttons on phones', () => {
  assert(!editor.includes("id=\"dkMobileClose\"") && !editor.includes("id=\"dkMobileEditBtn\""), 'neither button is created any more');
  assert(!editor.includes("closeBtn = document.createElement") && !editor.includes("editBtn = document.createElement"), 'no button-creation lines left');
  assert(!editor.includes('#dkMobileClose {') && !editor.includes('#dkMobileEditBtn {'), 'no button CSS rules left');
  assert(editor.includes('r150: the "Edit Store" floating button and the "Close Editor" header button are'), 'r150 JS comment present');
  /* the panel still auto-opens on phones and the collapse toggle still works */
  assert(editor.includes("if (isMobile()) sidebar.classList.add('dk-mobile-open');"), 'mobile panel still auto-opens');
  assert(editor.includes('id="dkCollapseBtn"'), 'smaller/bigger toggle stays as the only size control');
});

console.log('r149 guarantees intact');
t('hero-only pick + cards-only picker untouched', () => {
  assert(editor.includes('r149: EFFECT ONLY - a template pick does NOT touch the theme any more'));
  assert(!editor.includes('Object.keys(tpl.vars).forEach'));
  assert(!editor.includes('dk-spot-row'));
  assert(editor.includes('window.dkEffects = [eff];'));
});

process.exitCode = failed ? 1 : 0;
console.log(failed ? 'r150 FAILED: ' + failed + ' assertion(s)' : 'r150: all ' + passed + ' assertions passed');
