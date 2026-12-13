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
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const log = require('./lib/log');
const { makeClient } = require('./lib/supabase');
const { launch } = require('./lib/browser');

const DRY_RUN = String(process.env.DRY_RUN || 'true').toLowerCase() !== 'false';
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

/* r104 broad categories — kept in sync with scraper.js / maybeworking.html */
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
    title: ['title', 'name', 'product', 'productname', 'producttitle', 'item', 'productnamebn', 'productnameenglish'],
    price: ['price', 'regularprice', 'sellingprice', 'saleprice', 'pricebdt', 'cost', 'resellerprice', 'wholesaleprice', 'unitprice', 'discountprice', 'dropshippingprice'],
    image: ['image', 'img', 'photo', 'thumbnail', 'imageurl', 'imgurl', 'picture', 'productimage', 'featuredimage', 'imagelink'],
    category: ['category', 'categories', 'cat', 'categoryname', 'productcategory', 'type', 'group'],
    stock: ['stock', 'qty', 'quantity', 'instock', 'available', 'stockstatus'],
    link: ['link', 'url', 'producturl', 'productlink', 'slug', 'detailslink', 'detailsurl', 'source'],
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
    const title = get('title');
    if (!title) continue;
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

  const seen = new Set();
  let imported = 0, updated = 0, skipped = 0;
  for (const row of rows) {
    const title = String(row.title || '').replace(/\s+/g, ' ').trim();
    if (!title) { skipped++; continue; }
    const key = norm(title);
    if (seen.has(key)) continue;
    seen.add(key);
    const priceNum = parsePrice(row.price);
    if (!priceNum) { skipped++; continue; }
    const sell = sellPrice(priceNum);
    const image = String(row.image || '').trim();
    if (!image) { skipped++; continue; } // no picture — never import
    const category = broadCat(row.category);
    if (DRY_RUN) {
      log.info(`  WOULD IMPORT: ${title} — supplier ৳${priceNum} → your price ৳${sell}${category ? ` [${category}]` : ''}`);
      imported++;
      continue;
    }
    const { data: existing } = await withTimeout(sb.from('products').select('id').eq('store_id', store.id).eq('title', title).maybeSingle(), 20000, 'product lookup').catch(() => ({ data: null }));
    if (existing) {
      const patch = { price: sell, image_url: image };
      if (row.description) patch.description = row.description;
      if (category) patch.category = category;
      await withTimeout(sb.from('products').update(patch).eq('id', existing.id), 20000, 'product update');
      updated++;
    } else {
      await withTimeout(sb.from('products').insert([{ store_id: store.id, title, price: sell, image_url: image, description: row.description || '', category }]), 20000, 'product insert');
      imported++;
    }
    if ((imported + updated) % 200 === 0) log.info(`  … ${imported + updated} done`);
  }
  log.info(`DONE: ${imported} new, ${updated} updated, ${skipped} skipped${DRY_RUN ? ' (DRY RUN — nothing was written; put DRY_RUN=false in bot/.env to import for real)' : ''}`);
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
