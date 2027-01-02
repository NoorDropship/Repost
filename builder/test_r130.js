/* r130 regression: dashboard menu fit + connected top bar, orders merged into Overview,
   editable My products (name/price/category/profit%), homepage at dokkanio.com root,
   bKash required at sign-in, payment-method removed (COD regardless), editor chrome
   synced with the dashboard theme, 20-per-page catalog, 3 official Grainient backdrops
   in Colors, effect picture manager + up/down placement buttons. */
const fs = require('fs');
const assert = require('assert');
let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok - ' + name); }
  catch (e) { fail++; console.log('  FAIL - ' + name + ': ' + e.message); }
}
const repo = __dirname + '/..';
const app = fs.readFileSync(repo + '/builder/app.js', 'utf8');
const index = fs.readFileSync(repo + '/builder/index.html', 'utf8');
const editor = fs.readFileSync(repo + '/builder/editor.html', 'utf8');
const notFound = fs.readFileSync(repo + '/404.html', 'utf8');
const styles = fs.readFileSync(repo + '/builder/styles.css', 'utf8');
const live = fs.readFileSync(repo + '/builder/live.js', 'utf8');
const rootIndex = fs.readFileSync(repo + '/index.html', 'utf8');
const home = fs.readFileSync(repo + '/home.html', 'utf8');

console.log('r130: menu fit + connected top bar');
t('sidebar fits a laptop (no scroll) — r133 reopened the spacing the owner asked for', () => {
  assert(styles.includes('.shell-nav { display: flex; flex-direction: column; gap: 16px'));
  assert(styles.includes('.nav-group { display: flex; flex-direction: column; gap: 8px; }'));
  assert(styles.includes('.nav-item { display: flex; align-items: center; gap: 12px; padding: 11px 12px;'));
});
t('topbar is exactly 64px so sticky offsets line up (no more "flying" nav)', () => {
  assert(styles.includes('height: 64px; padding: 0 24px; background: var(--topbar-bg); border-bottom: 1px solid var(--line); backdrop-filter: blur(12px); }'));
});
t('shell-header shares the topbar glass background (reads as one connected bar)', () => {
  const header = styles.split('\n').find((l) => l.startsWith('.shell-header {'));
  assert(header.includes('background: var(--topbar-bg); backdrop-filter: blur(12px);'));
});

console.log('r130: orders live on the Overview panel');
t('no separate Orders nav item', () => {
  assert(!index.includes('data-panel="orders"'));
});
t('no separate Orders panel page', () => {
  assert(!index.includes('data-panel-page="orders"'));
});
t('Orders card (with status filter buttons on top) sits in the Overview panel', () => {
  const overview = index.split('<section data-panel-page="overview">')[1].split('</section>\n            <section')[0];
  assert(overview.includes('class="card orders-card"'));
  assert(overview.indexOf('status-filters') < overview.indexOf('ordersBody'));
  assert(overview.includes('data-status="processing"'));
  assert(overview.includes('data-status="delivered"'));
  assert(overview.includes('data-status="returned"'));
});
t('app.js renders orders on overview; recent-orders helper is gone', () => {
  assert(!app.includes('renderRecentOrders'));
  assert(!app.includes('recentOrdersBody'));
  assert(!app.includes('#recentCount'));
  assert(app.includes('/* r130: Orders lives directly on the Overview panel now (no separate tab) */\n  renderOrders();'));
  assert(!app.includes('if (name === "orders") renderOrders();'));
});
t('status filter buttons still work', () => {
  assert(app.includes('$$(".status-filters button")'));
  assert(app.includes('orderState.status = btn.dataset.status;'));
});

console.log('r130: editable My products + profit');
t('default profit % control at the top of My products', () => {
  assert(index.includes('id="defaultProfit"'));
  assert(app.includes('function defaultProfitPercent()'));
  assert(app.includes('message.markup == null ? defaultProfitPercent() : message.markup'));
});
t('imported products keep their supplier price (profit % can be computed)', () => {
  assert(app.includes('supplier_price: supplierPrice,'));
  assert(app.includes('function profitPercentOf(product)'));
  assert(app.includes('function priceFromProfit(supplierPrice, profitPct)'));
});
t('product rows have an Edit button and an inline edit form (name / price / profit / category)', () => {
  assert(app.includes('data-product-edit-btn='));
  assert(app.includes('product-edit-form'));
  assert(app.includes('name="title"'));
  assert(app.includes('name="price"'));
  assert(app.includes('name="profit"'));
  assert(app.includes('name="category"'));
});
t('saving an edit persists and updates the live store + editor catalog', () => {
  assert(app.includes('async function saveProductEdit(form)'));
  assert(app.includes('api.updateProduct(state.user, state.store, product)'));
  assert(app.includes('sendCatalog();'));
  assert(app.includes('persistStore();'));
});
t('live.js has updateProduct (UPDATE by id, scoped to the store) and exports it', () => {
  assert(live.includes('async function updateProduct(user, store, product)'));
  assert(live.includes('.update(payload).eq("id", product.id).eq("store_id", store.id)'));
  assert(live.includes('    saveProduct,\n    updateProduct,'));
});
t('delegated edit/cancel/save handlers exist', () => {
  assert(app.includes('$("#productList").addEventListener("click"'));
  assert(app.includes('$("#productList").addEventListener("submit"'));
});

