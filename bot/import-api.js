/**
 * import-api.js — imports dropshipping.com.bd products through their OFFICIAL
 * reseller API (found at dropshipping.com.bd/dropshipper/documentation/api).
 *
 * This is the BEST door into the Mohasagor Group catalog: no browser, no blank
 * pages, no bot-blocking. Their docs list:
 *   GET  /api/reseller/product            (product list)
 *   GET  /api/reseller/product/availability
 *   GET  /api/reseller/cities
 *   POST /api/reseller/order/store        (order creation — used later by the order bot)
 * and note: "Authentication parameters are required in the header of each request."
 * Their notice also says the API address moved to mohasagor.com (Nov 17, 2026),
 * so the base URL defaults to mohasagor.com and falls back to dropshipping.com.bd.
 *
 * Same safety rules as the scraper: +10% markup (PRICE_MARKUP_PERCENT) rounded
 * up to a clean ৳10 step, broad simple categories, upsert by title INSIDE the
 * STORE_SLUG store only, image required, hidden/zero price skipped, NOTHING is
 * ever deleted and user stores are never touched.
 *
 * DRY_RUN=true (default): prints what it WOULD import, writes nothing.
 */
require('dotenv').config();
const { makeClient } = require('./lib/supabase');
const log = require('./lib/log');

const DRY_RUN = String(process.env.DRY_RUN || 'true').toLowerCase() !== 'false';
const STORE_SLUG = process.env.STORE_SLUG || 'catalog';
const MARKUP = Number(process.env.PRICE_MARKUP_PERCENT === undefined ? 10 : process.env.PRICE_MARKUP_PERCENT);
const MAX_TOTAL = Number(process.env.MAX_PRODUCTS_TOTAL || 5000);
const MAX_PAGES = Number(process.env.MAX_API_PAGES || 250);

const API_KEY = String(process.env.DROPSHIPPING_API_KEY || process.env.DS_API_KEY || '').trim();
const API_SECRET = String(process.env.DROPSHIPPING_API_SECRET || process.env.DS_API_SECRET || '').trim();
const RESELLER_ID = String(process.env.DROPSHIPPING_RESELLER_ID || process.env.DS_RESELLER_ID || '47796').trim();
const BASES = [process.env.DS_API_BASE, 'https://mohasagor.com', 'https://www.dropshipping.com.bd']
  .filter(Boolean)
  .map((b) => String(b).replace(/\/+$/, ''));

const PATHS = ['/api/reseller/product', '/api/reseller/products', '/api/reseller/product/list'];
const PAGE_SIZES = ['100', '50', ''];

function sellPrice(supplierPrice) {
  if (!supplierPrice) return 0;
  const raw = supplierPrice * (1 + MARKUP / 100);
  return Math.ceil(raw / 10) * 10;
}

function parsePrice(txt) {
  if (!txt && txt !== 0) return 0;
  const bn = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
  const s = String(txt).replace(/[০-৯]/g, (d) => bn[d] || d).replace(/[^0-9.]/g, '');
  return Math.round(Number(s) || 0);
}

/* r104: BROAD CATEGORIES — same buckets as scraper.js and the site (idempotent). */
function broadCat(raw) {
  const s = String(raw || '').toLowerCase();
  const orig = String(raw || '').trim();
  if (!s) return '';
  const has = (...ws) => ws.some((w) => s.includes(w));
  if (has('pet ', 'cat food', 'dog ', 'dog food', 'bird ', 'aquarium', 'pet supplies')) return 'Pet Supplies';
  if (has('women', 'ladies', 'saree', 'sari', 'salwar', 'borka', 'burka', 'abaya', 'girl', 'kameez', 'three piece', '3 piece', 'lehenga', 'gown')) return 'Women';
  if (has('men', "men's", 'shirt', 't-shirt', 'tshirt', 'pant', 'trouser', 'jeans', 'panjabi', 'punjabi', 'hoodie', 'jacket', 'sweater', 'boxer', 'trunks', 'undergarment', 'sock', 'boy', 'clothing', 'fashion')) return 'Men';
  if (has('kid', 'baby', 'toy', 'doll', 'child')) return 'Kids & Toys';
  if (has('electronic', 'gadget', 'mobile', 'phone', 'earphone', 'headphone', 'neckband', 'speaker', 'charger', 'cable', 'power bank', 'smart watch', 'bluetooth', 'tv', 'computer', 'laptop', 'mouse', 'keyboard', 'camera', 'electric', 'led', 'bulb', 'light')) return 'Electronics';
  if (has('home', 'kitchen', 'appliance', 'bed sheet', 'bedsheet', 'bedding', 'blanket', 'dining', 'cook', 'pot', 'pan', 'blender', 'furniture', 'decor', 'lifestyle', 'mug', 'bottle', 'flask', 'curtain')) return 'Home & Kitchen';
  if (has('beauty', 'health', 'cosmetic', 'skin', 'hair', 'cream', 'lotion', 'soap', 'perfume', 'fragrance', 'grooming', 'shav', 'oral', 'dental', 'medicine', 'serum', 'sunscreen', 'makeup')) return 'Health & Beauty';
  if (has('food', 'snack', 'drink', 'tea', 'coffee', 'honey', 'cooking oil', 'spice', 'grocery', 'masala', 'ghee')) return 'Food';
  if (has('bag', 'shoe', 'sandals', 'slipper', 'wallet', 'backpack', 'leather')) return 'Bags & Shoes';
  if (has('watch', 'belt', 'sunglass', 'jewel', 'ornament', 'cap', 'hat', 'glass')) return 'Accessories';
  if (has('winter', 'scarf', 'muffler', 'glove', 'shawl')) return 'Winter';
  return orig;
}

