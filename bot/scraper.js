/**
 * scraper.js — imports supplier products into your Dokkanio products table.
 *
 *  1. Reads SCRAPE_URLS from .env (comma-separated supplier catalog URLs).
 *     TIP: just put the supplier homepage (e.g. https://mohasagor.com) — the
 *     scraper then AUTOMATICALLY discovers every category linked on it and
 *     crawls each category (page 1..N) too.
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
const azanApi = require('./azan-api');
const fs = require('fs');
const path = require('path');

const DRY_RUN = String(process.env.DRY_RUN || 'true').toLowerCase() !== 'false';
const STORE_SLUG = process.env.STORE_SLUG || '';
const URLS = String(process.env.SCRAPE_URLS || '').split(',').map((s) => s.trim()).filter(Boolean);
const MARKUP = Number(process.env.PRICE_MARKUP_PERCENT === undefined ? 10 : process.env.PRICE_MARKUP_PERCENT);
const MAX_PER_URL = Number(process.env.MAX_PRODUCTS_PER_URL || 200);
const SCRAPE_CATEGORIES = String(process.env.SCRAPE_CATEGORIES || 'true').toLowerCase() !== 'false';
const MAX_CATEGORIES = Number(process.env.MAX_CATEGORIES || 60);
const MAX_PAGES = Number(process.env.MAX_PAGES_PER_CATEGORY || 5);
const MAX_TOTAL = Number(process.env.MAX_PRODUCTS_TOTAL || 2000);

// Generic button/label texts that are NOT products — never import them.
const JUNK_RE = /^(order now|buy now|add to cart|shop now|view more|see more|read more|learn more|product images|order|cart|checkout|home|login|register|sign in|search|more info|details|hot|new|sale|sold out|in stock)$/i;
const isJunkTitle = (t) => JUNK_RE.test(String(t || '').trim());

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

/** Clean a product title: strip leaked prices, "Sold 1417" counts and trailing junk */
function cleanTitle(t) {
  let s = String(t || '');
  s = s.replace(/\bSold\b[\s\S]*$/i, ' ');
  s = s.replace(/\bsold\s*[\d০-৯,]+/gi, ' ');
  const pm = s.match(/(?:৳|\bTk\b|\bTK\b|\bটাকা\b)/);
  if (pm) s = s.slice(0, pm.index);
  s = s.replace(/[\d.,]+\s*$/, ' ');          // trailing "441.00"
  s = s.replace(/[-–—.·|:]+\s*$/, ' ');       // trailing separators
  return s.replace(/\s+/g, ' ').trim();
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
    const bn = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
    const toEn = (s) => String(s).replace(/[০-৯]/g, (d) => bn[d] || d);
    // fresh regex each call (a /g regex keeps lastIndex between .test calls)
    const mkRe = () => /(?:৳|Tk|TK|টাকা)\s*[\d,০-৯]+(?:\.\d+)?|[\d,০-৯]+(?:\.\d+)?\s*(?:Tk\b|TK\b|টাকা)/g;
    const hasPrice = (txt) => mkRe().test(toEn(txt));
    for (const a of Array.from(document.querySelectorAll('a[href]'))) {
      const href = a.href || '';
      if (!href || seen.has(href)) continue;
      if (!/product/i.test(href) || /checkout|cart|login|register|category|search/i.test(href)) continue;
      seen.add(href);
      const img = a.querySelector('img');
      // Some sites truncate the image alt-text ("...Wireless Bl") — prefer the
      // LONGER of (alt, link text) so titles don't come out cut mid-word.
      const altT = (img && (img.alt || '').trim()) || '';
      const txtT = (a.textContent || '').trim().replace(/\s+/g, ' ');
      const rawTitle = txtT.length > altT.length ? txtT : altT;
      // Find the product's OWN card: the CLOSEST ancestor that contains BOTH
      // an image AND a price. Staying inside one product's card stops every
      // product from inheriting the FIRST product's price when many cards
      // share a big wrapper element.
      let card = null;
      let scope = a.parentElement;
      for (let i = 0; i < 6 && scope; i++) {
        if (scope.querySelector('img') && hasPrice(scope.innerText || '')) { card = scope; break; }
        scope = scope.parentElement;
      }
      // collect price candidates inside the card (or walk up from the link as fallback)
      const priceCands = [];
      let sc = card || a;
      const maxSteps = card ? 2 : 4;
      for (let i = 0; i < maxSteps && sc; i++) {
        if (i > 0) sc = sc.parentElement;
        if (!sc) break;
        const txt = toEn(sc.innerText || '');
        let m;
        const re = mkRe();
        while ((m = re.exec(txt))) priceCands.push(m[0]);
        if (priceCands.length) break;
      }
      const imgSrc = img ? (img.currentSrc || img.src || img.getAttribute('data-src') || img.getAttribute('srcset') || '') : '';
      out.push({ title: rawTitle, price: priceCands[0] || '', image: String(imgSrc).split(' ')[0], link: href });
    }
    return out;
  });
  return items
    .map((i) => ({ ...i, title: cleanTitle(i.title) }))
    .filter((i) => i.title && i.title.length > 3 && i.price);
}

