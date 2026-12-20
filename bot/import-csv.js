/** npm run import-csv — r116: import the supplier's WHOLE product list from a CSV.
 *
 *  Why: the portal SPA refuses to render its product table inside the bot's
 *  headless browser (dump-portal proved the page boots empty), so DOM scraping
 *  can never see the products. But the supplier's own Export/Download button
 *  produces a complete CSV server-side — it works even when the table never
 *  renders.
 *
 *  Two ways to run:
 *    1) npm run import-csv
 *       Opens the supplier portal in a VISIBLE Chrome window (same saved
 *       login), finds the Export/Download button, downloads the CSV to
 *       bot/mohasagor-products.csv, then imports it. You don't touch anything.
 *    2) npm run import-csv -- C:\path\to\file.csv
 *       You downloaded the CSV yourself (portal -> Export) — imports that file
 *       directly, no browser at all.
 *
 *  Import rules (same as the scraper): +PRICE_MARKUP_PERCENT (default 10)
 *  rounded up to a clean 10 step, broad category names (r104), matching by
 *  title so re-runs update instead of duplicating, no variations/bundles.
 *
 *  r125: understands the portal's own export format (columns "p-img-wrap
 *  href", "p-img-wrap src", "p-name", "p-meta-value", "p-meta-value 2").
 *  The portal truncates p-name at 35 chars, so the full product name is
 *  recovered from the product URL slug; leftover duplicate titles get the
 *  portal's product id appended so nothing collides. Category is derived
 *  from the name via broadCat when the export has no category column.
 *  Existing rows are preloaded once and rows are inserted in batches, so
 *  sync-run.js can re-run this every cycle as mohasagor's price/new-product
 *  refresh in a couple of minutes.
 *
 *  r126: MOHASAGOR STOCK SYNC. The portal's export only contains products
 *  currently listed for sale. After importing, every catalog product whose
 *  image lives on mohasagor's CDN but which is missing from THIS export is
 *  moved to the invisible archive store (customers can no longer order it),
 *  and products that reappear in a later export are moved back. Fully
 *  reversible — nothing is deleted from the catalog, and other suppliers'
 *  products are never touched.
 *
 *  r201: the same sync now runs per supplier image domain found in the CSV —
 *  the full banglashoppers-products.csv hides banglashoppers catalog items
 *  that dropped out of stock / off the site, exactly like mohasagor rows.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const log = require('./lib/log');
const { makeClient } = require('./lib/supabase');
const { launch } = require('./lib/browser');

const DRY_RUN = String(process.env.DRY_RUN || 'true').toLowerCase() !== 'false';
const SYNC_STOCK = String(process.env.SYNC_STOCK || 'true').toLowerCase() !== 'false';
const STORE_SLUG = process.env.CATALOG_STORE_SLUG || 'catalog';
const MARKUP = Number(process.env.PRICE_MARKUP_PERCENT === undefined ? 10 : process.env.PRICE_MARKUP_PERCENT);
const PORTAL_URL = process.env.PORTAL_URL || 'https://mohasagor.com/dropshipper/products/show/all';
const AUTO_CSV = path.join(__dirname, 'mohasagor-products.csv');

const withTimeout = (promise, ms, label) => {
  let timer;
  const deadline = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`${label} timed out after ${ms}ms`)), ms); });
  return Promise.race([Promise.resolve(promise), deadline]).finally(() => clearTimeout(timer));
};

/** supplier price + markup%, rounded UP to a clean ৳10 step (950 -> 1050) */
function sellPrice(supplierPrice) {
  if (!supplierPrice) return 0;
  return Math.ceil((supplierPrice * (1 + MARKUP / 100)) / 10) * 10;
}

function parsePrice(txt) {
  const bn = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
  const s = String(txt).replace(/[০-৯]/g, (d) => bn[d] || d).replace(/[^0-9.]/g, '');
  return Math.round(Number(s) || 0);
}

const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]+/g, ' ').trim();
const hasEnrichedDescription = (value) => /(?:^|\n\n)(?:Details|Ingredients?(?:\s*&\s*Materials?)?|Materials?|Shipping|Instructions|Performance|Care(?:\s+Instructions?)?)\s*:/i.test(String(value || ''));

/* r125: the portal's listing truncates names at 35 chars, but the product URL
   slug carries the full name (…/product/rado-elegant-diamond-studded-quartz-ladies-watch-13330). */