console.log('r130: homepage first at dokkanio.com');
t('root index.html is the marketing homepage (copy of home.html), dashboard stays at /builder/', () => {
  assert(rootIndex === home);
  assert(index.includes('id="shell"'));
});

console.log('r130: bKash at sign-in (r143: SIGN-UP only - login needs neither store name nor bKash)');
t('auth form has a bKash field that starts hidden and carries no hard required attr', () => {
  assert(index.includes('<label id="bkashField" class="hidden">bKash number <input id="authBkash"'));
  assert(!/id="authBkash"[^>]*required/.test(index));
});
t('app.js validates the bKash number (and store name) on signup', () => {
  assert(app.includes('/^01\\d{9}$/.test(bkash)'));
  assert(app.includes('Please enter a valid bKash number'));
  assert(app.includes('if (mode === "signup") {'));
});
t('signup stores the bKash number with the account; demo mode keeps it too', () => {
  assert(app.includes('options: { data: { name: storeName, full_name: storeName, bkash } }'));
  assert(app.includes('user_metadata: { name: storeName || "My Store", bkash }'));
});

console.log('r130: payments section is COD regardless');
t('payment-method select removed from settings', () => {
  assert(!index.includes('setPaymentMethod'));
  assert(!app.includes('setPaymentMethod'));
});

console.log('r130: editor chrome follows the dashboard theme');
t('dashboard pushes its theme into the editor iframe', () => {
  assert(app.includes("postToStudio({ type: \"dokkanio-theme\", theme })"));
  assert(app.includes("postToStudio({ type: \"dokkanio-theme\", theme: currentTheme() })"));
});
t('editor listens for dokkanio-theme and falls back to the shared localStorage', () => {
  assert(editor.includes("d.type === 'dokkanio-theme'"));
  assert(editor.includes("localStorage.getItem('dk-builder-theme')"));
});
t('light chrome override block exists and comes after the dark chrome', () => {
  assert(editor.includes('html[data-dk-chrome="light"] body'));
  assert(editor.includes('html[data-dk-chrome="light"] .studio-sidebar'));
  assert(editor.includes('html[data-dk-chrome="light"] .etab.active'));
  assert(editor.indexOf('html[data-dk-chrome="light"] body') > editor.indexOf('.studio-sidebar'));
});

console.log('r130: faster catalog, 20 per page');
t('catalog loads 20 products per page with async image decoding', () => {
  assert(app.includes('limit: 20'));
  assert(!app.includes('limit: 60'));
  assert(app.includes('decoding="async" width="200" height="200"'));
});

console.log('r130: Colors tab — original themes/gradients kept + 3 official Grainient backdrops');
t('r139: the 8 generic gradient backdrops were removed at the owner\u2019s request', () => {
  for (const name of ['Grainient Dusk', 'Aurora Mint', 'Ember Glow', 'Ocean Deep', 'Blush Studio', 'Forest Calm', 'Carbon', 'Sandstone']) {
    assert(!editor.includes("'" + name + "'"), 'generic gradient still present: ' + name);
  }
});
t('the 3 official Grainient palettes joined the Colors section', () => {
  assert(editor.includes("'Grainient \\u2014 Ember'"));
  assert(editor.includes("'Grainient \\u2014 Violet'"));
  assert(editor.includes("'Grainient \\u2014 Lagoon'"));
  assert(editor.includes("linear-gradient(55deg, #120f17 0%, #2a0f0a 25%, #9a3412 50%, #f97316 75%, #fed7aa 100%)"));
  assert(editor.includes("linear-gradient(20deg, #071318 0%, #0e7490 35%, #2dd4bf 70%, #ccfbf1 100%)"));
});

console.log('r130: templates — picture manager + up/down placement');
t('each effect row has up/down spot buttons and a pictures button', () => {
  assert(editor.includes("class=\"dk-eff-up\""));
  assert(editor.includes("class=\"dk-eff-down\""));
  assert(editor.includes("class=\"dk-eff-pic"));
});
t('up/down moves the effect between hero and product section (one effect per spot)', () => {
  assert(editor.includes('window.dkMoveEffect = function (i, spot)'));
  assert(editor.includes("window.dkMoveEffect(i, 'hero')"));
  assert(editor.includes("window.dkMoveEffect(i, 'products')"));
});
t('picture manager: chips with remove, add-URL input, take-own-list', () => {
  assert(editor.includes('data-dk-eff-del='));
  assert(editor.includes('data-dk-eff-add='));
  assert(editor.includes('data-dk-eff-own='));
  assert(editor.includes('dk-eff-chip'));
  assert(editor.includes('Paste a picture URL'));
});
t('effect picture LISTS render in the editor and the live store', () => {
  assert(editor.includes('if (Array.isArray(im)) return im.filter'));
  assert(notFound.includes('if (Array.isArray(im)) return im.filter'));
});
t('picture lists survive save + restore through --dk-effects', () => {
  assert(editor.includes("images: Array.isArray(e.images) ? e.images.filter"));
  assert(editor.includes('window.dkSaveEffects'));
});
t('Templates tab still has its morph cards and full-stack save (untouched behaviour)', () => {
  assert(editor.includes("rootStyle.setProperty('--dk-effects', JSON.stringify(window.dkEffects))"));
  assert(editor.includes("const effSpots = [target]; /* r140: 'all' is its own spot (the locked background) */"));
});

console.log(`\nr130: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