/** Collect links on the current page whose href matches a regex source string. */
async function collectLinks(page, regexSource) {
  try {
    return await page.evaluate((pattern) => {
      const re = new RegExp(pattern, 'i');
      const out = [];
      for (const a of Array.from(document.querySelectorAll('a[href]'))) {
        const h = a.href || '';
        if (h && re.test(h) && out.indexOf(h) === -1) out.push(h);
      }
      return out;
    }, regexSource);
  } catch (_) { return []; }
}

(async () => {
  if (!URLS.length) { log.warn('SCRAPE_URLS is empty — add catalog URLs to bot/.env (see .env.example).'); process.exit(1); }
  const sb = makeClient();
  const { data: store, error } = await sb.from('stores').select('id, slug, store_name').eq('slug', STORE_SLUG).maybeSingle();
  if (error || !store) { log.err(`Store slug "${STORE_SLUG}" not found. Run npm run check-db to list your stores, then set STORE_SLUG in bot/.env.`); process.exit(1); }
  log.info(`Importing into store: ${store.slug} (${store.store_name}) — markup +${MARKUP}% — DRY_RUN=${DRY_RUN}`);

  // ---- Pass 1: discover category pages from the seed URL(s) ----
  let targets = [];
  const seenTargets = new Set();
  const pushTarget = (t) => { if (t && !seenTargets.has(t)) { seenTargets.add(t); targets.push(t); } };
  URLS.forEach(pushTarget);

  if (SCRAPE_CATEGORIES) {
    for (const seed of URLS) {
      const supplierId = detectSupplier(seed);
      if (!supplierId) continue;
      // Azan with API keys never needs the browser — imported via API below.
      if (supplierId === 'azan-wholesale' && azanApi.configured()) continue;
      let context;
      try {
        context = await launch(supplierId, { headless: true });
        const page = await context.newPage();
        await page.goto(seed, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForTimeout(2000);
        const cats = await collectLinks(page, 'categor|collection|shop|cat=');
        for (const c of cats.slice(0, MAX_CATEGORIES)) pushTarget(c);
        log.info(`[${supplierId}] ${seed}: found ${cats.length} category link(s) — will crawl up to ${Math.min(cats.length, MAX_CATEGORIES)}`);
        if (!cats.length) log.warn(`[${supplierId}] no /category/ links found on ${seed} — this supplier names category URLs differently. Paste 2-3 category URLs into SCRAPE_URLS (comma-separated) and their pattern will be crawled.`);
        await page.close().catch(() => {});
      } catch (e) {
        log.warn(`[${supplierId}] category discovery failed for ${seed}: ${e && e.message}`);
      } finally {
        if (context) await context.close().catch(() => {});
      }
    }
    log.info(`Total pages to crawl: ${targets.length}`);
  }

  // ---- Pass 2: scrape every target page (with pagination) ----
  let imported = 0, updated = 0, skipped = 0;
  const touchedIds = []; // product ids written this run (for the no-bundles setting)
  const seenTitles = new Set();
  const norm = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();

  async function upsertRows(rows) {
    for (const row of rows) {
      if (imported + updated >= MAX_TOTAL) return;
      const title = String(row.title || '').trim();
      if (!title || isJunkTitle(title)) { skipped++; continue; }
      const key = norm(title);
      if (seenTitles.has(key)) continue;
      seenTitles.add(key);
      const priceNum = parsePrice(row.price);
      const sell = sellPrice(priceNum);
      const image = String(row.image || '');
      if (!image) { skipped++; continue; } // no picture — never import
      log.info(`  ${DRY_RUN ? 'WOULD IMPORT' : 'import'}: ${title} — supplier ৳${priceNum} → your price ৳${sell}`);
      if (DRY_RUN) { imported++; continue; }
      const { data: existing } = await sb.from('products').select('id').eq('store_id', store.id).eq('title', title).maybeSingle();
      if (existing) {
        const patch = { price: sell, image_url: image };
        if (row.description) patch.description = row.description;
        await sb.from('products').update(patch).eq('id', existing.id);
        touchedIds.push(existing.id);
        updated++;
      } else {
        const ins = await sb.from('products').insert([{ store_id: store.id, title, price: sell, image_url: image, description: row.description || '' }]).select('id');
        if (ins.data && ins.data[0] && ins.data[0].id) touchedIds.push(ins.data[0].id);
        imported++;
      }
    }
  }

  // ---- Azan Wholesale via the official reseller API (no browser needed) ----
  const hasAzanSeed = URLS.some((u) => detectSupplier(u) === 'azan-wholesale');
  if (hasAzanSeed && azanApi.configured()) {
    log.info('[azan-wholesale] API keys found — importing ALL Azan products straight from the official reseller API (every category at once, no clicking)...');
    try {
      const items = await azanApi.fetchProducts({ maxProducts: MAX_TOTAL });
      log.info(`[azan-wholesale] API returned ${items.length} product(s) — applying +${MARKUP}% markup`);
      const rows = items.map((p) => ({ title: p.title, price: p.price, image: p.image, description: p.description }));
      await upsertRows(rows);
    } catch (e) {
      log.err('[azan-wholesale] API import failed:', e && e.message);
    }
  } else if (hasAzanSeed) {
    log.warn('[azan-wholesale] no AZAN_APP_ID / AZAN_SECRET_KEY in bot/.env — Azan BLOCKS automated browsers, so scraping its website usually fails.');
    log.warn('[azan-wholesale] FIX: Azan gives resellers an official API. Get your App-ID + Secret-Key from the Azan reseller admin portal (API section) and add them to bot/.env — then ALL Azan products import in one go with zero clicking.');
  }

  outer:
  for (const target of targets) {
    const supplierId = detectSupplier(target);
    if (!supplierId) { log.warn(`unknown supplier for ${target} — skipping`); continue; }
    if (supplierId === 'azan-wholesale' && azanApi.configured()) { log.info(`[azan-wholesale] ${target}: already imported via the API — skipping the browser crawl`); continue; }
    const sel = JSON.parse(fs.readFileSync(path.join(__dirname, 'selectors', `${supplierId}.json`), 'utf8'));
    const sc = sel.scraping || {};
    let context;
    try {
      context = await launch(supplierId, { headless: true });
      const page = await context.newPage();
      for (let p = 1; p <= MAX_PAGES; p++) {
        const pageUrl = p === 1 ? target : target + (target.includes('?') ? '&' : '?') + 'page=' + p;
        await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForTimeout(2000);

        let rows = [];
        if (sc.cards && sc.title && sc.price) {
          const cards = await page.locator(sc.cards).all();
          if (p === 1) log.info(`[${supplierId}] ${target}: ${cards.length} product card(s) (recorded selectors)`);
          for (const card of cards) {
            let title = '', price = '', image = '', link = '';
            try { title = ((await card.locator(sc.title).first().textContent()) || '').trim(); } catch (_) {}
            try { price = ((await card.locator(sc.price).first().textContent()) || '').trim(); } catch (_) {}
            try { image = sc.image ? ((await card.locator(sc.image).first().getAttribute('src')) || '') : ''; } catch (_) {}
            try { link = sc.link ? ((await card.locator(sc.link).first().getAttribute('href')) || '') : ''; } catch (_) {}
            rows.push({ title, price, image, link });
          }
        } else {
          rows = await smartScrape(page, pageUrl);
          rows = rows.slice(0, MAX_PER_URL);
          if (p === 1) {
            log.info(`[${supplierId}] ${target}: ${rows.length} product(s) (SMART mode)`);
            // Diagnostic: if most products share ONE price, the page's cards
            // are probably structured unusually — flag it instead of silently
            // importing wrong prices.
            const counts = {};
            for (const r of rows) counts[r.price] = (counts[r.price] || 0) + 1;
            const top = Object.entries(counts).sort((x, y) => y[1] - x[1])[0];
            if (rows.length >= 4 && top && top[1] >= Math.ceil(rows.length * 0.6)) {
              log.warn(`[${supplierId}] WARNING: ${top[1]}/${rows.length} products show the same price (${top[0]}) — prices on this page may be misread. Check a few on the supplier site before trusting them.`);
            }
          }
        }

        const before = imported + updated;
        await upsertRows(rows);
        const fresh = imported + updated - before;
        if (p > 1 && fresh === 0) break; // no page-N content -> stop paginating
        if (imported + updated >= MAX_TOTAL) { log.warn(`Reached MAX_PRODUCTS_TOTAL=${MAX_TOTAL} — stopping.`); break outer; }
      }
      await page.close().catch(() => {});
    } catch (e) {
      log.err(`[${supplierId}] scrape failed for ${target}:`, e && e.message);
    } finally {
      if (context) await context.close().catch(() => {});
    }
  }
  // ---- Imported products: turn OFF bundle discount tiers (variations untouched) ----
  // The website hides bundles for a product when store meta says
  // product_options[id].bundles = 'off'. Store meta lives inside the store's
  // custom_css as a /*DK_META:{...}"*/ JSON blob — update just that blob.
  if (touchedIds.length) {
    if (DRY_RUN) {
      log.info(`Bundles: would turn OFF bundle discount tiers for ${touchedIds.length} product(s) (variations stay).`);
    } else {
      try {
        const { data: fresh } = await sb.from('stores').select('custom_css').eq('id', store.id).maybeSingle();
        const raw = String((fresh && fresh.custom_css) || '');
        const m = raw.match(/\/\*DK_META:([\s\S]*?)\*\//);
        let meta = {};
        if (m) { try { meta = JSON.parse(m[1]) || {}; } catch (_) { meta = {}; } }
        meta.product_options = (meta.product_options && typeof meta.product_options === 'object') ? meta.product_options : {};
        for (const pid of touchedIds) {
          const cur = (meta.product_options[String(pid)] && typeof meta.product_options[String(pid)] === 'object') ? meta.product_options[String(pid)] : {};
          meta.product_options[String(pid)] = Object.assign({}, cur, { bundles: 'off' });
        }
        const cleanCss = m ? raw.replace(m[0], '') : raw;
        const css = '/*DK_META:' + JSON.stringify(meta) + '*/\n' + (cleanCss || '');
        const { error: metaErr } = await sb.from('stores').update({ custom_css: css }).eq('id', store.id);
        if (metaErr) throw metaErr;
        log.info(`Bundles: turned OFF for ${touchedIds.length} product(s) — no fake discount tiers (variations untouched). ✔`);
      } catch (e) {
        log.warn('Could not save the no-bundles setting:', e && e.message);
      }
    }
  }

  log.info(`Done. new=${imported} updated=${updated} skipped=${skipped}${DRY_RUN ? ' (DRY RUN — nothing was written)' : ''}`);
})();
