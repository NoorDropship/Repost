/**
 * check-db.js — SAFE read-only check that the bot can reach your Dokkanio database.
 * Prints your real orders/products column names so you can confirm the mapping
 * in lib/map-order.js. Never writes anything.
 */
require('dotenv').config();
const { makeClient } = require('./lib/supabase');

(async () => {
  const sb = makeClient();
  let ok = true;

  const { data: orders, error: e1 } = await sb.from('orders').select('*').limit(1);
  if (e1) { ok = false; console.error('\n[orders] ERROR:', e1.message); }
  else {
    console.log('\n=== ORDERS table ===');
    console.log('columns:', orders.length ? Object.keys(orders[0]).join(', ') : '(table reachable, no rows yet — columns will print after the first order)');
    if (orders.length) console.log('sample:', JSON.stringify(orders[0], null, 2).slice(0, 1200));
    const { count } = await sb.from('orders').select('*', { count: 'exact', head: true });
    console.log('total orders:', count);
  }

  const { data: prods, error: e2 } = await sb.from('products').select('*').limit(1);
  if (e2) { ok = false; console.error('\n[products] ERROR:', e2.message); }
  else {
    console.log('\n=== PRODUCTS table ===');
    console.log('columns:', prods.length ? Object.keys(prods[0]).join(', ') : '(reachable, no rows)');
    const { count } = await sb.from('products').select('*', { count: 'exact', head: true });
    console.log('total products:', count);
  }

  const { data: stores, error: e3 } = await sb.from('stores').select('id, slug, store_name');
  if (e3) { ok = false; console.error('\n[stores] ERROR:', e3.message); }
  else {
    console.log('\n=== STORES ===');
    (stores || []).forEach((s) => console.log(`- ${s.slug}  (${s.store_name})  id=${s.id}`));
  }

  console.log(ok ? '\nDatabase connection OK. If any orders column above is not in lib/map-order.js fallback lists, add it there.'
    : '\nConnection problems found — fix the messages above before starting the bot.');
  process.exit(ok ? 0 : 1);
})();
