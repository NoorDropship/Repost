/**
 * suppliers/dropshipping-combd.js — adapter for https://dropshipping.com.bd
 *
 * API-FIRST: when DROPSHIPPING_API_KEY + DROPSHIPPING_API_SECRET are set, orders
 * are placed through the official reseller API (POST /api/reseller/order/store)
 * — no browser, no saved session needed. Falls back to the recorded browser
 * selectors flow when the API is not configured.
 * All site-specific clicks come from selectors/dropshipping-combd.json.
 */
const base = require('./base');

const API_KEY = process.env.DROPSHIPPING_API_KEY || '';
const API_SECRET = process.env.DROPSHIPPING_API_SECRET || '';
const RESELLER_ID = process.env.DROPSHIPPING_RESELLER_ID || '47796';
const ORDER_BASES = ['https://mohasagor.com', 'https://www.dropshipping.com.bd'];
const ORDER_PATHS = ['/api/reseller/order/store', '/api/reseller/order', '/api/reseller/order/create'];

function apiReady() { return Boolean(API_KEY && API_SECRET); }

function headers() {
  /* Mirror import-api.js — send every plausible auth header name. */
  return {
    accept: 'application/json',
    'content-type': 'application/json',
    'api-key': API_KEY,
    api_key: API_KEY,
    key: API_KEY,
    'api-secret': API_SECRET,
    api_secret: API_SECRET,
    'secret-key': API_SECRET,
    secret: API_SECRET,
    'reseller-id': RESELLER_ID,
    reseller_id: RESELLER_ID
  };
}

const norm = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').replace(/[^a-z0-9 ]/g, '').trim();

function qs() {
  return `api_key=${encodeURIComponent(API_KEY)}&api_secret=${encodeURIComponent(API_SECRET)}&reseller_id=${encodeURIComponent(RESELLER_ID)}`;
}

async function tryFetch(url, opts, ms = 45000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const res = await fetch(url, { headers: headers(), ...opts, signal: ac.signal });
    const text = await res.text();
    return { status: res.status, text };
  } finally {
    clearTimeout(t);
  }
}

/** findRows — first array of product-ish objects anywhere in a JSON blob. */
function findRows(json) {
  if (!json || typeof json !== 'object') return null;
  const q = [[json, 0]];
  let best = null;
  while (q.length) {
    const [node, depth] = q.shift();
    if (depth > 6) continue;
    if (Array.isArray(node)) {
      if (node.length && typeof node[0] === 'object' && node[0] !== null) {
        if (!best || node.length > best.length) best = node;
      }
    } else if (typeof node === 'object') {
      for (const v of Object.values(node)) q.push([v, depth + 1]);
    }
  }
  return best;
}

/** Find the supplier's product id for an order line by title (API lookup). */
async function apiFindProductId(item, log) {
  const title = norm(item.title).slice(0, 90);
  if (!title) return null;
  const searches = [item.title, title.split(' ').slice(0, 6).join(' ')].filter(Boolean);
  for (const base2 of ORDER_BASES) {
    for (const q of searches) {
      const url = `${base2}/api/reseller/product?search=${encodeURIComponent(q)}&${qs()}`;
      let r;
      try { r = await tryFetch(url); } catch (e) { continue; }
      if (r.status !== 200) continue;
      let json;
      try { json = JSON.parse(r.text); } catch (_) { continue; }
      const rows = findRows(json);
      if (!rows || !rows.length) continue;
      for (const row of rows) {
        const rowTitle = norm(row.title || row.name || row.product_name);
        const hay = String(row.slug || row.permalink || '');
        const hitTitle = rowTitle && (rowTitle === norm(item.title) || rowTitle.includes(title) || title.includes(rowTitle));
        const hitSlug = hay && title && norm(hay.replace(/[-_/]/g, ' ')).includes(title);
        if (hitTitle || hitSlug) {
          const pid = row.product_id ?? row.id ?? row.sku ?? null;
          if (pid !== null && pid !== '') {
            log.info(`[dropshipping-combd] API product match: "${row.title || row.name}" -> id ${pid}`);
            return String(pid);
          }
        }
      }
    }
  }
  return null;
}

/** Place the order through the official reseller API. */
async function apiPlaceOrder({ order, dryRun, log }) {
  const item = order.items[0];
  const pid = await apiFindProductId(item, log);
  if (!pid) throw new Error(`[dropshipping-combd] API: product not found on supplier for "${item.title}" — order left for manual review`);

  const cod = /^cod/i.test(order.payment_method || '');
  const payload = {
    reseller_id: RESELLER_ID,
    product_id: pid,
    quantity: item.qty || 1,
    customer_name: order.name,
    customer_phone: order.phone,
    customer_address: order.address,
    address: order.address,
    district: order.district || '',
    note: order.note || '',
    payment_method: cod ? 'cod' : 'prepaid',
    cash_on_delivery: cod ? 1 : 0
  };
  if (dryRun) {
    log.info(`[dropshipping-combd] DRY RUN — would POST order/store with: ${JSON.stringify(payload)}`);
    return { dryRun: true };
  }

  let lastErr = '';
  for (const base2 of ORDER_BASES) {
    for (const p of ORDER_PATHS) {
      let r;
      try {
        r = await tryFetch(`${base2}${p}`, { method: 'POST', body: JSON.stringify(payload) });
      } catch (e) { lastErr = e && e.message; continue; }
      log.info(`[dropshipping-combd] API order response ${r.status} from ${base2}${p}: ${r.text.slice(0, 400)}`);
      if (r.status >= 200 && r.status < 300) {
        let sid = '';
        try {
          const j = JSON.parse(r.text);
          sid = String(j.order_id ?? j.id ?? (j.data && (j.data.order_id ?? j.data.id)) ?? '');
        } catch (_) {}
        return { dryRun: false, supplierOrderId: sid };
      }
      lastErr = `HTTP ${r.status}: ${r.text.slice(0, 200)}`;
      if (r.status === 404) continue;
    }
  }
  throw new Error(`[dropshipping-combd] API order failed — ${lastErr}`);
}

module.exports = {
  id: 'dropshipping-combd',
  name: 'Dropshipping.com.bd',
  codegenCommand: 'codegen:dropshipping',
  apiReady,
  async placeOrder(ctx) {
    if (apiReady() && !ctx.forceBrowser) return apiPlaceOrder(ctx);
    return base.placeOrder({ ...ctx, supplierId: this.id });
  },
  async readStatuses(ctx) { return base.readStatuses({ ...ctx, supplierId: this.id }); },
  async needsLogin(ctx, sel) { return base.needsLogin(ctx, sel); }
};
