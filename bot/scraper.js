/**
 * scraper.js — imports supplier products into your Dokkanio products table.
 *
 *  1. Reads SCRAPE_URLS from .env (comma-separated supplier catalog/category URLs).
 *  2. Opens each page with your saved supplier login.
 *  3. Extracts products TWO ways (whichever is available):
 *       a) recorded selectors: scraping.cards / title / price / image / link
 *       b) SMART mode (no recording needed): finds product links, titles,
 *          prices (৳ / Tk, English or Bengali digits) and images automatically.
 *  4. Adds your markup: PRICE_MARKUP_PERCENT (default 10) — supplier price ৳950
 *     becomes ৳1,050 (rounded up to a clean ৳10 step).
 *  5. Upserts into the products table of the store STORE_SLUG — matching an
 *     existing product by title (updates price/image instead of duplicating).
 *
 * DRY_RUN=true (default): prints what it WOULD import, writes nothing.
 */
require('dotenv').config();
const { makeClient } = require('./lib/supabase');
const log = require('./lib/log');
const { launch } = require('./lib/browser');
const suppliers = require('./suppliers/index');
const fs = require('fs');
const path = require('path');

const DRY_RUN = String(process.env.DRY_RUN || 'true').toLowerCase() !== 'false';
const STORE_SLUG = process.env.STORE_SLUG || '';
const URLS = String(process.env.SCRAPE_URLS || '').split(',').map((s) => s.trim()).filter(Boolean);
const MARKUP = Number(process.env.PRICE_MARKUP_PERCENT === undefined ? 10 : process.env.PRICE_MARKUP_PERCENT);
const MAX_PER_URL = Number(process.env.MAX_PRODUCTS_PER_URL || 200);

function detectSupplier(url) {
  if (/mohasagor\.com/.test(url)) return 'mohasagor';
  if (/dropshipping\.com\.bd/.test(url)) return 'dropshipping-combd';
  if (/azanwholesale\.com/.test(url)) return 'azan-wholesale';
  return null;
}

/** ৳১,৯৫০ → 1950 (handles Bengali digits too) */
function parsePrice(txt) {
  if (!txt) return 0;
  const bn = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
  const s = String(txt).replace(/[০-৯]/g, (d) => bn[d] || d).replace(/[^0-9.]/g, '');
  return Math.round(Number(s) || 0);
}

/** supplier price + markup%, rounded UP to a clean ৳10 step (950 -> 1050) */
function sellPrice(supplierPrice) {
  if (!supplierPrice) return 0;
  const raw = supplierPrice * (1 + MARKUP / 100);
  return Math.ceil(raw / 10) * 10;
}

/** SMART mode: no recorded selectors needed. Finds product cards automatically. */
async function smartScrape(page, url) {
  // scroll a few times so lazy-loaded images appear
  for (let i = 0; i < 6; i++) {
    try { await page.mouse.wheel(0, 2500); } catch (_) {}
    await page.waitForTimeout(400);
  }
  const items = await page.evaluate(() => {
    const out = [];
    const seen = new Set();
    const priceRe = /(?:৳|\bTk\b|\bTK\b)\s*[\d,০-৯]+(?:\.\d+)?/;
    for (const a of Array.from(document.querySelectorAll('a[href]'))) {
      const href = a.href || '';
      if (!href || seen.has(href)) continue;
      if (!/product/i.test(href) || /checkout|cart|login|register|category|search/i.test(href)) continue;
      seen.add(href);
      const img = a.querySelector('img');
      let title = (a.textContent || '').trim().replace(/\s+/g, ' ');
      if (!title && img) title = (img.alt || '').trim();
      if (title.length > 140) title = title.slice(0, 140).trim();
      // look for a price near the link (walk up to 4 parent levels)
      let priceTxt = '';
      let scope = a;
      for (let i = 0; i < 4 && scope; i++) {
        scope = scope.parentElement;
        if (!scope) break;
        const m = (scope.innerText || '').match(priceRe);
        if (m) { priceTxt = m[0]; break; }
      }
      const imgSrc = img ? (img.currentSrc || img.src || img.getAttribute('data-src') || img.getAttribute('srcset') || '') : '';
      out.push({ title, price: priceTxt, image: String(imgSrc).split(' ')[0], link: href });
    }
    return out;
  });
  return items.filter((i) => i.title && i.title.length > 3 && i.price);
}

