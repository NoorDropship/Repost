/* r137: the dashboard Overview fits a laptop screen without scrolling —
   chart and orders side by side on wide screens, trims on short screens */
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const styles = fs.readFileSync('styles.css', 'utf8');

console.log('r137: overview fits a laptop');
t('wide screens: chart and orders side by side in the overview panel', () => {
  assert(styles.includes('section[data-panel-page="overview"] { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 24px; align-items: start; }'));
  assert(styles.includes('section[data-panel-page="overview"] .kpi-grid { grid-column: 1 / -1; }'));
  assert(styles.includes('section[data-panel-page="overview"] .chart-card { grid-column: 1; }'));
  assert(styles.includes('section[data-panel-page="overview"] .orders-card { grid-column: 2; }'));
  assert(styles.includes('section[data-panel-page="overview"] .orders-card .table-wrap { overflow: auto; max-height: 300px; }'));
});
t('short laptop screens: trims applied but spacing stays airy', () => {
  assert(styles.includes('@media (min-width: 1180px) and (max-height: 780px)'));
  assert(styles.includes('.shell-content { padding: 22px 42px 26px; gap: 20px; }'));
  assert(styles.includes('section[data-panel-page="overview"] .revenue-chart svg { max-height: 190px; }'));
  assert(styles.includes('section[data-panel-page="overview"] .orders-card .table-wrap { max-height: 190px; }'));
});
t('r133 generous spacing defaults untouched', () => {
  assert(styles.includes('.shell-content { padding: 34px 42px; display: flex; flex-direction: column; gap: 28px; max-width: 1360px; width: 100%; margin: 0 auto; }'));
  assert(styles.includes('.card { background: var(--card); border: 1px solid var(--line-strong); border-radius: var(--radius); padding: 24px; box-shadow: var(--shadow); }'));
  assert(styles.includes('.shell-sidebar { width: 250px;'));
});

console.log('r137: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
