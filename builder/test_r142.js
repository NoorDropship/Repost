/* r142: product section sits DIRECTLY below the hero (proof features moved after the
   products, in both the editor canvas and the live store); the middle text banner
   control moved to the PAGE PARTS tab; Store Products rows show a picture thumbnail
   and the edit form gets an image-URL field saved through updateProduct. */
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const editor = fs.readFileSync('editor.html', 'utf8');
const live = fs.readFileSync('../404.html', 'utf8');
const app = fs.readFileSync('app.js', 'utf8');
const styles = fs.readFileSync('styles.css', 'utf8');

console.log('r142: product section directly below the hero');
t('editor: hero -> proof -> products (all inside #view-home; r146 trust boxes back on top)', () => {
  const vh = editor.slice(editor.indexOf('<div class="view-panel active" id="view-home">'), editor.indexOf('<!-- VIEW 2'));
  assert(vh.includes('class="hero"'), 'view-home must keep the hero');
  const iHero = vh.indexOf('class="hero"');
  const iCat = vh.indexOf('<section class="section-container">');
  const iProof = vh.indexOf('<section class="proof-section">');
  /* r146: the trust boxes went back to their ORIGINAL spot - directly under the hero,
     ABOVE the products (the r142 reorder was the wrong interpretation) */
  assert(iProof > iHero && iCat > iProof, 'order must be hero -> proof -> products');
  assert(vh.slice(0, iProof).indexOf('section-container') === -1, 'products must NOT sit between hero and proof any more');
  /* r144: the catalog + proof sections live INSIDE #view-home - at canvas level
     they stayed visible on the Product and Checkout views (view-leak bug) */
  assert(vh.includes('<section class="section-container">') && vh.includes('<section class="proof-section">'),
    'catalog and proof must be inside #view-home so other views hide them');
  assert(editor.includes('r146: the trust boxes are back in their ORIGINAL spot'));
});
t('live store mirrors the same order (hero -> proof -> catalog)', () => {
  const iHero = live.indexOf("'<section class=\"hero'");
  const iCat = live.indexOf("(secOff.catalog ? '' :", iHero);
  const iProof = live.indexOf("(secOff.proof ? '' :", iHero);
  assert(iHero > -1 && iProof > iHero && iCat > iProof, 'live order must be hero -> proof -> catalog');
  assert(live.includes('r146: the trust boxes are back in their ORIGINAL spot'));
});
t('effect targets still resolve (products spot + whole-store background untouched)', () => {
  assert(editor.includes("if (target === 'products' && products) out.push(products);"));
  assert(editor.includes('window.dkEnsureStoreBg = function (canvas) {'));
  assert(live.includes("if (eff.target === 'all') { const bgEl = dkEnsureStoreBg(); if (bgEl) targets.push(bgEl); }"));
});

console.log('r142: middle text banner moved to the Page Parts tab');
t('banner control is a parts-tab group next to Moving text', () => {
  const seg = editor.slice(editor.indexOf('r142: the middle text banner lives in the PAGE PARTS tab'), editor.indexOf('r142: the middle text banner lives in the PAGE PARTS tab') + 900);
  assert(seg.includes('<div class="control-group" data-etab="parts">'), 'banner group must be data-etab="parts"');
  assert(seg.includes('id="dkBannerText"'), 'banner input still present');
  assert(seg.includes('id="dkBannerOn"'), 'banner toggle still present');
  /* the old templates-tab copy is gone (only ONE banner group remains) */
  assert((editor.match(/id="dkBannerText"/g) || []).length === 1, 'banner group duplicated');
  /* it sits right after the Moving text group */
  const mvEnd = editor.indexOf('shown on your live storefront.</div>');
  assert(editor.indexOf('r142: the middle text banner') > mvEnd && editor.indexOf('r142: the middle text banner') - mvEnd < 100, 'banner must follow Moving text');
});
t('banner behaviour unchanged (marquee + save + live render)', () => {
  assert(editor.includes('window.dkApplyBanner = function () {'));
  assert(editor.includes("rs.setProperty('--dk-banner-text', on && text ? text : '');"));
  assert(live.includes("const bnText = String(dk['--dk-banner-text'] || '').trim();"));
});

console.log('r142: Store Products image editing');
t('product rows show a picture thumbnail', () => {
  assert(app.includes('const thumb = product.image_url ? `<img class="prod-thumb"'));
  assert(app.includes('<div class="prod-row-main">'));
  assert(styles.includes('.prod-thumb { width: 40px; height: 40px;'));
  assert(styles.includes('.prod-row-main { display: flex; align-items: center; gap: 10px;'));
});
t('edit form has a Picture (image URL) field', () => {
  assert(app.includes('<label>Picture (image URL) <input name="image"'));
  assert(app.includes('placeholder="https://\u2026/picture.jpg"'));
});
t('saving the picture goes through the existing product pipeline', () => {
  assert(app.includes('const imgRaw = String(form.elements.image.value || "").trim();'));
  assert(app.includes('if (/^https?:\\/\\//.test(imgRaw)) product.image_url = imgRaw;'));
  /* updateProduct already persists image_url */
  const livejs = fs.readFileSync('live.js', 'utf8');
  assert(livejs.includes('if (product.image_url) payload.image_url = String(product.image_url);'));
});
t('name/price/profit/category editing untouched', () => {
  assert(app.includes('<label>Name <input name="title"'));
  assert(app.includes('<label>Price (Tk) <input name="price"'));
  assert(app.includes('<label>Profit % <input name="profit"'));
  assert(app.includes('<label>Category <select name="category">'));
});

console.log('');
console.log('r142: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