function titleFromLink(link) {
  const m = String(link || '').match(/\/product\/([^/?#]+)/i);
  if (!m) return '';
  let slug = m[1];
  try { slug = decodeURIComponent(slug); } catch (_) {}
  slug = slug.replace(/-\d+$/, '').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  if (!slug) return '';
  return slug.replace(/(^|\s)[a-z]/g, (c) => c.toUpperCase());
}

/* r125: upsert key is the title, so every row must land on a unique title.
   First occurrence keeps the clean name; a true duplicate (different product,
   same truncated name) gets the portal product id appended instead of being
   dropped — dropping would silently lose ~35% of the export. */
function uniqueTitle(title, link, seen) {
  const key = norm(title);
  if (key && !seen.has(key)) { seen.add(key); return title; }
  const m = String(link || '').match(/-(\d+)(?:\?.*)?$/);
  if (!m) return null;
  const alt = `${title} (${m[1]})`;
  const altKey = norm(alt);
  if (seen.has(altKey)) return null;
  seen.add(altKey);
  return alt;
}

/* r104 broad categories — kept in sync with scraper.js / maybeworking.html */
function broadCat(raw) {
  const s = String(raw || '').toLowerCase();
  if (!s) return '';
  const has = (...ws) => ws.some((w) => s.includes(w));
  /* r131: Perfumes and Cat Food are their own TOP-LEVEL categories —
     they must win before the Pet Supplies / Health & Beauty lines. */
  if (has('cat food', 'cat treat', 'cat litter', 'kitten food')) return 'Cat Food';
  if (has('perfume', 'fragrance', 'attar', 'cologne', 'eau de')) return 'Perfumes';
  if (has('pet ', 'dog ', 'dog food', 'bird ', 'aquarium', 'pet supplies')) return 'Pet Supplies';
  /* r136: MOM & BABY is its own top-level category - it must win before Women / Kids & Toys. */
  /* r144: strong makeup/skincare words WIN over baby/kid words - "Baby Bright" is a cosmetics
     BRAND, not a baby product; lip tints, toners and face masks must never land in baby buckets. */
  if (has('lip tint', 'lipstick', 'lip gloss', 'lip cream', 'lip balm', 'mascara', 'eyeliner', 'eyelash', 'lash glue', 'blush', 'concealer', 'foundation', 'toner', 'serum', 'face mask', 'sheet mask', 'mud mask', 'makeup')) return 'Health & Beauty';
  if (has('baby', 'diaper', 'nappy', 'maternity', 'breast pump', 'nursing', 'feeding bottle', 'pacifier', 'stroller', 'pram', 'newborn', 'infant', 'mom ', "mom's", 'mother', 'শিশু', 'বেবি')) return 'Mom & Baby';
  if (has('women', 'ladies', 'saree', 'sari', 'salwar', 'borka', 'burka', 'abaya', 'girl', 'kameez', 'three piece', '3 piece', 'lehenga', 'gown', 'kurti', 'frock', 'anarkali', 'hijab', 'sharara', 'shalwar', 'sharee', 'ghagra', 'বোরকা', 'বুরকা', 'শাড়ি', 'সালোয়ার', 'কামিজ', 'লেহেঙ্গা', 'থ্রি পিস') && !has('baby', 'kid', 'child', 'toy', 'doll')) return 'Women'; /* r134: baby/kid wins; r136: 'baby' moved to Mom & Baby above */
  const menish = has('men', "men's", 'shirt', 't-shirt', 'tshirt', 'pant', 'trouser', 'jeans', 'panjabi', 'punjabi', 'hoodie', 'jacket', 'sweater', 'boxer', 'trunks', 'undergarment', 'sock', 'boy', 'clothing', 'fashion', 'lungi', 'payjama', 'pajama', 'pyjama', 'kabli', 'sherwani', 'genji', 'gents', 'fatua') && !has('supplement', 'complement', 'instrument', 'element', 'cement', 'ornament', 'document', 'achievement', 'moment', 'recommend');
  if (menish) return 'Men';
  if (has('kid', 'toy', 'doll', 'child')) return 'Kids & Toys'; /* r136: 'baby' moved to Mom & Baby above */
  if (has('electronic', 'gadget', 'mobile', 'phone', 'earphone', 'headphone', 'neckband', 'speaker', 'charger', 'cable', 'power bank', 'smart watch', 'bluetooth', 'tv', 'computer', 'laptop', 'mouse', 'keyboard', 'camera', 'turbo fan', 'handheld fan', 'portable fan', 'electric fan', 'standing fan', 'table fan', 'ceiling fan', 'electric', 'led', 'lcd', 'tablet', 'bulb', 'light')) return 'Electronics';
  if (has('home', 'kitchen', 'appliance', 'bed sheet', 'bedsheet', 'bedding', 'blanket', 'dining', 'cook', 'blender', 'furniture', 'decor', 'lifestyle', 'bottle', 'flask', 'curtain', 'air wick', 'freshmatic', 'table cloth', 'tablecloth', 'portable juicer', 'crusher juicer') || /\b(pot|pan|mug)\b/.test(s)) return 'Home & Kitchen'; /* r144: word boundaries - "Potent" is not a pot, "Japan" is not a pan */
  if (has('beauty', 'health', 'cosmetic', 'skin', 'hair', 'cream', 'lotion', 'soap', 'perfume', 'fragrance', 'grooming', 'shav', 'oral', 'dental', 'medicine', 'serum', 'sunscreen', 'makeup', 'lipstick', 'lip gloss', 'mascara', 'eyeliner', 'foundation', 'blush', 'concealer', 'nail', 'shampoo', 'conditioner', 'vitamin', 'supplement', 'toothpaste', 'sanitary', 'feminine', 'wellness', 'lenses', 'shower', 'bath &', 'body wash', 'talcum', 'deodorant', 'micellar', 'moisturizer', 'moisturiser', 'moisturizing', 'moisturising')) return 'Health & Beauty'; /* r144: kept in sync with scraper.js */
  if (has('food', 'snack', 'drink', 'tea', 'coffee', 'honey', 'cooking oil', 'spice', 'grocery', 'masala', 'ghee')) return 'Food';
  if (has('bag', 'shoe', 'sandals', 'slipper', 'wallet', 'backpack', 'leather')) return 'Bags & Shoes';
  /* r136: JEWELRY is its own top-level category (necklace, earrings, bangles...). */
  if (has('jewel', 'jewellery', 'jewelry', 'necklace', 'earring', 'bangle', 'pendant', 'anklet', 'bracelet', 'mangalsutra', 'nose pin', 'toe ring')) return 'Jewelry';
  if (has('watch', 'belt', 'sunglass', 'ornament', 'cap', 'hat', 'glass')) return 'Accessories';
  if (has('winter', 'scarf', 'muffler', 'glove', 'shawl')) return 'Winter';
  /* r133: "Other" is reserved for MYSTERY BOXES only — anything else unknown
     returns '' (the caller falls back to Accessories). */
  if (has('mystery', 'lucky box', 'surprise box', 'blind box', 'random gift')) return 'Other';
  return '';
}

/* r133: WOMEN SUB-CATEGORIES — mirrors womenSubOf in scraper.js.
   Borka & Abaya / Saree & Lehenga / Salwar & Kameez, '' when none match. */
function womenSubOf(s) {
  const t = String(s || '').toLowerCase();
  const has = (...ws) => ws.some((w) => t.includes(w));
  if (has('borka', 'burka', 'boorka', 'abaya', 'hijab', 'niqab', 'বোরকা', 'বুরকা', 'হিজাব')) return 'Borka & Abaya';
  if (has('saree', 'sari', 'lehenga', 'শাড়ি', 'লেহেঙ্গা')) return 'Saree & Lehenga';
  if (has('salwar', 'kameez', 'three piece', '3 piece', 'সালোয়ার', 'কামিজ', 'থ্রি পিস')) return 'Salwar & Kameez';
  return '';
}

/* r136: MEN/WOMEN UNDERGARMENTS sub-category — mirrors undergarmentSubOf in scraper.js. */
function undergarmentSubOf(s) {
  return /\b(underwear|undergarments?|innerwear|panty|panties|lingerie|boxers?|briefs|trunks|thongs?|bikini|stockings|bras?|vest pack|sleepwear|nightwear)\b/i.test(String(s || '')) ? 'Undergarments' : '';
}

/** RFC-ish CSV parser: quoted fields, "" escapes, commas/newlines inside quotes */
function parseCsv(text) {
  const rows = []; let row = []; let cur = ''; let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false;
      } else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      if (row.length > 1 || (row[0] && row[0] !== '')) rows.push(row);
      row = [];
    } else cur += c;
  }
  if (cur !== '' || row.length) {
    row.push(cur);
    if (row.length > 1 || (row[0] && row[0] !== '')) rows.push(row);
  }
  return rows;
}

