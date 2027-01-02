/* r136: the builder app is served at dokkanio.com/storefront/ (no code duplication —
   ../storefront/index.html is the builder page with absolute /builder/ asset paths),
   and the homepage links point there instead of /builder/index.html */
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const storefront = fs.readFileSync('../storefront/index.html', 'utf8');
const home = fs.readFileSync('../index.html', 'utf8');
const builder = fs.readFileSync('index.html', 'utf8');

console.log('r136: dokkanio.com/storefront serves the builder app');
t('../storefront/index.html exists with absolute /builder/ asset paths', () => {
  assert(storefront.includes('href="/builder/styles.css"'));
  assert(storefront.includes('src="/builder/app.js"'));
  assert(storefront.includes('src="/builder/live.js"'));
  assert(storefront.includes('src="/builder/runtime-config.js"'));
  assert(storefront.includes('src="/builder/editor.html"'));
  assert(!storefront.includes('href="styles.css"'), 'no relative css ref');
  assert(!storefront.includes('src="app.js"'), 'no relative js ref');
  assert(storefront.includes('id="dashboard"'), 'same dashboard app markup');
});
t('homepage login/admin/CTA links point to /storefront/', () => {
  assert(!home.includes('/builder/index.html'), 'no old builder links on homepage');
  assert((home.match(/href="\/storefront\/"/g) || []).length >= 5, 'expected 5 storefront links');
});
t('builder/index.html keeps working unchanged for old links', () => {
  assert(builder.includes('href="styles.css"'));
  assert(builder.includes('src="app.js"'));
});

console.log('r136: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
