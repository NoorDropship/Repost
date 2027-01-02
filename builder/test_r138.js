/* r138: mobile spacing — 2x2 stat cards tightened (were overspaced between rows),
   everything else on mobile gets more breathing room */
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const styles = fs.readFileSync('styles.css', 'utf8');

console.log('r138: mobile spacing pass');
t('mobile: the 2x2 stat cards are tighter now', () => {
  assert(styles.includes('@media (max-width: 768px) {\n  .shell-content { padding: 22px 18px 26px; gap: 28px; }\n  .kpi-grid { gap: 12px 14px; }'));
  assert(styles.includes('  .kpi-card { padding: 16px; }'));
  assert(styles.includes('  .kpi-card .kpi-value { font-size: 20px; }'));
  assert(styles.includes('  .kpi-card .spark { height: 26px; margin-top: 8px; }'));
});
t('mobile: more room everywhere else', () => {
  assert(styles.includes('  .shell-grid, .tickets-grid, .products-stack, .panel-grid { gap: 24px; }'));
  assert(styles.includes('  .page-head { gap: 14px; }'));
});
t('desktop r133/r137 spacing untouched', () => {
  assert(styles.includes('.shell-content { padding: 34px 42px; display: flex; flex-direction: column; gap: 28px; max-width: 1360px; width: 100%; margin: 0 auto; }'));
  assert(styles.includes('.kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 18px; }'));
  assert(styles.includes('@media (min-width: 1180px) and (max-height: 780px)'));
});

console.log('r138: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