/** Map CSV header cells to our fields by fuzzy name matching. */
function mapColumns(header) {
  const fields = {
    title: ['title', 'name', 'product', 'productname', 'producttitle', 'item', 'productnamebn', 'productnameenglish', 'pname'],
    price: ['price', 'regularprice', 'sellingprice', 'saleprice', 'pricebdt', 'cost', 'resellerprice', 'wholesaleprice', 'unitprice', 'discountprice', 'dropshippingprice', 'pmetavalue'],
    image: ['image', 'img', 'photo', 'thumbnail', 'imageurl', 'imgurl', 'picture', 'productimage', 'featuredimage', 'imagelink', 'pimgwrapsrc'],
    category: ['category', 'categories', 'cat', 'categoryname', 'productcategory', 'type', 'group'],
    stock: ['stock', 'qty', 'quantity', 'instock', 'available', 'stockstatus'],
    link: ['link', 'url', 'producturl', 'productlink', 'slug', 'detailslink', 'detailsurl', 'source', 'pimgwraphref'],
    description: ['description', 'desc', 'shortdescription', 'details', 'detail'],
  };
  const clean = header.map((h) => String(h || '').toLowerCase().replace(/[^a-z0-9]+/g, ''));
  const out = {};
  for (const [field, names] of Object.entries(fields)) {
    let best = -1;
    for (let i = 0; i < clean.length; i++) {
      if (out[Object.keys(out).find((k) => out[k] === i)] !== undefined) continue; // column already taken
      if (names.includes(clean[i])) { best = i; break; }
      if (best < 0 && names.some((n) => n.length > 3 && clean[i].includes(n))) best = i;
    }
    if (best >= 0) out[field] = best;
  }
  return out;
}