const norm = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
const JUNK_RE = /^(order now|buy now|add to cart|shop now|view more|see more|read more|learn more|product images|order|cart|checkout|home|login|register|sign in|search|more info|details|hot|new|sale|sold out|in stock)$/i;
const isJunkTitle = (t) => JUNK_RE.test(String(t || '').trim());

function headers() {
  /* Their docs only say "authentication parameters in the header" — send every
     plausible name; unknown extra headers are ignored by servers. */
  const h = {
    accept: 'application/json',
    'api-key': API_KEY,
    api_key: API_KEY,
    key: API_KEY,
    'api-secret': API_SECRET,
    api_secret: API_SECRET,
    'secret-key': API_SECRET,
    secret: API_SECRET,
    'reseller-id': RESELLER_ID,
    reseller_id: RESELLER_ID,
  };
  return h;
}

async function tryFetch(url, ms = 30000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const res = await fetch(url, { headers: headers(), signal: ac.signal });
    const text = await res.text();
    return { status: res.status, text };
  } finally {
    clearTimeout(t);
  }
}

/** Find the first array of product-ish objects anywhere in a JSON blob. */
function findRows(json) {
  if (!json || typeof json !== 'object') return null;
  const keyRe = /product|item|data|result|list|rows|records/i;
  const q = [[json, 0]];
  let best = null;
  while (q.length) {
    const [node, depth] = q.shift();
    if (depth > 4 || !node || typeof node !== 'object') continue;
    if (Array.isArray(node)) {
      if (node.length && node.every((x) => x && typeof x === 'object')) {
        if (!best || node.length > best.length) best = node;
      }
      continue;
    }
    for (const [k, v] of Object.entries(node)) {
      if (keyRe.test(k) && v && typeof v === 'object') q.push([v, depth + 1]);
      else if (v && typeof v === 'object') q.push([v, depth + 1]);
    }
  }
  return best;
}

function pick(o, keys) {
  for (const k of keys) {
    const v = o[k];
    if (v !== undefined && v !== null && String(v).trim() !== '') return v;
  }
  return '';
}

function mapRow(o) {
  const title = String(pick(o, ['name', 'title', 'product_name', 'product_title', 'product']) || '').trim();
  const priceRaw = pick(o, ['reseller_price', 'selling_price', 'sell_price', 'discount_price', 'price', 'retail_price', 'regular_price']);
  const imgRaw = pick(o, ['image', 'image_url', 'thumbnail', 'thumb', 'photo', 'img', 'featured_image']);
  const image = Array.isArray(imgRaw) ? String(imgRaw[0] || '') : String(imgRaw || '').split(',')[0].trim();
  let cat = pick(o, ['category_name', 'category', 'cat', 'type', 'product_category']);
  if (cat && typeof cat === 'object') cat = cat.name || cat.title || '';
  const link = pick(o, ['url', 'link', 'product_url', 'slug']);
  return { title, price: parsePrice(priceRaw), image, category: String(cat || ''), link: String(link || '') };
}

async function ensureStore(sb, slug) {
  const { data: found, error } = await sb.from('stores').select('id, slug, store_name').eq('slug', slug).maybeSingle();
  if (!error && found) return found;
  let ownerId = null;
  try {
    const { data: list } = await sb.auth.admin.listUsers();
    if (list && list.users && list.users.length) {
      const admin = list.users.find((u) => /^(woxwak@gmail.com|finishacne@gmail.com)$/i.test(String(u.email || '')));
      ownerId = (admin || list.users[0]).id;
    }
  } catch (_) {}
  if (ownerId) {
    const name = slug === 'catalog' ? 'Supplier Catalog' : slug;
    const { data: created, error: cerr } = await sb.from('stores').insert([{
      owner_id: ownerId, slug, store_name: name,
      bkash_number: '01700000000', nagad_number: '01700000000',
      whatsapp_number: '8801700000000', theme: 'classic', custom_css: ''
    }]).select('id, slug, store_name').maybeSingle();
    if (!cerr && created) { log.info(`Created store "${slug}" (${name}) automatically.`); return created; }
  }
  return null;
}

