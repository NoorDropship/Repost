/**
 * bot.js — Dokkanio supplier automation bot (main loop).
 *
 * Every INTERVAL_MINUTES minutes:
 *   1. Reads orders from your Dokkanio database that are at TRIGGER_STAGE and
 *      not yet sent to a supplier (supplier_status = 'pending').
 *   2. For each order: opens the supplier portal with your saved login,
 *      searches the product, fills the customer info, and (when DRY_RUN=false)
 *      submits the order.
 *   3. Writes supplier_status / supplier_order_id back to the order.
 *   4. Optionally re-checks previously sent orders for Delivered/Cancelled.
 *
 * Run with `node bot.js --once` for a single pass (great for testing).
 */
require('dotenv').config();
const { makeClient } = require('./lib/supabase');
const log = require('./lib/log');
const { mapOrder, missingFields } = require('./lib/map-order');
const { launch, shot } = require('./lib/browser');
const suppliers = require('./suppliers/index');
const fs = require('fs');
const path = require('path');

const DRY_RUN = String(process.env.DRY_RUN || 'true').toLowerCase() !== 'false';
const INTERVAL_MIN = Math.max(1, Number(process.env.INTERVAL_MINUTES || 2));
const TRIGGER_STAGE_ENV = process.env.TRIGGER_STAGES || process.env.TRIGGER_STAGE || 'Hub Processing (Dokkanio),New Order';
const TRIGGER_STAGES = TRIGGER_STAGE_ENV.split(',').map((s) => s.trim()).filter(Boolean);
const DEFAULT_SUPPLIER = process.env.DEFAULT_SUPPLIER || 'mohasagor';
const CHECK_STATUS = String(process.env.CHECK_STATUS || 'true').toLowerCase() !== 'false';
const ALLOW_STAGE_UPDATE = String(process.env.ALLOW_STAGE_UPDATE || 'false').toLowerCase() === 'false' ? false : true;
const ONCE = process.argv.includes('--once');

