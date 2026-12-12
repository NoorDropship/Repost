/**
 * azan-api.js — official Azan Wholesale Reseller API client.
 *
 * azanwholesale.com blocks automated browsers, BUT Azan gives resellers a
 * real REST API (https://github.com/azanwholesale/API_DOC). Put your keys in
 * bot/.env and everything becomes simple and 100% reliable:
 *
 *   AZAN_APP_ID=...        (from the Azan Wholesale reseller admin portal)
 *   AZAN_SECRET_KEY=...
 *
 * With keys set:
 *   - `npm run scrape` imports ALL Azan products (every category) straight
 *     from the API — no browser, no clicking, no selectors.
 *   - Orders for Azan are placed with a single POST (placeOrder) — no browser.
 *
 * Key API facts (from Azan's own documentation):
 *   - Products: GET /api/en/products/by-api?page=N&per_page=500&selected_product=0
 *     (auth headers: App-ID + Secret-Key; pagination via meta.last_page)
 *   - Orders:   POST /api/orders/store
 *     (platform_order_id must match /^(ORD-)?\d+(-\d+)?$/ and be unique per
 *     reseller; 201 = placed, 409 = already placed, 422 = validation/stock)
 */
require('dotenv').config();
const log = require('./lib/log');

const BASE = (process.env.AZAN_API_BASE || 'https://api.azanwholesale.com').replace(/\/+$/, '');
const APP_ID = process.env.AZAN_APP_ID || '';
const SECRET_KEY = process.env.AZAN_SECRET_KEY || '';
const PER_PAGE = 500;
const MAX_LOOKUP_PAGES = 15; // catalog pages searched per order line when matching a title

function configured() {
  return Boolean(APP_ID && SECRET_KEY && !/paste-your/i.test(APP_ID + SECRET_KEY));
}

async function azanFetch(pathname, opts = {}) {
  const res = await fetch(BASE + pathname, {
    method: opts.method || 'GET',
    headers: {
      'App-ID': APP_ID,
      'Secret-Key': SECRET_KEY,
      'Accept': 'application/json',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.headers || {})
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  let body = null;
  try { body = await res.json(); } catch (_) { /* non-JSON error page */ }
  return { status: res.status, ok: res.ok, body };
}

/** Fetch every product the reseller API exposes (all categories, paginated). */
async function fetchProducts({ maxProducts = 5000, log: lg = log } = {}) {
  const out = [];
  let page = 1, lastPage = 1;
  do {
    const r = await azanFetch(`/api/en/products/by-api?page=${page}&per_page=${PER_PAGE}&selected_product=0`);
    if (!r.ok || !r.body) {
      const msg = (r.body && (r.body.message || r.body.error)) || `HTTP ${r.status}`;
      throw new Error(`Azan products API failed on page ${page}: ${msg} — check AZAN_APP_ID / AZAN_SECRET_KEY and that API access is enabled for your Azan account`);
    }
    const data = Array.isArray(r.body.data) ? r.body.data : [];
    for (const p of data) {
      out.push({
        title: String(p.name || '').trim(),
        price: Number(p.wholesale_price) || 0,
        image: Array.isArray(p.pictures) && p.pictures.length ? String(p.pictures[0]) : '',
        sku: String(p.sku || '').trim(),
        stock: Number(p.stock) || 0,
        description: String(p.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600)
      });
    }
    lastPage = Number(r.body.meta && r.body.meta.last_page) || page;
    page += 1;
    if (page % 5 === 0) lg.info(`  [azan-api] page ${page - 1}/${lastPage} — ${out.length} products so far`);
  } while (page <= lastPage && out.length < maxProducts);
  return out;
}

const normTitle = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Find one Azan product by exact (normalized) title — used at order time. */
async function findByTitle(title, { log: lg = log } = {}) {
  const want = normTitle(title);
  for (let page = 1; page <= MAX_LOOKUP_PAGES; page++) {
    const r = await azanFetch(`/api/en/products/by-api?page=${page}&per_page=${PER_PAGE}&selected_product=0`);
    if (!r.ok || !r.body) break;
    const data = Array.isArray(r.body.data) ? r.body.data : [];
    const hit = data.find((p) => normTitle(p.name) === want);
    if (hit) return hit;
    const lastPage = Number(r.body.meta && r.body.meta.last_page) || page;
    if (page >= lastPage) break;
  }
  return null;
}

/**
 * Place an order through the Azan API (POST /api/orders/store).
 * ctx: { order, dryRun, log } — order.items[].title must match an imported
 * Azan product title (the scraper imports those exact titles).
 * Returns { supplierOrderId } on success, { dryRun: true } for a dry run,
 * or null when the API keys are missing / items could not be matched.
 */
async function placeOrder(ctx) {
  if (!configured()) return null;
  const { order, dryRun, log: lg = log } = ctx;

  // Resolve every line to a live Azan product (fresh price + stock + sku).
  const details = [];
  for (const it of order.items || []) {
    if (!it || !it.title) continue;
    const p = await findByTitle(it.title, { log: lg });
    if (!p) {
      lg.warn(`[azan-api] "${it.title}" not found in the Azan catalog (renamed or removed?)`);
      return null; // let the caller fall back or report
    }
    const unit = Number(p.wholesale_price) || 0;
    const mrp = Number(p.mrp_price) || unit;
    const stock = Number(p.stock) || 0;
    if (stock < (Number(it.qty) || 1)) {
      throw new Error(`[azan-api] "${p.name}" has only ${stock} in stock (need ${it.qty})`);
    }
    details.push({
      quantity: Number(it.qty) || 1,
      unit_price: unit,
      mrp_price: mrp,
      sku: String(p.sku || '').trim(),
      supplier: 'AzanWholeSale'
    });
  }
  if (!details.length) return null;

  // platform_order_id must match /^(ORD-)?\d+(-\d+)?$/ and be unique per reseller.
  const digits = String(order.id || '').replace(/\D/g, '');
  const platformOrderId = 'ORD-' + (digits || String(Date.now()));

  const payload = {
    platform_order_id: platformOrderId,
    shipping_address: { name: order.name, phone: order.phone, address: order.address },
    order_details: details,
    delivery_method: 1, // Azan ships directly to your customer
    payment_type: 'cash_on_delivery'
  };
  if (order.note) payload.note = String(order.note).slice(0, 500);

  if (dryRun) {
    lg.info('[azan-api] DRY RUN — would POST this order to Azan:');
    lg.info(JSON.stringify(payload, null, 2));
    return { dryRun: true };
  }

  const r = await azanFetch('/api/orders/store', { method: 'POST', body: payload });
  if (r.status === 201) {
    const oid = (r.body && r.body.data && r.body.data.order_id) || '';
    return { supplierOrderId: String(oid) };
  }
  if (r.status === 409) {
    // Duplicate platform_order_id = this order was already sent. Not an error.
    lg.warn('[azan-api] Azan says this platform_order_id already exists — treating as already sent.');
    const oid = (r.body && r.body.data && r.body.data.order_id) || '';
    return { supplierOrderId: String(oid), duplicate: true };
  }
  const msg = (r.body && (r.body.message || r.body.error)) || `HTTP ${r.status}`;
  throw new Error(`Azan order API failed: ${msg}`);
}

module.exports = { configured, fetchProducts, findByTitle, placeOrder };
