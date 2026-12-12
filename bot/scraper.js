/**
 * scraper.js — imports supplier products into your Dokkanio products table.
 *
 *  1. Reads SCRAPE_URLS from .env (comma-separated supplier catalog URLs).
 *  2. Opens each page with your saved supplier login.
 *  3. Extracts title / price / image / link using the selectors
 *     scraping.cards / title / price / image / link in selectors/<id>.json
 *     (record them with Codegen like everything else).
 *  4. Upserts into the products table of the store STORE_SLUG — matching an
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

function detectSupplier(url) {
  if (/mohasagor\.com/.test(url)) return 'mohasagor';
  if (/dropshipping\.com\.bd/.test(url)) return 'dropshipping-combd';
  if (/azanwholesale\.com/.test(url)) return 'azan-wholesale';
  return null;
}

(async () => {
  if (!URLS.length) { log.warn('SCRAPE_URLS is empty — add catalog URLs to bot/.env (see .env.example).'); process.exit(1); }
  const sb = makeClient();
  const { data: store, error } = await sb.from('stores').select('id, slug, store_name').eq('slug', STORE_SLUG).maybeSingle();
  if (error || !store) { log.err(`Store slug "${STORE_SLUG}" not found. Run npm run check-db to list your stores.`); process.exit(1); }
  log.info(`Importing into store: ${store.slug} (${store.store_name}) — DRY_RUN=${DRY_RUN}`);

  let imported = 0, updated = 0, skipped = 0;
  for (const url of URLS) {
    const supplierId = detectSupplier(url);
    if (!supplierId) { log.warn(`unknown supplier for ${url} — skipping`); continue; }
    const supplier = suppliers[supplierId];
    const sel = JSON.parse(fs.readFileSync(path.join(__dirname, 'selectors', `${supplierId}.json`), 'utf8'));
    const sc = sel.scraping || {};
    if (!sc.cards || !sc.title || !sc.price) {
      log.warn(`[${supplierId}] scraping selectors not recorded yet (cards/title/price) — run codegen on ${url} and fill "scraping" in bot/selectors/${supplierId}.json`);
      skipped++;
      continue;
    }
    let context;
    try {
      context = await launch(supplierId, { headless: true });
      const page = await context.newPage();
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(2000);
      const cards = await page.locator(sc.cards).all();
      log.info(`[${supplierId}] ${url}: ${cards.length} product card(s)`);
      for (const card of cards) {
        let title = '', price = '', image = '', link = '';
        try { title = ((await card.locator(sc.title).first().textContent()) || '').trim(); } catch (_) {}
        try { price = ((await card.locator(sc.price).first().textContent()) || '').trim(); } catch (_) {}
        try { image = sc.image ? ((await card.locator(sc.image).first().getAttribute('src')) || '') : ''; } catch (_) {}
        try { link = sc.link ? ((await card.locator(sc.link).first().getAttribute('href')) || '') : ''; } catch (_) {}
        if (!title) { skipped++; continue; }
        const priceNum = Math.round(Number(String(price).replace(/[^0-9.]/g, '')) || 0);
        log.info(`  ${DRY_RUN ? 'WOULD IMPORT' : 'import'}: ${title} — ৳${priceNum}${link ? ' (' + link + ')' : ''}`);
        if (DRY_RUN) { imported++; continue; }
        const { data: existing } = await sb.from('products').select('id').eq('store_id', store.id).eq('title', title).maybeSingle();
        if (existing) {
          await sb.from('products').update({ price: priceNum, image_url: image || undefined }).eq('id', existing.id);
          updated++;
        } else {
          await sb.from('products').insert([{ store_id: store.id, title, price: priceNum, image_url: image || '', description: '' }]);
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