(async () => {
  if (!URLS.length) { log.warn('SCRAPE_URLS is empty — add catalog URLs to bot/.env (see .env.example).'); process.exit(1); }
  const sb = makeClient();
  const { data: store, error } = await sb.from('stores').select('id, slug, store_name').eq('slug', STORE_SLUG).maybeSingle();
  if (error || !store) { log.err(`Store slug "${STORE_SLUG}" not found. Run npm run check-db to list your stores, then set STORE_SLUG in bot/.env.`); process.exit(1); }
  log.info(`Importing into store: ${store.slug} (${store.store_name}) — markup +${MARKUP}% — DRY_RUN=${DRY_RUN}`);

  let imported = 0, updated = 0, skipped = 0;
  for (const url of URLS) {
    const supplierId = detectSupplier(url);
    if (!supplierId) { log.warn(`unknown supplier for ${url} — skipping`); continue; }
    const supplier = suppliers[supplierId];
    const sel = JSON.parse(fs.readFileSync(path.join(__dirname, 'selectors', `${supplierId}.json`), 'utf8'));
    const sc = sel.scraping || {};
    let context;
    try {
      context = await launch(supplierId, { headless: true });
      const page = await context.newPage();
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(2000);

      let rows = [];
      if (sc.cards && sc.title && sc.price) {
        const cards = await page.locator(sc.cards).all();
        log.info(`[${supplierId}] ${url}: ${cards.length} product card(s) (recorded selectors)`);
        for (const card of cards) {
          let title = '', price = '', image = '', link = '';
          try { title = ((await card.locator(sc.title).first().textContent()) || '').trim(); } catch (_) {}
          try { price = ((await card.locator(sc.price).first().textContent()) || '').trim(); } catch (_) {}
          try { image = sc.image ? ((await card.locator(sc.image).first().getAttribute('src')) || '') : ''; } catch (_) {}
          try { link = sc.link ? ((await card.locator(sc.link).first().getAttribute('href')) || '') : ''; } catch (_) {}
          rows.push({ title, price, image, link });
        }
      } else {
        rows = await smartScrape(page, url);
        rows = rows.slice(0, MAX_PER_URL);
        log.info(`[${supplierId}] ${url}: ${rows.length} product(s) found (SMART mode — no recorded selectors needed)`);
      }

      for (const row of rows) {
        const title = String(row.title || '').trim();
        if (!title) { skipped++; continue; }
        const priceNum = parsePrice(row.price);
        const sell = sellPrice(priceNum);
        const image = String(row.image || '');
        log.info(`  ${DRY_RUN ? 'WOULD IMPORT' : 'import'}: ${title} — supplier ৳${priceNum} → your price ৳${sell}`);
        if (DRY_RUN) { imported++; continue; }
        const { data: existing } = await sb.from('products').select('id').eq('store_id', store.id).eq('title', title).maybeSingle();
        if (existing) {
          await sb.from('products').update({ price: sell, image_url: image || undefined }).eq('id', existing.id);
          updated++;
        } else {
          await sb.from('products').insert([{ store_id: store.id, title, price: sell, image_url: image || '', description: '' }]);
          imported++;
        }
      }
      await page.close().catch(() => {});
    } catch (e) {
      log.err(`[${supplierId}] scrape failed for ${url}:`, e && e.message);
    } finally {
      if (context) await context.close().catch(() => {});
    }
  }
  log.info(`Done. new=${imported} updated=${updated} skipped=${skipped}${DRY_RUN ? ' (DRY RUN — nothing was written)' : ''}`);
})();