/** Rows -> {title, price, image, category, stock, link, description} */
function csvToRows(text) {
  const table = parseCsv(text);
  if (!table.length) return [];
  const col = mapColumns(table[0]);
  if (col.title === undefined || col.price === undefined) {
    log.warn('CSV header not recognized: ' + JSON.stringify(table[0]));
    return [];
  }
  log.info('CSV columns: title=' + (col.title + 1) + ', price=' + (col.price + 1) + (col.image !== undefined ? `, image=${col.image + 1}` : '') + (col.category !== undefined ? `, category=${col.category + 1}` : ''));
  const out = [];
  for (let r = 1; r < table.length; r++) {
    const cells = table[r];
    const get = (f) => (col[f] !== undefined ? String(cells[col[f]] || '').trim() : '');
    const raw = get('title');
    if (!raw) continue;
    /* r125/r130: the portal cuts listing names at 35 chars. The URL slug
       carries the FULL name (it is generated from the untruncated title), so
       prefer it whenever the listing name looks truncated (>= 34 chars) or the
       slug simply says more. */
    const slugTitle = titleFromLink(get('link'));
    const title = slugTitle && (slugTitle.length >= raw.length || raw.length >= 34) ? slugTitle : raw;
    out.push({ title, price: get('price'), image: get('image'), category: get('category'), stock: get('stock'), link: get('link'), description: get('description') });
  }
  return out;
}

