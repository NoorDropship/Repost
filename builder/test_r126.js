/* r126 regression: catalog categories + editor tabs (Parts/Colors/Templates) + templates persistence */
const fs = require('fs');
const assert = require('assert');
let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok - ' + name); }
  catch (e) { fail++; console.log('  FAIL - ' + name + ': ' + e.message); }
}
const repo = __dirname + '/..';
const live = fs.readFileSync(repo + '/builder/live.js', 'utf8');
const app = fs.readFileSync(repo + '/builder/app.js', 'utf8');
const index = fs.readFileSync(repo + '/builder/index.html', 'utf8');
const editor = fs.readFileSync(repo + '/builder/editor.html', 'utf8');
const notFound = fs.readFileSync(repo + '/404.html', 'utf8');
const styles = fs.readFileSync(repo + '/builder/styles.css', 'utf8');
const rootIndex = fs.readFileSync(repo + '/index.html', 'utf8');

console.log('r126: catalog categories');
t('live.js category prefix filter (ilike % for top-level, exact for subcats)', () => {
  assert(live.includes('options.category).includes("|")'));
  assert(live.includes('.ilike("category"'));
});
t('app.js has category chips list with Mohasagor buckets', () => {
  assert(app.includes('CATALOG_CATEGORIES'));
  for (const c of ['Men', 'Women', 'Electronics', 'Health & Beauty', 'Mom & Baby', 'Jewelry', 'Perfumes', 'Pet Supplies', 'Cat Food']) {
    assert(app.includes('"' + c + '"'), 'missing ' + c);
  }
});
t('categories dropdown renders options + change handler wired (r135)', () => {
  assert(app.includes('renderCatalogCategories'));
  assert(app.includes('<option value="${escapeHtml(cat)}"'));
  assert(app.includes('$("#catalogCats").addEventListener("change"'));
  assert(app.includes('supplierCatalogUi.category = cat === "All" ? "" : cat'));
  assert(!app.includes('data-catalog-cat'), 'chips should be gone');
});
t('catalog fetch passes category through', () => {
  assert(app.includes('category: supplierCatalogUi.category || ""'));
});
t('catalog items show a category label', () => {
  assert(app.includes('catalog-cat-label'));
});
t('index.html has the chips bar', () => {
  assert(index.includes('id="catalogCats"'));
});
t('styles.css has chip styles', () => {
  assert(styles.includes('.catalog-cat {'));
  assert(styles.includes('.catalog-cats {'));
});

console.log('r126: editor tabs');
t('tab bar exists with Parts / Colors / Templates', () => {
  assert(editor.includes('id="etabBar"'));
  for (const tb of ['data-etab="parts"', 'data-etab="colors"', 'data-etab="templates"']) {
    assert(editor.includes(tb), 'missing ' + tb);
  }
});
t('all control groups are tagged to a tab', () => {
  for (const g of ['Editing Tools', 'Preview Page', 'Full-System Themes (10)', 'Fonts', 'Optional Hero Photo', 'Moving text (near hero)']) {
    const re = new RegExp('<div class="control-group" data-etab="[^"]*"[^>]*>\\s*<div class="control-title">' + g.replace(/[()]/g, m => '\\' + m));
    assert(re.test(editor), 'untagged group: ' + g);
  }
});
t('tab CSS hides non-active groups', () => {
  assert(editor.includes('.studio-scroll[data-etab="parts"] > .control-group:not([data-etab="parts"])'));
});

console.log('r126: page parts manager');
t('parts list with edit/remove + reuses dkSectionsOff', () => {
  assert(editor.includes('id="dkPartsList"'));
  assert(editor.includes("['catalog', 'Product collection', '#view-home > .section-container']"));
  assert(editor.includes('window.dkApplySectionsOff'));
});
t('section-delete covers catalog section', () => {
  assert(editor.includes("['catalog', '#view-home > .section-container']"));
});
t('live store honors removed catalog section', () => {
  assert(notFound.includes("(secOff.catalog ? '' :"));
});

console.log('r126: colors tab');
t('gradient backdrops + accent picker present (r139: 3 official only)', () => {
  assert(editor.includes('id="dkGradGrid"'));
  assert(editor.includes('id="dkAccentPicker"'));
  for (const g of ['Grainient \\u2014 Ember', 'Grainient \\u2014 Violet', 'Grainient \\u2014 Lagoon']) {
    assert(editor.includes(g), 'missing official gradient ' + g);
  }
  assert(!editor.includes('Grainient Dusk'), 'generic gradients must be gone');
  assert(!editor.includes('Aurora Mint'), 'generic gradients must be gone');
});
t('accent picker sets --accent and --accent-ink', () => {
  assert(editor.includes("rootStyle.setProperty('--accent', hex)"));
  assert(editor.includes("rootStyle.setProperty('--accent-ink'"));
});

console.log('r126: templates');
t('8 template cards defined (r127: 6 real-source ids + 2 honestly locked)', () => {
  for (const id of ['grainient', 'image-stream', 'beams', 'halftone', 'astro', 'ips', 'shader-hero', 'rail-gallery']) {
    assert(editor.includes("id: '" + id + "'"), 'missing template ' + id);
  }
});
t('template cards render picture+text and morph hover CSS', () => {
  assert(editor.includes('tpl-art'));
  assert(editor.includes('.tpl-card:hover { transform: translateY(-3px) scale(1.015); border-radius: 16px;'));
});
t('applyTemplate sets canvas attr + persists --dk-tpl', () => {
  /* r129: the canvas attr comes from dkApplyAllEffects (first effect wins), --dk-tpl is
     still persisted for pre-r129 compatibility, and --dk-effects carries the full stack */
  assert(editor.includes("canvas.setAttribute('data-dk-tpl', first ? first.id : '')"));
  assert(editor.includes("rootStyle.setProperty('--dk-tpl', window.dkEffects[0].id)"));
  assert(editor.includes("rootStyle.setProperty('--dk-effects', JSON.stringify(window.dkEffects))"));
  assert(editor.includes("'--shadow-elev','--radius','--font-display','--font-body','--dk-tpl','--dk-effects','--dk-below-vars','--dk-move-text','--dk-move-text-color','--dk-move-text-x','--dk-move-text-y','--dk-move-text-size','--dk-move-text-on','--dk-banner-text']"));
});
t('live store applies saved template (404.html)', () => {
  assert(notFound.includes("root.setAttribute('data-dk-tpl', tpl)"));
  assert(notFound.includes('dkEnsureTplStyle'));
  for (const eff of ['dkAurora', 'dkBeams', 'dkPulse', 'dkFloat', 'dkStream', 'dkTilt']) {
    assert(notFound.includes('@keyframes ' + eff), 'missing keyframes ' + eff);
  }
});

console.log('r126: root copy sync');
/* r130: the root index.html is now the real marketing HOMEPAGE (a copy of home.html) so
   dokkanio.com opens the homepage first; the dashboard lives at /builder/index.html */
t('root index.html is the homepage (exact copy of home.html)', () => {
  const home = fs.readFileSync(repo + '/home.html', 'utf8');
  assert(rootIndex === home, 'root index.html out of sync with home.html');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
