/* r132 regression: Store Products gets its own top tab next to Store Editor
   (My products moved OUT of the catalog panel), the supplier catalog group left
   the store editor (imports happen from the dashboard), the editor tabs became
   dashboard-style HORIZONTAL top buttons (Editor / Colors / Templates), and the
   editor panel has a smaller/bigger collapse toggle like the dashboard sidebar. */
const fs = require('fs');
const assert = require('assert');
let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok - ' + name); }
  catch (e) { fail++; console.log('  FAIL - ' + name + ': ' + e.message); }
}
const repo = __dirname + '/..';
const index = fs.readFileSync(repo + '/builder/index.html', 'utf8');
const app = fs.readFileSync(repo + '/builder/app.js', 'utf8');
const editor = fs.readFileSync(repo + '/builder/editor.html', 'utf8');
const styles = fs.readFileSync(repo + '/builder/styles.css', 'utf8');

console.log('r132: Store Products top tab');
t('topbar has a Store Products tab between Dashboard and Store Editor', () => {
  const bar = index.slice(index.indexOf('<nav class="topnav">'), index.indexOf('</nav>'));
  assert(bar.includes('data-view="storeProducts"'));
  assert(bar.indexOf('data-view="dashboard"') < bar.indexOf('data-view="storeProducts"') &&
         bar.indexOf('data-view="storeProducts"') < bar.indexOf('data-view="editor"'));
});
t('My products (editable list + profit %) lives on the Store Products view', () => {
  const view = index.slice(index.indexOf('<section id="storeProducts"'), index.indexOf('<section id="editor"'));
  assert(view.includes('id="productList"'));
  assert(view.includes('id="defaultProfit"'));
  assert(view.includes('id="productCount"'));
  assert(view.includes('My products'));
});
t('the catalog panel no longer holds My products \u2014 supplier catalog only', () => {
  const panel = index.slice(index.indexOf('data-panel-page="products"'), index.indexOf('data-panel-page="tickets"'));
  assert(panel.includes('Mohasagor catalog'));
  assert(!panel.includes('id="productList"'));
  assert(!panel.includes('id="defaultProfit"'));
});
t('opening the Store Products tab renders the product list and page title', () => {
  assert(app.includes('if (name === "storeProducts")'));
  assert(app.includes('renderProducts();'));
  assert(app.includes('storeProducts: { title: "Store Products"'));
});
t('catalog panel retitled to Catalog (import from Mohasagor)', () => {
  assert(app.includes('products: { title: "Catalog", subtitle: "Import from the Mohasagor supplier catalog" }'));
});
t('"Import from catalog" button still opens the editor supplier catalog', () => {
  assert(index.includes('id="openSupplierCatalog"'));
  assert(app.includes('$("#openSupplierCatalog").addEventListener("click"'));
  assert(app.includes('dkOpenSupplierCatalog'));
});
t('Store Products view styles exist', () => {
  assert(styles.includes('.store-products-stage'));
});

console.log('r132: store editor cleanup');
t('the supplier Mohasagor catalog group is REMOVED from the editor sidebar', () => {
  assert(!editor.includes('<div class="control-title">Mohasagor Catalog</div>'));
  assert(!editor.includes('Browse Mohasagor Catalog</button>'));
});
t('the editor still HAS the supplier catalog machinery (dashboard button opens it)', () => {
  assert(editor.includes('window.dkOpenSupplierCatalog'));
});
t('your store products still show in the editor preview (buildRealCards untouched)', () => {
  assert(editor.includes('function buildRealCards(products)'));
  assert(editor.includes("document.querySelector('#storeCanvas .dk-catalog-grid')"));
});

console.log('r132: editor tabs like the dashboard');
t('three HORIZONTAL top tab buttons: Editor / Colors / Templates', () => {
  assert(/\.etab-bar\s*\{[^}]*flex-direction\s*:\s*row/.test(editor));
  assert(editor.includes('>Editor<') && editor.includes('>Colors<') && editor.includes('>Templates<'));
  assert(!editor.includes('>Parts<'));
  assert(/\.etab\s*\{[^}]*justify-content\s*:\s*center/.test(editor));
});
t('smaller/bigger toggle button exists (like the dashboard collapse button)', () => {
  assert(editor.includes('id="dkCollapseBtn"'));
  assert(editor.includes('.studio-sidebar.dk-collapsed { width: 62px; min-width: 62px; }'));
  assert(editor.includes('.studio-sidebar.dk-collapsed .studio-scroll > *:not(.etab-bar)'));
  assert(editor.includes('dkEditorSidebarCollapsed'));
});
t('collapse state persists and tab click expands the panel again', () => {
  assert(editor.includes("localStorage.setItem('dkEditorSidebarCollapsed'"));
  assert(/dkBindCollapse[\s\S]{0,2000}querySelectorAll\('\.etab'\)/.test(editor));
});

console.log('r132: nothing old broke');
t('editor tab switching CSS still hides non-active groups', () => {
  assert(editor.includes('.studio-scroll[data-etab="parts"] > .control-group:not([data-etab="parts"])'));
});
t('editing tools, moving text, colors, templates groups all still tagged', () => {
  for (const g of ['Editing Tools', 'Moving text (near hero)', 'Full-System Themes (10)', 'Fonts']) {
    const re = new RegExp('<div class="control-group" data-etab="[^"]*"[^>]*>\\s*<div class="control-title">' + g.replace(/[()]/g, m => '\\' + m));
    assert(re.test(editor), 'untagged group: ' + g);
  }
});

console.log(`\nr132: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