/** Step 1: let the portal export its own CSV (visible window, saved login). */
async function downloadCsvFromPortal() {
  log.info('Opening the portal in a VISIBLE Chrome window (it closes by itself — do not touch anything)…');
  const context = await launch('mohasagor', { headless: false });
  const page = await context.newPage();
  try {
    await page.goto(PORTAL_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(12000);
    const labels = await page.evaluate(() =>
      Array.from(document.querySelectorAll('button, a, [role="button"], .btn, input[type="submit"], [onclick]'))
        .map((el) => ((el.innerText || el.textContent || el.value || '') + '').trim().replace(/\s+/g, ' '))
        .filter((t) => t && t.length > 0 && t.length < 60)
    );
    const candidates = labels.filter((t) => /export|download|csv|excel|xls|sheet|এক্সপোর্ট|ডাউনলোড/i.test(t));
    log.info('Buttons/links found on the page: ' + JSON.stringify(labels.slice(0, 60)));
    if (!candidates.length) {
      log.warn('No Export/Download button found by name. If the portal has one under a different label, tell me its exact text.');
      try { await page.screenshot({ path: path.join(__dirname, 'portal-export.png'), fullPage: false }); } catch (_) {}
      return null;
    }
    const pick = candidates.find((t) => /csv/i.test(t)) || candidates[0];
    log.info(`Clicking: "${pick}" …`);
    const dl = page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
    try {
      await page.click(`text="${pick.replace(/["\\]/g, '')}"`, { timeout: 10000 });
    } catch (_) {
      try { await page.click(`text="${candidates[0].replace(/["\\]/g, '')}"`, { timeout: 10000 }); } catch (_e) {}
    }
    const download = await dl;
    if (!download) {
      log.warn('The click did not produce a file download.');
      try { await page.screenshot({ path: path.join(__dirname, 'portal-export.png'), fullPage: false }); } catch (_) {}
      return null;
    }
    await download.saveAs(AUTO_CSV);
    log.info('Downloaded: bot/mohasagor-products.csv');
    return AUTO_CSV;
  } finally {
    await context.close().catch(() => {});
  }
}

/** r126: create-or-fetch a store by slug (same behavior as scraper/import-api). */
async function ensureStore(sb, slug) {
  const { data: found } = await withTimeout(sb.from('stores').select('id, slug, store_name').eq('slug', slug).maybeSingle(), 20000, 'store lookup').catch(() => ({ data: null }));
  if (found) return found;
  let ownerId = null;
  try {
    const { data: list } = await withTimeout(sb.auth.admin.listUsers(), 20000, 'user list').catch(() => ({ data: null }));
    if (list && list.users && list.users.length) {
      const admin = list.users.find((u) => /^(woxwak@gmail.com|finishacne@gmail.com)$/i.test(String(u.email || '')));
      ownerId = (admin || list.users[0]).id;
    }
  } catch (_) {}
  if (!ownerId) return null;
  const name = slug === 'catalog' ? 'Supplier Catalog' : slug;
  const { data: created } = await withTimeout(sb.from('stores').insert([{
    owner_id: ownerId, slug, store_name: name,
    bkash_number: '01700000000', nagad_number: '01700000000',
    whatsapp_number: '8801700000000', theme: 'classic', custom_css: ''
  }]).select('id, slug, store_name').maybeSingle(), 20000, 'store create').catch(() => ({ data: null }));
  if (created) log.info(`Created store "${slug}" (${name}) automatically.`);
  return created || null;
}

/* r126: the export lists exactly what mohasagor currently sells. A catalog
   product sourced from mohasagor (image on their CDN) that is absent from the
   current export is therefore unavailable -> hide it in the archive store;
   one that reappears in a later export comes back automatically. Matching is
   by normalized title OR exact image URL, so rows whose listing title changed
   are still recognized. */
async function syncMohasagorStock(sb, store, rows, imageRe) {
  const MO_IMAGE = imageRe || /mohasagor\.com/i;
  const listedTitles = new Set(rows.map((r) => norm(r.title)).filter(Boolean));
  const listedImages = new Set(rows.map((r) => String(r.image || '').trim()).filter(Boolean));
  const archiveSlug = STORE_SLUG + '-archive';
  const archive = await ensureStore(sb, archiveSlug);
  if (!archive || archive.id === store.id) { log.warn('Stock sync: could not get the archive store — nothing hidden.'); return; }
  const paged = async (storeId) => {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data } = await withTimeout(sb.from('products').select('id, title, image_url').eq('store_id', storeId).range(from, from + 999), 30000, 'stock sync read').catch(() => ({ data: null }));
      if (!data || !data.length) break;
      out.push(...data);
      if (data.length < 1000) break;
    }
    return out;
  };
  const catalogRows = await paged(store.id);
  const archiveRows = await paged(archive.id);
  const catalogPairs = new Set(catalogRows.map((r) => norm(r.title) + '|' + String(r.image_url || '').trim()));
  let hidden = 0, restored = 0, cleaned = 0;
  for (const r of catalogRows) {
    const img = String(r.image_url || '');
    if (!MO_IMAGE.test(img)) continue;
    if (listedTitles.has(norm(r.title)) || listedImages.has(img)) continue;
    try {
      const { data: dups } = await withTimeout(sb.from('products').select('id, image_url').eq('store_id', archive.id).eq('title', r.title), 20000, 'archive dup read').catch(() => ({ data: null }));
      for (const d of (dups || [])) {
        if (String(d.image_url || '').trim() !== img) continue;
        await withTimeout(sb.from('products').delete().eq('id', d.id), 20000, 'archive dup delete').catch(() => {});
      }
      const up = await withTimeout(sb.from('products').update({ store_id: archive.id }).eq('id', r.id), 20000, 'hide unavailable product').catch(() => null);
      if (up && !up.error) hidden++;
    } catch (_) {}
  }
  for (const r of archiveRows) {
    const img = String(r.image_url || '');
    if (!MO_IMAGE.test(img)) continue;
    if (!listedTitles.has(norm(r.title)) && !listedImages.has(img)) continue;
    try {
      const pair = norm(r.title) + '|' + img;
      if (catalogPairs.has(pair)) {
        await withTimeout(sb.from('products').delete().eq('id', r.id), 20000, 'stale archive copy delete').catch(() => {});
        cleaned++;
      } else {
        const up = await withTimeout(sb.from('products').update({ store_id: store.id }).eq('id', r.id), 20000, 'restore product').catch(() => null);
        if (up && !up.error) { restored++; catalogPairs.add(pair); }
      }
    } catch (_) {}
  }
  log.info(`Stock sync: ${hidden} unavailable mohasagor product(s) hidden, ${restored} back-in-stock product(s) restored, ${cleaned} stale archive copy(ies) removed.`);
}

