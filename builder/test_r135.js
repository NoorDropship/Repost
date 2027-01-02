/* r135: root-cause layout fix + categories dropdown + login -> dashboard */
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const index = fs.readFileSync('index.html', 'utf8');
const app = fs.readFileSync('app.js', 'utf8');
const styles = fs.readFileSync('styles.css', 'utf8');

console.log('r135: stray </section> removed (root cause of misplaced catalog/dashboard)');
t('index.html section tags are balanced 21/21', () => {
  const opens = (index.match(/<section\b/g) || []).length;
  const closes = (index.match(/<\/section>/g) || []).length;
  assert(opens === 21, 'expected 21 section opens, got ' + opens);
  assert(closes === 21, 'expected 21 section closes, got ' + closes);
});
t('no stray close before the products panel — only the overview close remains', () => {
  const re = /<\/section>\s*<\/section>\s*<\/section>\s*<section data-panel-page="products"/;
  assert(!re.test(index), 'triple close before products panel still exists');
});
t('products panel opens inside #dashboard at panel depth', () => {
  const dash = index.indexOf('<section id="dashboard"');
  const products = index.indexOf('<section data-panel-page="products"');
  assert(dash > -1 && products > dash, 'products panel must come after dashboard view opens');
});

console.log('r135: categories are a dropdown');
t('index.html has a categories <select>, not a chip bar', () => {
  assert(index.includes('<select id="catalogCats"'), 'select missing');
  assert(!index.includes('<div id="catalogCats"'), 'old chip bar div still present');
});
t('app.js renders <option>s and listens to change', () => {
  assert(app.includes('<option value="${escapeHtml(cat)}"'));
  assert(app.includes('$("#catalogCats").addEventListener("change"'));
  assert(!app.includes('data-catalog-cat'), 'old chip click handler should be gone');
  assert(app.includes('supplierCatalogUi.category = cat === "All" ? "" : cat'));
  assert(app.includes('const current = supplierCatalogUi.category || "All"'));
});
t('styles.css styles the dropdown select', () => {
  assert(styles.includes('.catalog-cats-select {'));
  assert(styles.includes('.catalog-cats-select:focus {'));
});

console.log('r135: login lands on the dashboard');
t('post-login redirect goes to dashboard, supplier-catalog import flow kept', () => {
  assert(app.includes('if (user) showView("dashboard");'), 'login redirect must be dashboard');
  assert(!app.includes('if (user) showView("editor");'), 'old editor login redirect still present');
  assert(app.includes('showView("editor")'), 'editor navigation must still exist elsewhere (Store Editor tab / Import from catalog)');
});

console.log('r135: nothing else regressed');
t('topnav views still wired', () => {
  assert(index.includes('data-view="dashboard"'));
  assert(index.includes('data-view="storeProducts"'));
  assert(index.includes('data-view="editor"'));
  assert(index.includes('id="storeProducts"'));
});
t('r134 editor cleanup still intact', () => {
  assert(!index.includes('id="editorBackToDashboard"'), 'outer back button must stay removed');
  assert(!app.includes('.dk-dashboard-btn'), 'floating editor dashboard button must stay removed');
  const editor = fs.readFileSync('editor.html', 'utf8');
  assert(editor.includes('id="dkCollapseBtn"'));
  assert(editor.includes('.studio-sidebar.dk-collapsed .studio-footer { display: none; }'));
});
t('r133 dashboard spacing untouched', () => {
  assert(styles.includes('.shell-sidebar { width: 250px;'));
  assert(styles.includes('height: 64px; padding: 0 24px;'));
});

console.log('r135: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