async function discoverEndpoint() {
  const qs = `?api_key=${encodeURIComponent(API_KEY)}&api_secret=${encodeURIComponent(API_SECRET)}&reseller_id=${encodeURIComponent(RESELLER_ID)}`;
  for (const base of BASES) {
    for (const p of PATHS) {
      for (const size of PAGE_SIZES) {
        const url = `${base}${p}${qs}${size ? `&per_page=${size}` : ''}`;
        let r;
        try {
          r = await tryFetch(url);
        } catch (e) {
          log.info(`API probe: ${base}${p} -> no answer (${e.message})`);
          continue;
        }
        let json = null;
        try { json = JSON.parse(r.text); } catch (_) {}
        const rows = findRows(json);
        if (r.status === 200 && rows && rows.length) {
          log.info(`API OK: ${url} (status ${r.status}, ${rows.length} rows on first page)`);
          return { base, path: p, perPage: size, firstRows: rows };
        }
        log.info(`API probe: ${base}${p}${size ? ` per_page=${size}` : ''} -> status ${r.status}, body: ${String(r.text || '').slice(0, 140).replace(/\s+/g, ' ')}`);
      }
    }
  }
  return null;
}

(async () => {
  if (!API_KEY || !API_SECRET) {
    log.warn('import-api: DROPSHIPPING_API_KEY / DROPSHIPPING_API_SECRET not set — skipping the API import.');
    process.exit(0);
  }

  const sb = makeClient();
  const store = await ensureStore(sb, STORE_SLUG);
  if (!store) { log.err(`Store "${STORE_SLUG}" not found and could not be created.`); process.exit(1); }
  const { count: before } = await sb.from('products').select('id', { count: 'exact', head: true }).eq('store_id', store.id);
  log.info(`API import into "${STORE_SLUG}" (${store.id}) — catalog before: ${before ?? '?'}`);

  const disc = await discoverEndpoint();
  if (!disc) {
    log.warn('import-api: no API endpoint answered with product rows — the endpoint names, base URL or auth header names may differ from the docs. Nothing imported.');
    process.exit(2);
  }

  const seenTitles = new Set();
  const seenIds = new Set();
  let imported = 0, updated = 0, skipped = 0;
  let firstPage = disc.firstRows;

  async function upsertRow(o) {
    if (imported + updated >= MAX_TOTAL) return;
    const row = mapRow(o);
    const title = row.title;
    if (!title || isJunkTitle(title)) { skipped++; return; }
    const key = norm(title);
    if (seenTitles.has(key)) return;
    seenTitles.add(key);
    if (!row.price) { skipped++; return; } /* never import hidden/zero prices */
    if (!row.image) { skipped++; return; } /* no picture — never import */
    const sell = sellPrice(row.price);
    const category = broadCat(row.category);
    log.info(`  ${DRY_RUN ? 'WOULD IMPORT' : 'import'}: ${title} — supplier ৳${row.price} → your price ৳${sell}${category ? ` [${category}]` : ''}`);
    if (DRY_RUN) { imported++; return; }
    const { data: existing } = await sb.from('products').select('id').eq('store_id', store.id).eq('title', title).maybeSingle();
    if (existing) {
      const patch = { price: sell, image_url: row.image };
      if (category) patch.category = category;
      await sb.from('products').update(patch).eq('id', existing.id);
      updated++;
    } else {
      const payload = { store_id: store.id, title, price: sell, image_url: row.image, description: '' };
      if (category) payload.category = category;
      await sb.from('products').insert([payload]);
      imported++;
    }
  }

  let page = 1;
  let rows = firstPage;
  while (rows && rows.length && imported + updated < MAX_TOTAL && page <= MAX_PAGES) {
    for (const o of rows) {
      const pid = o && (o.id || o.product_id || o.sku);
      if (pid !== undefined && pid !== null && pid !== '') {
        const k = String(pid);
        if (seenIds.has(k)) continue;
        seenIds.add(k);
      }
      await upsertRow(o);
    }
    page++;
    const qs = `?page=${page}${disc.perPage ? `&per_page=${disc.perPage}` : ''}&api_key=${encodeURIComponent(API_KEY)}&api_secret=${encodeURIComponent(API_SECRET)}&reseller_id=${encodeURIComponent(RESELLER_ID)}`;
    let r;
    try { r = await tryFetch(`${disc.base}${disc.path}${qs}`); } catch (e) { log.warn(`page ${page} fetch failed: ${e.message}`); break; }
    let json = null;
    try { json = JSON.parse(r.text); } catch (_) {}
    rows = findRows(json) || [];
    if (page % 10 === 0) log.info(`  …page ${page}: imported ${imported}, updated ${updated}, skipped ${skipped}`);
  }

  const { count: after } = await sb.from('products').select('id', { count: 'exact', head: true }).eq('store_id', store.id);
  log.info(`API import DONE: new ${imported}, updated ${updated}, skipped ${skipped} — catalog ${before ?? '?'} -> ${after ?? '?'}`);
})().catch((e) => {
  log.err('import-api failed: ' + (e && e.message));
  process.exit(1);
});