/** Step 2: import the CSV into the store. */
async function importCsv(csvPath) {
  const text = fs.readFileSync(csvPath, 'utf8');
  const rows = csvToRows(text);
  if (!rows.length) { log.err('No usable rows found in ' + csvPath); return; }
  log.info(`CSV has ${rows.length} product row(s) — markup +${MARKUP}% — DRY_RUN=${DRY_RUN}`);

  const sb = makeClient();
  const { data: store } = await withTimeout(sb.from('stores').select('id, slug, store_name').eq('slug', STORE_SLUG).maybeSingle(), 20000, 'store lookup');
  if (!store) { log.err(`Store "${STORE_SLUG}" not found.`); return; }
  log.info(`Importing into store: ${store.slug} (${store.store_name})`);

  /* r204: probe whether the optional `category` column exists BEFORE anything
     else — the preload below selects it, and when the column is missing the
     whole preload failed silently (empty map) which made every run insert
     duplicates of products it had already imported. */
  let useCategory = true;
  try {
    const { error: catProbe } = await withTimeout(sb.from('products').select('category').limit(1), 20000, 'category probe');
    if (catProbe && /category/i.test(String(catProbe.message || ''))) {
      useCategory = false;
      log.warn('products.category column missing — importing WITHOUT categories (add the column via the README SQL to enable them).');
    }
  } catch (_) { useCategory = true; }

  /* r125: preload existing titles once (instead of one lookup per row) so a
     re-import — sync-run runs this every cycle as mohasagor's refresh — is
     fast and never duplicates. */
  const existing = new Map();
  let from = 0;
  let preloadFailed = false;
  for (;;) {
    const cols = useCategory ? 'id, title, price, image_url, category, description' : 'id, title, price, image_url, description';
    const { data: page, error: perr } = await withTimeout(sb.from('products').select(cols).eq('store_id', store.id).range(from, from + 999), 30000, 'existing products').catch((e) => ({ data: null, error: e }));
    if (perr) { preloadFailed = true; log.warn(`Could not preload existing products (${String(perr.message || perr).slice(0, 120)}) — matching against the store is disabled for this run.`); break; }
    if (!page || !page.length) break;
    for (const p of page) existing.set(norm(p.title), p);
    if (page.length < 1000) break;
    from += 1000;
  }
  if (preloadFailed) log.warn('SAFETY: without the preload the import cannot detect duplicates — ABORTING rather than risk duplicating the catalog. Fix the select error above and re-run.');
  if (preloadFailed) return;

  /* r130: a partial import under the old code already stored TRUNCATED
     35-char titles. Match those by prefix: if no exact title hit exists but a
     stored title is a truncated beginning of the corrected one, repair that
     row in place (and drop the extra " (id)" duplicate copies the old run
     left behind in the catalog). */
  const repairableByBase = new Map();
  for (const p of existing.values()) {
    const base = norm(String(p.title || '').replace(/\s*\(\d+\)\s*$/, ''));
    if (base && base.length >= 15) {
      if (!repairableByBase.has(base)) repairableByBase.set(base, []);
      repairableByBase.get(base).push({ id: p.id, title: p.title, base });
    }
  }
  const removeJunkRow = async (id) => {
    try { await withTimeout(sb.from('products').delete().eq('id', id), 20000, 'truncate-dup delete'); return true; } catch (_) { return false; }
  };

  const seen = new Set();
  const pending = [];
  let imported = 0, updated = 0, unchanged = 0, skipped = 0, repairedCount = 0, removed = 0;
  /* r203: CRITICAL FIX — supabase-js RESOLVES with { error } instead of throwing,
     and the old code never checked it: when the products table is missing the
     optional `category` column (added by the README SQL step), EVERY batch
     insert failed with PGRST204/42703 while the log still counted the rows as
     "imported" — nothing was ever written. The column is probed up top (r204)
     and every insert response below is checked for real. */
  let noCategory = !useCategory;
  const flush = async () => {
    if (!pending.length) return;
    const batch = pending.splice(0, pending.length).map((p) => (noCategory && 'category' in p ? (({ category, ...rest }) => rest)(p) : p));
    try {
      const res = await withTimeout(sb.from('products').insert(batch), 30000, 'product batch insert');
      if (res && res.error) throw res.error;
      imported += batch.length;
    } catch (e) {
      const msg = String((e && e.message) || e || '');
      /* the category column vanished / never existed — retry the SAME batch without it */
      if (useCategory && (/category/i.test(msg) || /42703|PGRST204/i.test(msg))) {
        noCategory = true;
        log.warn(`Insert failed on the category column (${msg.slice(0, 120)}) — retrying the batch without categories.`);
        const clean = batch.map((p) => ('category' in p ? (({ category, ...rest }) => rest)(p) : p));
        try {
          const res2 = await withTimeout(sb.from('products').insert(clean), 30000, 'product batch insert (no category)');
          if (res2 && res2.error) throw res2.error;
          imported += clean.length;
          return;
        } catch (_e) { /* fall through to one-by-one below */ }
      }
      log.warn(`Batch insert failed (${msg.slice(0, 120)}) — falling back to one-by-one.`);
      for (const p of batch) {
        const okIns = await withTimeout(sb.from('products').insert([p]), 20000, 'product insert')
          .then((r) => !(r && r.error))
          .catch(() => false);
        if (okIns) imported++; else skipped++;
      }
    }
  };
  for (const row of rows) {
    const title = uniqueTitle(String(row.title || '').replace(/\s+/g, ' ').trim(), row.link, seen);
    if (!title) { skipped++; continue; }
    const priceNum = parsePrice(row.price);
    if (!priceNum) { skipped++; continue; }
    const sell = sellPrice(priceNum);
    const image = String(row.image || '').trim();
    if (!image) { skipped++; continue; } // no picture — never import
    /* r125: the portal export has no category column — derive it from the
       product name itself (broad buckets, same as the scraper). */
    /* r205: a CSV category that already names its bucket
       ("Health & Beauty|Day & Night Creams") is used VERBATIM — running it
       through broadCat() again would strip the sub-category off. Only when
       the CSV has no category of its own (mohasagor portal export) do we
       derive one from the title. */
    const csvCat = String(row.category || '').trim();
    let category = csvCat.includes('|') ? csvCat : (broadCat(csvCat) || broadCat(title));
    if (category === 'Women') {
      const ws = womenSubOf(title); /* r133: Borka & Abaya / Saree & Lehenga / Salwar & Kameez */
      if (ws) category = 'Women|' + ws;
    }
    if ((category === 'Men' || category === 'Women') && !category.includes('|')) {
      const ug = undergarmentSubOf(title); /* r136: Men/Women|Undergarments */
      if (ug) category = category + '|' + ug;
    }
    if (!category) category = 'Other'; /* r136: random/unmapped titles go to Other */
    const desc = String(row.description || '').replace(/<img[^>]*>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); /* r136: one image per product — descriptions never carry pictures */
    if (DRY_RUN) {
      log.info(`  WOULD IMPORT: ${title} — supplier ৳${priceNum} → your price ৳${sell}${category ? ` [${category}]` : ''}`);
      imported++;
      continue;
    }
    const newKey = norm(title);
    let hit = existing.get(newKey);
    if (!hit) {
      const matches = [];
      for (let length = newKey.length - 1; length >= 15; length--) {
        const candidates = repairableByBase.get(newKey.slice(0, length));
        if (candidates && candidates.length) { matches.push(...candidates); break; }
      }
      if (matches.length) {
        hit = { id: matches[0].id, price: null, image_url: null, category: null };
        for (const extra of matches.slice(1)) { if (await removeJunkRow(extra.id)) removed++; }
      }
    }
    if (hit) {
      const repaired = hit.price === null; /* r130: prefix-matched a truncated row */
      if (repaired || hit.price !== sell || String(hit.image_url || '') !== image || (category && hit.category !== category)) {
        const patch = { price: sell, image_url: image };
        if (repaired) patch.title = title; /* replace the truncated 35-char name with the full one */
        if (category && useCategory) patch.category = category; /* r203: only when the column exists — otherwise the update fails silently */
        if (desc && !hasEnrichedDescription(hit.description)) patch.description = desc;
        await withTimeout(sb.from('products').update(patch).eq('id', hit.id), 20000, 'product update').catch(() => {});
        if (repaired) { repairedCount++; existing.set(newKey, { id: hit.id, price: sell, image_url: image, category, description: hit.description }); } else updated++;
      } else unchanged++;
    } else {
      const row = { store_id: store.id, title, price: sell, image_url: image, description: desc };
      if (useCategory) row.category = category; /* r203: omit entirely when the column is missing */
      pending.push(row);
      if (pending.length >= 100) await flush();
    }
    if ((imported + updated) % 500 === 0 && imported + updated > 0) log.info(`  … ${imported + updated} done`);
  }
  await flush();

  /* r126: stock sync — hide what mohasagor no longer lists, restore what
     comes back. Skipped on dry runs and guarded against a broken/truncated
     export (an accidentally tiny file must never hide the catalog). */
  if (DRY_RUN) {
    log.info('Stock sync: skipped (DRY RUN — nothing was hidden).');
  } else if (!SYNC_STOCK) {
    log.info('Stock sync: skipped (SYNC_STOCK=false).');
  } else if (rows.length < 50) {
    log.warn(`Stock sync: skipped — only ${rows.length} usable row(s) in this export; too small to judge availability.`);
  } else {
    const domains = new Set();
    for (const r of rows) {
      const m = String(r.image || '').match(/https?:\/\/[^/]*?(mohasagor\.com|banglashoppers\.com)\//i);
      if (m) domains.add(m[1].toLowerCase().replace(/^www\./, ''));
    }
    /* r204: clean up exact duplicates created by the old broken preload (the
       category-probe bug made every run think the store was empty and re-insert
       everything). For each supplier image domain, group the store's rows by
       normalized title; when a title has more than one row, keep the best one
       (longest title wins — full names beat truncated ones; ties broken by id
       for determinism) and move the extras to the archive store. Reversible:
       nothing is ever deleted. */
    for (const d of domains) {
      try {
        const imgRe = new RegExp(String(d).replace(/\./g, '\\.'), 'i');
        const groups = new Map();
        let from = 0;
        for (;;) {
          const { data: page } = await withTimeout(sb.from('products').select('id, title, image_url').eq('store_id', store.id).range(from, from + 999), 30000, 'dedupe read').catch(() => ({ data: null }));
          if (!page || !page.length) break;
          for (const p of page) {
            if (!imgRe.test(String(p.image_url || ''))) continue;
            const titleKey = norm(p.title);
            const imageKey = String(p.image_url || '').trim();
            if (!titleKey || !imageKey) continue;
            const k = titleKey + '|' + imageKey;
            if (!groups.has(k)) groups.set(k, []);
            groups.get(k).push(p);
          }
          if (page.length < 1000) break;
          from += 1000;
        }
        const { data: archive } = await withTimeout(sb.from('stores').select('id').eq('slug', STORE_SLUG + '-archive').maybeSingle(), 20000, 'archive lookup').catch(() => ({ data: null }));
        if (!archive || archive.id === store.id) { log.warn('Dedupe: no archive store — skipping.'); continue; }
        let dupes = 0;
        for (const [k, list] of groups) {
          if (list.length < 2) continue;
          const keep = list.slice().sort((a, b) => (String(b.title || '').length - String(a.title || '').length) || String(a.id).localeCompare(String(b.id)))[0];
          for (const p of list) {
            if (p.id === keep.id) continue;
            await withTimeout(sb.from('products').update({ store_id: archive.id }).eq('id', p.id), 20000, 'archive duplicate').catch(() => {});
            dupes++;
          }
        }
        if (dupes) log.info(`Dedupe (${d}): ${dupes} duplicate row(s) moved to the archive store.`);
      } catch (_) {}
    }

    for (const d of domains) {
      log.info(`Stock sync for ${d} items…`);
      await syncMohasagorStock(sb, store, rows, new RegExp(String(d).replace(/\./g, '\\.'), 'i'));
    }
  }

  log.info(`DONE: ${imported} new, ${updated} updated, ${unchanged} unchanged, ${skipped} skipped${repairedCount || removed ? `, ${repairedCount} truncated title(s) repaired, ${removed} duplicate junk row(s) removed` : ''}${DRY_RUN ? ' (DRY RUN — nothing was written; put DRY_RUN=false in bot/.env to import for real)' : ''}`);
}

(async () => {
  try {
    let csvPath = process.argv[2];
    if (csvPath && !fs.existsSync(csvPath)) { log.err(`File not found: ${csvPath}`); process.exit(1); }
    if (!csvPath) {
      csvPath = await downloadCsvFromPortal();
      if (!csvPath) {
        log.warn('FALLBACK: in YOUR browser open the portal, click Export/Download, then run:');
        log.warn(`  npm run import-csv -- "<path to the downloaded .csv file>"`);
        process.exit(2);
      }
    }
    await importCsv(csvPath);
    process.exit(0);
  } catch (e) {
    log.err('import-csv failed:', e && e.message);
    process.exit(1);
  }
})();