const selCache = {};
function selectors(supplierId) {
  if (!selCache[supplierId]) {
    const file = path.join(__dirname, 'selectors', `${supplierId}.json`);
    selCache[supplierId] = JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  return selCache[supplierId];
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function fetchPendingOrders(sb) {
  // Only orders at the trigger stages that were never attempted.
  const { data, error } = await sb.from('orders')
    .select('*')
    .in('fulfillment_status', TRIGGER_STAGES)
    .in('supplier_status', ['pending']);
  if (error) {
    log.err('Could not read orders:', error.message);
    if (/supplier_status/.test(error.message)) {
      log.err('The supplier_status column is missing. Open Supabase -> SQL Editor and run the SQL from bot/README.md step 3, then restart the bot.');
    }
    return [];
  }
  return data || [];
}

async function fetchSentOrders(sb) {
  const { data, error } = await sb.from('orders')
    .select('*')
    .eq('supplier_status', 'sent_to_supplier');
  if (error) { log.err('Could not read sent orders:', error.message); return []; }
  return data || [];
}

async function markOrder(sb, orderId, patch) {
  if (DRY_RUN) { log.info(`[db] DRY RUN — would update order ${orderId}:`, patch); return; }
  const { error } = await sb.from('orders').update(patch).eq('id', orderId);
  if (error) log.err(`[db] failed to update order ${orderId}:`, error.message);
}

/* Route the order: an explicit supplier_name wins; otherwise use the official
   dropshipping.com.bd API when configured (no browser needed); otherwise the
   default portal supplier. */
async function resolveSupplierId(sb, raw) {
  const explicit = String(raw.supplier_name || '').trim();
  if (explicit && suppliers[explicit]) return explicit;
  const ds = suppliers['dropshipping-combd'];
  if (ds && typeof ds.apiReady === 'function' && ds.apiReady()) return 'dropshipping-combd';
  return DEFAULT_SUPPLIER;
}

function paymentReadyForSupplier(raw) {
  const method = String(raw?.payment_method || '').trim();
  if (/^cod$/i.test(method)) return true;
  if (/^card$/i.test(method)) return false;
  const payout = String(raw?.seller_payout_status || '').toLowerCase();
  const status = String(raw?.status || '').toLowerCase();
  return payout.startsWith('credited') || status === 'paid' || status === 'verified';
}

async function processOrder(sb, raw) {
  const order = mapOrder(raw);

  if (!(order.amount > 0)) {
    log.warn(`--- order ${order.id}: amount is ৳0 — NOT auto-ordered.`);
    await markOrder(sb, order.id, { supplier_status: 'error', supplier_note: 'order amount is 0 — not auto-ordered' });
    return;
  }
  const payMethod = String(raw.payment_method || '').trim();
  if (!paymentReadyForSupplier(raw)) {
    const isCard = /^card$/i.test(payMethod);
    log.info(`--- order ${order.id}: ${isCard ? 'Card' : 'Payment'} not verified — NOT auto-ordered.`);
    await markOrder(sb, order.id, { supplier_note: isCard ? 'held: card payment not confirmed — place manually once the customer pays' : 'held: payment not verified — waiting for seller confirmation' });
    return;
  }

  const supplierId = await resolveSupplierId(sb, raw);
  const supplier = suppliers[supplierId];
  log.info(`--- order ${order.id} -> supplier "${supplierId}" [${payMethod || 'unknown payment'}] (${order.items.length} line/s, ৳${order.amount})`);

  if (!supplier) {
    await markOrder(sb, order.id, { supplier_status: 'error', supplier_note: `unknown supplier "${supplierId}"` });
    return;
  }

  const miss = missingFields(order);
  if (miss.length) {
    log.warn(`order ${order.id} is incomplete (${miss.join(', ')}) — NOT sending. Fix the order or extend lib/map-order.js.`);
    await markOrder(sb, order.id, { supplier_status: 'error', supplier_note: 'incomplete order: ' + miss.join(', ') });
    return;
  }

  const sel = selectors(supplierId);
  let context;
  try {
    // API-first suppliers (e.g. Azan with API keys) need no browser at all.
    const useApi = typeof supplier.apiReady === 'function' && supplier.apiReady();
    if (useApi) {
      log.info(`[${supplierId}] API mode — no browser needed for this supplier.`);
    } else {
      context = await launch(supplierId, { headless: true });

      if (await supplier.needsLogin({ context }, sel)) {
        log.warn(`[${supplierId}] login expired or never done — run \`npm run login:${supplierId === 'dropshipping-combd' ? 'dropshipping' : 'azan'}\`, log in once, then restart the bot. Order ${order.id} left pending.`);
        await shot((await context.newPage()), `${supplierId}-login-needed`);
        return; // leave supplier_status as pending so it is retried next pass
      }
    }

    const result = await supplier.placeOrder({ context, sel, order, dryRun: DRY_RUN, log });
    if (result && result.dryRun) {
      log.info(`order ${order.id}: dry run OK (nothing submitted, nothing written).`);
    } else {
      await markOrder(sb, order.id, {
        supplier_status: 'sent_to_supplier',
        supplier_name: supplierId,
        supplier_order_id: result.supplierOrderId || '',
        supplier_note: ''
      });
      log.info(`order ${order.id}: SENT to ${supplier.name}.`);
    }
  } catch (e) {
    if (e && e.needsRecording) {
      log.warn(e.message);
      log.warn(`order ${order.id} left pending until the selectors are recorded.`);
      return; // pending — retried after recording
    }
    const emsg = String((e && e.message) || e || '');
    const productGone = /product not found|not found on supplier|could not find a product|unavailable|out of stock|sold out/i.test(emsg);
    if (productGone) {
      log.warn(`order ${order.id}: product unavailable at the supplier — order CANCELLED (refund/notify the customer from the dashboard).`);
      await markOrder(sb, order.id, {
        supplier_status: 'error',
        supplier_name: supplierId,
        supplier_note: 'cancelled: ' + emsg.slice(0, 240),
        fulfillment_status: 'Cancelled'
      });
    } else {
      log.err(`order ${order.id} FAILED:`, e && e.message);
      await markOrder(sb, order.id, { supplier_status: 'error', supplier_name: supplierId, supplier_note: emsg.slice(0, 300) });
    }
  } finally {
    if (context) await context.close().catch(() => {});
  }
}

async function syncStatuses(sb) {
  if (!CHECK_STATUS) return;
  const sent = await fetchSentOrders(sb);
  if (!sent.length) return;
  log.info(`--- status sync: checking ${sent.length} sent order(s) on supplier portals`);
  const bySupplier = {};
  for (const o of sent) { const s = o.supplier_name || DEFAULT_SUPPLIER; (bySupplier[s] = bySupplier[s] || []).push(o); }
  for (const [supplierId, orders] of Object.entries(bySupplier)) {
    const supplier = suppliers[supplierId];
    if (!supplier) continue;
    let context;
    try {
      const sel = selectors(supplierId);
      context = await launch(supplierId, { headless: true });
      const statuses = await supplier.readStatuses({ context, sel, log });
      for (const st of statuses) {
        const match = orders.find((o) => String(o.supplier_order_id || '') === st.supplierOrderId || String(o.id) === st.supplierOrderId);
        if (!match) continue;
        const t = (st.statusText || '').toLowerCase();
        let newStatus = null;
        if (/deliver|completed|success/.test(t)) newStatus = 'delivered';
        else if (/cancel|return|refund/.test(t)) newStatus = 'cancelled';
        if (newStatus && newStatus !== match.supplier_status) {
          const patch = { supplier_status: newStatus, supplier_note: 'supplier status: ' + st.statusText };
          if (newStatus === 'delivered' && ALLOW_STAGE_UPDATE) patch.fulfillment_status = 'Delivered';
          await markOrder(sb, match.id, patch);
          log.info(`order ${match.id}: supplier says "${st.statusText}" -> ${newStatus}`);
        }
      }
    } catch (e) {
      log.warn(`[${supplierId}] status sync problem:`, e && e.message);
    } finally {
      if (context) await context.close().catch(() => {});
    }
  }
}

async function pass(sb) {
  const pending = await fetchPendingOrders(sb);
  if (!pending.length) log.info('No new orders to send.');
  for (const raw of pending) {
    await processOrder(sb, raw);
    await sleep(2000);
  }
  await syncStatuses(sb);
}

(async () => {
  log.info(`Dokkanio supplier bot starting — DRY_RUN=${DRY_RUN ? 'YES (forms filled, nothing submitted)' : 'NO (real orders!)'}, stages="${TRIGGER_STAGES.join(' | ')}", default supplier="${DEFAULT_SUPPLIER}"`);
  const sb = makeClient();
  if (ONCE) {
    await pass(sb);
    log.info('Single pass done (--once). Exiting.');
    return;
  }
  for (;;) {
    try { await pass(sb); } catch (e) { log.err('pass crashed (bot keeps running):', e && e.message); }
    await sleep(INTERVAL_MIN * 60 * 1000);
  }
})().catch((e) => { log.err('fatal:', e && e.message); process.exit(1); });
