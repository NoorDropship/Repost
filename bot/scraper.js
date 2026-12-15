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
const MAX_CATEGORIES = Number(process.env.MAX_CATEGORIES || 400);
/* r113: 10 pages (~500 products) can never cover a multi-thousand-product
   catalog like mohasagor's portal — and since each run restarts at page 1,
   dedupe meant later pages were NEVER reached. Raising the ceiling is safe:
   pagination still stops as soon as a page yields 0 new products. */
const MAX_PAGES = Number(process.env.MAX_PAGES_PER_CATEGORY || 200);
/* r124: banglashoppers alone lists well over 5,000 products (Makeup has 1,500,
   and it is only one of ~250 categories). updated rows also count toward this
   cap, so a 5,000 ceiling made every run after the first spend its whole
   budget refreshing the same first categories and never reach the tail. */
const MAX_TOTAL = Number(process.env.MAX_PRODUCTS_TOTAL || 15000);
/* r123: soft per-run time budget (minutes). sync-run hands each scraper the
   minutes LEFT in the GitHub Actions job, so a run always finishes cleanly
   before the workflow's hard 90-minute timeout — which used to kill runs
   mid-crawl (every recent sync ended "cancelled" at exactly ~90 min).
   0 = no budget (local runs behave exactly as before). */
const RUN_BUDGET_MIN = Number(process.env.MAX_RUN_MINUTES || 0);
const RUN_T0 = Date.now();
const budgetLeft = () => !RUN_BUDGET_MIN || (Date.now() - RUN_T0) < RUN_BUDGET_MIN * 60000;

/**
 * Find the store to import into. If the slug does not exist yet (e.g. the
 * shared "catalog" store the platform Supplier Catalog reads from), create it
 * automatically so the user never has to touch the Supabase dashboard.
 * Falls back to the configured slug with a warning if creation fails.
 */
async function ensureStore(sb, slug) {
  const { data: found, error } = await withTimeout(sb.from('stores').select('id, slug, store_name').eq('slug', slug).maybeSingle(), 20000, 'store lookup').catch(() => ({ data: null, error: { message: 'store lookup timed out' } }));
  if (!error && found) return found;
  // missing -> try to create it (needs an owner_id: use an admin account)
  let ownerId = null;
  try {
    const { data: list, error: lerr } = await sb.auth.admin.listUsers();
    if (!lerr && list && list.users && list.users.length) {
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
    log.warn(`Could not create store "${slug}": ${cerr && cerr.message}`);
  } else {
    log.warn('Could not find any user to own the new store (auth admin list failed).');
  }
  return null;
}

// Generic button/label texts that are NOT products — never import them.
const JUNK_RE = /^(order now|buy now|add to cart|shop now|view more|see more|read more|learn more|product images|order|cart|checkout|home|login|register|sign in|search|more info|details|hot|new|sale|sold out|in stock)$/i;
const isJunkTitle = (t) => JUNK_RE.test(String(t || '').trim());

function detectSupplier(url) {
  if (/mohasagor\.com/.test(url)) return 'mohasagor';
  if (/(^|\/\/|\.)(?:www\.)?dropshipping\.com\.bd(?=[:/?#]|$)/.test(url)) return 'dropshipping-combd';
  if (/azanwholesale\.com/.test(url)) return 'azan-wholesale';
  if (/(^|\/\/|\.)banglashoppers\.com/.test(url)) return 'banglashoppers';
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

/**
 * Turn stylized "fancy font" characters back to normal letters/digits.
 * Some suppliers write titles in mathematical bold/script unicode
 * (\u{1D400}-\u{1D7FF}) which looks broken everywhere — normalize to A-Z/a-z/0-9.
 */
function normalizeFancy(s) {
  let out = '';
  for (const ch of String(s || '')) {
    const cp = ch.codePointAt(0);
    if (cp === 0x210E) { out += 'h'; continue; } // italic h lives outside the block
    if (cp >= 0x1D7CE && cp <= 0x1D7FF) { out += String((cp - 0x1D7CE) % 10); continue; } // styled digits
    if (cp >= 0x1D400 && cp <= 0x1D7FF) {
      const pos = (cp - 0x1D400) % 52;
      out += pos < 26 ? String.fromCharCode(65 + pos) : String.fromCharCode(97 + pos - 26);
      continue;
    }
    out += ch;
  }
  return out;
}

/* r131: banglashoppers embeds rating/discount snippets INSIDE the product link
   text ("13% OFF (Reviews) 0 0.0/5 Rated 0.0 out of 5 from 0 reviews") — strip
   them so titles are just the product name. Also used to clean rows already in
   the DB (titleJunk) without touching prices that are part of real names. */
function titleJunk(s) {
  let t = String(s || '');
  /* r132: junk arrives in mixed orders ("13% OFF (Reviews) 0 0.0/5 Rated 0.0
     out of 5 from 0 reviews") — cutting at the FIRST marker is more reliable
     than stripping each pattern. Markers always carry a digit (or a paren),
     so real names like "Top Rated Sunscreen" survive untouched. */
  const cut = t.search(/(?:\d+\s*%\s*off|\(reviews?\b|\d(?:\.\d+)?\s*\/\s*5\b|\bout of 5\b|\brated\s+\d)/i);
  if (cut > 0) t = t.slice(0, cut);
  return t
    .replace(/rated\s+\d+(?:\.\d+)?\s+out\s+of\s+5(?:\s+from\s+\d+\s+reviews?)?/gi, ' ')
    .replace(/\d+(?:\.\d+)?\s*\/\s*5/g, ' ')
    .replace(/\(reviews?\)\s*[:\-]?\s*\d*/gi, ' ')
    .replace(/\d+\s*%\s*off/gi, ' ')
    .replace(/[-\u2013\u2014.\u00b7|:,]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/* r133: WOMEN SUB-CATEGORIES — a plain "Women" row is refined by its title
   into Borka & Abaya / Saree & Lehenga / Salwar & Kameez so the Women bucket
   gets useful second dropdowns. Returns '' when the title names none of them. */
function womenSubOf(s) {
  const t = String(s || '').toLowerCase();
  const has = (...ws) => ws.some((w) => t.includes(w));
  if (has('borka', 'burka', 'boorka', 'abaya', 'hijab', 'niqab', 'বোরকা', 'বুরকা', 'হিজাব')) return 'Borka & Abaya';
  if (has('saree', 'sari', 'lehenga', 'শাড়ি', 'লেহেঙ্গা')) return 'Saree & Lehenga';
  if (has('salwar', 'kameez', 'three piece', '3 piece', 'সালোয়ার', 'কামিজ', 'থ্রি পিস')) return 'Salwar & Kameez';
  return '';
}

/* r136: MEN/WOMEN UNDERGARMENTS sub-category — underwear, bras, lingerie etc. */
function undergarmentSubOf(s) {
  return /\b(underwear|undergarments?|innerwear|panty|panties|lingerie|boxers?|briefs|trunks|thongs?|bikini|stockings|bras?|vest pack|sleepwear|nightwear)\b/i.test(String(s || '')) ? 'Undergarments' : '';
}

/** Clean a product title: strip leaked prices, "Sold 1417" counts and trailing junk */
function cleanTitle(t) {
  let s = titleJunk(normalizeFancy(t));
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
      /* r123: accept Magento-style product URLs too — banglashoppers product
         links are flat /product-name.html with NO "product" in the path, so the
         old /product/i requirement found 1 product per page on that site.
         Category/menu links still fail the card+price check below, so listings
         stay clean. */
      if ((!/product/i.test(href) && !/\.html?(\?|#|$)/i.test(href)) || /checkout|cart|login|register|category|search|customer|wishlist|account|contact|cdn-cgi/i.test(href)) continue;
      seen.add(href);
      const img = a.querySelector('img');
      // Some sites truncate the image alt-text ("...Wireless Bl") — prefer the
      // LONGER of (alt, link text) so titles don't come out cut mid-word.
      const altT = (img && (img.alt || '').trim()) || '';
      const txtT = (a.textContent || '').trim().replace(/\s+/g, ' ');
      let rawTitle = txtT.length > altT.length ? txtT : altT;
      /* r131: banglashoppers cuts BOTH the image alt and the link text at
         ~35 chars, so "the longer of the two" is still truncated. The product
         URL slug (/product/<slug>, /<slug>.html) carries the full name —
         prefer it when it is at least as long, or the card text was clearly
         cut mid-name. */
      let slugT = '';
      const psm = href.match(/\/product\/([^/?#]+)/i);
      const hsm = psm ? null : href.match(/\/([^/?#]+)\.html?(?:[?#]|$)/i);
      const sm = psm || hsm;
      if (sm) {
        let slug = sm[1];
        try { slug = decodeURIComponent(slug); } catch (_) {}
        if (psm) slug = slug.replace(/-\d+$/, '');
        slugT = slug.replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
      }
      if (slugT) {
        slugT = slugT.replace(/(^|\s)([a-z])/g, (_, p, c) => p + c.toUpperCase());
        for (const w of rawTitle.split(/\s+/)) {
          if (w.length >= 2 && /^[A-Z0-9&.]+$/.test(w) && slugT.toLowerCase().indexOf(w.toLowerCase()) >= 0) {
            const esc = w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            slugT = slugT.replace(new RegExp('\\b' + esc + '\\b', 'i'), w);
          }
        }
        if (slugT.length >= rawTitle.length || rawTitle.length >= 34) rawTitle = slugT;
      }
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
    /* r114: TABLE/LISTING fallback — supplier portals (like mohasagor's logged-in
       /dropshipper/products/show/all) list products as table rows (thumbnail +
       name + price + status) where the product name is NOT a link, so the
       link-based pass above finds nothing. When no links produced items, read
       rows instead: a row qualifies when its text contains a price; the title
       is the image alt or the longest price-free text line in the row. */
    if (!out.length) {
      const seenT = new Set();
      for (const row of Array.from(document.querySelectorAll('tr, .product-row, [role="row"]'))) {
        const txt = toEn(row.innerText || '');
        if (!txt || txt.length > 500) continue;
        const re = mkRe();
        const prices = [];
        let m2;
        while ((m2 = re.exec(txt))) prices.push(m2[0]);
        if (!prices.length) continue; /* header / section rows carry no price */
        const img = row.querySelector('img');
        const imgSrc = img ? (img.currentSrc || img.src || img.getAttribute('data-src') || img.getAttribute('srcset') || '') : '';
        let title = ((img && img.alt) || '').trim();
        if (!title || title.length < 4) {
          const parts = txt.split(/\n+|\s{2,}/).map((s) => s.trim()).filter(Boolean);
          parts.sort((x, y) => y.length - x.length);
          title = parts.find((p) => !hasPrice(p) && p.length > 3) || '';
        }
        if (title && title.length > 3 && !seenT.has(title)) {
          seenT.add(title);
          const link = row.querySelector('a[href]');
          out.push({ title, price: prices[0], image: String(imgSrc).split(' ')[0], link: (link && link.href) || '' });
        }
      }
    }
    return out;
  });
  return items
    .map((i) => ({ ...i, title: cleanTitle(i.title) }))
    .filter((i) => i.title && i.title.length > 3 && i.price);
}

/**
 * Category label for a crawled page. Prefer the URL (…/product-category/shirts/
 * -> "Shirts") — anchor texts often contain leftover product-card text
 * ("… 441.00 TK · Sold 2258"). Falls back to the anchor text only when it is
 * clean (no prices / not too long).
 */
function catLabelFromUrl(url, anchorText) {
  let label = '';
  try {
    const u = new URL(url);
    const segs = u.pathname.split('/').filter(Boolean);
    for (let i = segs.length - 1; i >= 0; i--) {
      const s = decodeURIComponent(segs[i]);
      if (/^\d+$/.test(s)) continue; // skip numeric segments
      label = s;
      break;
    }
    if (!label && u.searchParams) {
      for (const [k, v] of u.searchParams) {
        if (/cat|categor|type|filter/i.test(k) && v && !/^\d+$/.test(v)) { label = v; break; }
      }
    }
  } catch (_) {}
  label = normalizeFancy(String(label || '').replace(/[-_+]+/g, ' ').trim()).slice(0, 60);
  if (!label || /[\u09f3]|\btk\b|\bsold\b|\d{2,}/i.test(label)) {
    const t = normalizeFancy(String(anchorText || '').trim().replace(/\s+/g, ' '));
    label = (t && !/[\u09f3]|\btk\b|\bsold\b|\d{2,}/i.test(t) && t.length <= 60) ? t : '';
  }
  if (!label) return '';
  return label.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 60);
}

/**
 * Collect links on the current page whose href matches a regex source string.
 * Returns [{ href, text }] pairs so every crawled page gets a CATEGORY label
 * (the link text, e.g. "Bluetooth & Gadgets").
 */
async function collectLinks(page, regexSource) {
  try {
    return await page.evaluate((pattern) => {
      const re = new RegExp(pattern, 'i');
      const out = [];
      const seen = {};
      for (const a of Array.from(document.querySelectorAll('a[href]'))) {
        const h = a.href || '';
        if (!h || seen[h]) continue;
        if (!/^https?:/i.test(h)) continue; /* r123: mailto:/tel: links are never categories or products */
        /* r123: match against PATH+QUERY only — on banglashoppers.com the DOMAIN
           itself contains "shop" (banglaSHOPpers), so testing the full href made
           every one of the 268 links on the page look like a category. */
        let pq = h;
        try { const pu = new URL(h); pq = pu.pathname + pu.search; } catch (_) {}
        if (!re.test(pq)) continue;
        seen[h] = 1;
        const t = String(a.innerText || a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60);
        out.push({ href: h, text: t });
      }
      return out;
    }, regexSource);
  } catch (_) { return []; }
}

/* r105: does this URL look like a single PRODUCT page (not a category listing)?
   Root cause of the "only ~217 products, no categories" bug: on mohasagor every
   product URL contains the word "shop" (/shop/<store>/product/<slug>-<id>?o=1),
   so the old 'categor|collection|shop|cat=' detector matched thousands of product
   pages as "categories" — each one shows the same ~26 related products, which
   dedupe down to a tiny catalog with no category labels. */
/* r109: never hang silently. Playwright's page.evaluate has NO timeout — one
   page with runaway JavaScript could freeze the whole run forever (this exact
   freeze happened on mohasagor). Every risky browser call gets a deadline: if
   it does not answer in time, the run logs it and moves on. */
function withTimeout(promise, ms, label) {
  let timer;
  const deadline = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`${label} timed out after ${ms}ms`)), ms); });
  return Promise.race([Promise.resolve(promise), deadline]).finally(() => clearTimeout(timer));
}

/* r123: account/system URLs are never categories and never products. On
   banglashoppers every href is ABSOLUTE, so junk like
   https://www.banglashoppers.com/customer/account/login and even mailto:/tel:
   links used to be queued as "categories" and clicked one by one (0 products
   each, ~15s per click — tens of minutes wasted per run). */
function isJunkUrl(u) {
  try {
    const p = new URL(u);
    if (!/^https?:$/.test(p.protocol)) return true; /* mailto:, tel:, javascript: */
    if (/cdn-cgi/i.test(p.pathname + p.search)) return true; /* cloudflare beacon */
    if (/^\/(customer|wishlist|checkout|cart|search|contact|login|register|account|sendfriend|catalog\/product_compare|newsletter|customer-service|terms|privacy)(\/|$)/i.test(p.pathname)) return true;
    return false;
  } catch (_) { return true; }
}

/* r150: per-supplier category-link patterns. dropshipping.com.bd (Mohasagor
   Group's marketplace) names its categories as plain slugs — /mens-fashion,
   /womens-fashion, /winter/hoodies, /gadgets-electronics, /foods, /kids-zone —
   with no "category"/"collection"/"shop" keyword anywhere in the path, so the
   shared pattern matched nothing and the supplier imported 0 products even
   though its pages render fine (its homepage link sample proved it). Anchored
   to the top-level categories visible on its homepage; anything nested under
   them (sub/sub-sub categories) matches too. */
const CAT_PATTERNS = {
  'dropshipping-combd': 'categor|collection|shop|cat=|products/show|^\\/(?:mens-fashion|womens-fashion|home-lifestyle|gadgets-electronics|winter|foods|kids-zone|others|health-beauty|electronics|beauty|lifestyle)(?:\\/|$)',
};
function catPatternFor(supplierId) { return CAT_PATTERNS[supplierId] || 'categor|collection|shop|cat=|products/show'; }

function looksLikeProductUrl(u) {
  try {
    const p = new URL(u);
    const path = (p.pathname || '').toLowerCase();
    if (/\/product-category\//.test(path)) return false; /* WooCommerce-style category page */
    if (/\/product(\/|-|$)/.test(path)) return true;      /* /product/... or /product-123 */
    if (/[?&](o|product_id|product)=/.test(p.search || '')) return true; /* mohasagor's ?o=1 product links */
    return false;
  } catch (_) { return true; }
}

/**
 * Last-resort category discovery: read the supplier's sitemap.xml.
 * r123: many Magento shops (banglashoppers.com) publish a sitemap INDEX of
 * dozens of chunk files (sitemap-1-1.xml, sitemap-1-2.xml, …). Product entries
 * always carry an <image:> tag and <priority>1.0</priority>, category entries
 * carry neither — that difference is used to keep only category pages even on
 * sites whose product URLs contain no "product" at all (flat .html links).
 */
const SITEMAP_MAX_CHUNKS = Number(process.env.SITEMAP_MAX_CHUNKS || 15);
function sitemapLocs(xml) {
  const out = [];
  const blocks = String(xml || '').split(/<url>/);
  for (const b of blocks.slice(1)) {
    const loc = (b.match(/<loc>([\s\S]*?)<\/loc>/) || [])[1] || '';
    const u = loc.trim();
    if (!u) continue;
    if (/<image:/i.test(b)) continue; /* product entry — carries the product image */
    if (/<priority>\s*1\.0\s*<\/priority>/i.test(b)) continue; /* product/homepage entry */
    out.push(u);
  }
  return out;
}
async function fetchXml(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 DokkanioBot' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) return '';
  return await res.text();
}

/* r127: Cloudflare-protected sites (banglashoppers) serve a challenge page to
   plain HTTP fetches — and sometimes to a freshly launched browser. Retry the
   fetch through the bot's own browser: it executes the challenge and the XML
   arrives as the page content. */
async function fetchXmlViaBrowser(page, url) {
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(2500);
      const html = await page.content();
      if (/<loc[\s>]/i.test(html)) return html;
    }
  } catch (_) {}
  return '';
}

/* r127: sitemap XML with an automatic browser fallback. */
async function fetchSitemapXml(page, url) {
  const xml = await fetchXml(url).catch(() => '');
  if (xml && /<loc[\s>]/i.test(xml)) return xml;
  if (page) return await fetchXmlViaBrowser(page, url);
  return xml || '';
}

/* r127: Cloudflare challenge pages carry almost no visible text — wait them
   out instead of reading an empty page and concluding "0 products". */
async function settlePage(page) {
  for (let i = 0; i < 4; i++) {
    const len = await page.evaluate(() => String((document.body && document.body.innerText) || '').length).catch(() => 9999);
    if (len > 200) return;
    await page.waitForTimeout(3000);
  }
}
async function sitemapTargets(seed, page) {
  const out = [];
  const seen = new Set();
  let origin = '';
  try { origin = new URL(seed).origin; } catch (_) { return out; }
  const keep = (u) => {
    if (!u || seen.has(u)) return;
    if (!u.startsWith('http')) return;
    if (!u.startsWith(origin)) return; // same origin only
    // keep category pages, drop product/checkout/system pages
    if (/product(?!-category)|checkout|cart|login|register|wp-|tag|author|\.xml/i.test(u)) return;
    seen.add(u);
    let label = '';
    try { label = decodeURIComponent(new URL(u).pathname.replace(/\/+$/, '').split('/').pop() || ''); } catch (_) {}
    label = label.replace(/\.html?$/i, '').replace(/[-_]+/g, ' ').trim().slice(0, 60);
    out.push({ url: u, label });
  };
  try {
    const root = await fetchSitemapXml(page, new URL('/sitemap.xml', seed).href);
    if (!root) return out;
    const isIndex = /<sitemapindex/i.test(root);
    if (!isIndex) {
      for (const u of sitemapLocs(root)) { keep(u); if (out.length >= MAX_CATEGORIES) break; }
    } else {
      const chunks = [];
      const re = /<loc>(.*?)<\/loc>/g;
      let m;
      while ((m = re.exec(root))) {
        const u = m[1].trim();
        if (/\.xml(\?|$)/i.test(u) && u.startsWith(origin)) chunks.push(u);
      }
      /* r127: rotate through the chunk list across runs — sites like
         banglashoppers expose their whole catalog as 249 chunks, far more
         than one run can read. Each run reads a different slice, so the
         whole sitemap is covered over a few runs. */
      let picked = chunks;
      if (chunks.length > SITEMAP_MAX_CHUNKS) {
        const slot = Math.floor(Date.now() / (30 * 60 * 1000));
        const start = (slot * SITEMAP_MAX_CHUNKS) % chunks.length;
        picked = [];
        for (let i = 0; i < SITEMAP_MAX_CHUNKS; i++) picked.push(chunks[(start + i) % chunks.length]);
        log.info(`sitemap: reading chunk(s) ${start + 1}-${start + picked.length} of ${chunks.length} (rotates every run)`);
      }
      for (const c of picked) {
        const xml = await fetchSitemapXml(page, c);
        for (const u of sitemapLocs(xml)) { keep(u); if (out.length >= MAX_CATEGORIES) break; }
        if (out.length >= MAX_CATEGORIES) break;
      }
    }
  } catch (_) {}
  return out;
}

(async () => {
  if (!URLS.length) { log.warn('SCRAPE_URLS is empty — add catalog URLs to bot/.env (see .env.example).'); process.exit(1); }
  const sb = makeClient();
  const store = await ensureStore(sb, STORE_SLUG);
  if (!store) { log.err(`Store slug "${STORE_SLUG}" not found and could not be created. Run npm run check-db to list your stores, then set STORE_SLUG in bot/.env.`); process.exit(1); }
  log.info(`Importing into store: ${store.slug} (${store.store_name}) — markup +${MARKUP}% — DRY_RUN=${DRY_RUN}`);

  /* r107: a run only counts as COMPLETE (and may auto-hide out-of-stock
     products) when discovery found real categories, every page crawled OK,
     and no limit cut the run short. */
  let runComplete = true;
  let harvestCount = 0; /* r110: how many extra category pages multi-level discovery found this run */

  // ---- Pass 1: discover category pages from the seed URL(s) ----
  // targets are { url, label } — label becomes the product's category.
  // r106: depth tracks how the target was found — 0 = seed / pass-1 discovery,
  // 1 = harvested from another target's page (multi-level discovery).
  let targets = [];
  const seenTargets = new Set();
  const pushTarget = (t) => {
    if (!t) return;
    const url = typeof t === 'string' ? t : t.url;
    if (!url || seenTargets.has(url)) return;
    if (targets.length >= MAX_CATEGORIES) return;
    seenTargets.add(url);
    const depth = (typeof t === 'object' && Number(t.depth)) || 0;
    targets.push({ url, label: (typeof t === 'object' && t.label) || '', depth });
  };
  URLS.forEach((u) => pushTarget({ url: u, label: 'Featured' }));

  if (SCRAPE_CATEGORIES) {
    for (const seed of URLS) {
      if (!budgetLeft()) { runComplete = false; log.warn('Run time budget reached during discovery — skipping the remaining seeds. Nothing is hidden from the stock check this run.'); break; }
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
        await settlePage(page).catch(() => {});
        /* r113: + products/show — mohasagor's logged-in portal lists categories as
           /dropshipper/products/show/<category>, which the old pattern missed. */
        const found = await collectLinks(page, catPatternFor(supplierId));
        const cats = found.filter((c) => !looksLikeProductUrl(c.href)).filter((c) => !isJunkUrl(c.href)); /* r105/r123: product pages and account/system pages are NOT categories */
        const labeled = [];
        for (const c of cats.slice(0, MAX_CATEGORIES)) {
          const label = catLabelFromUrl(c.href, c.text);
          labeled.push({ href: c.href, text: c.text, label });
          pushTarget({ url: c.href, label });
        }
        log.info(`[${supplierId}] ${seed}: found ${cats.length} category link(s)${found.length !== cats.length ? ` (dropped ${found.length - cats.length} product-page link${found.length - cats.length === 1 ? '' : 's'})` : ''} — will crawl up to ${Math.min(cats.length, MAX_CATEGORIES)}`);
        /* r102: show how each link got labeled so empty categories are diagnosable from the terminal output */
        for (const s of labeled.slice(0, 8)) log.info(`  sample: ${String(s.href).slice(0, 100)} -> "${s.label}"${s.label ? '' : '  (anchor text: "' + String(s.text || '').slice(0, 50) + '")'}`);
        const emptyLabels = labeled.filter((s) => !s.label).length;
        if (labeled.length && emptyLabels === labeled.length) log.warn(`[${supplierId}] every category label came out empty — products will have no category. Check the sample lines above and report them.`);
        else if (emptyLabels) log.warn(`[${supplierId}] ${emptyLabels}/${labeled.length} category link(s) had no clean label (they will import without a category).`);
        if (cats.length < 10) {
          /* r123: thin discovery ALSO reaches for the sitemap now — banglashoppers
             keeps most of its category tree out of page links that match the
             category regex (e.g. /skin-care.html contains no keyword), and its
             sitemap index lists every category while its product entries are
             filtered by their image/priority signature. */
          log.warn(`[${supplierId}] thin category discovery on ${seed} (${cats.length} link(s)) — adding the supplier's sitemap categories...`);
          const sm = await sitemapTargets(seed, page);
          for (const t of sm.slice(0, MAX_CATEGORIES)) pushTarget(t);
          log.info(`[${supplierId}] sitemap fallback: +${sm.length} page(s)`);
          if (!sm.length && !cats.length) log.warn(`[${supplierId}] sitemap had no usable pages either. Paste 2-3 category URLs into SCRAPE_URLS (comma-separated) and their pattern will be crawled.`);
        }
        await page.close().catch(() => {});
      } catch (e) {
        runComplete = false; /* r107: incomplete discovery — never auto-hide on a partial run */
        log.warn(`[${supplierId}] category discovery failed for ${seed}: ${e && e.message}`);
      } finally {
        if (context) await context.close().catch(() => {});
      }
    }
    log.info(`Total pages to crawl: ${targets.length}`);
    if (targets.length <= URLS.length) {
      runComplete = false; /* r107: only the seed page(s) were discovered — coverage too thin to judge stock */
      log.warn('Category discovery found nothing beyond the seed page(s) — the stock check will be skipped this run.');
    }
  }

  /* r124: ROTATE the category queue across runs. Every run re-discovers the
     same category list in the same order — so once a run's time budget or
     import cap cuts it short, the SAME first categories would be crawled
     again next run and the tail of the catalog (hundreds of categories with
     thousands of products) would NEVER be reached. Rotating the start point
     by the time slot makes each run cover a different slice; after a few
     runs the whole tree has been crawled, and further runs keep refreshing
     prices across all of it. The seed/featured page always stays first. */
  let partialCoverage = false;
  if (String(process.env.ROTATE_CATEGORIES || 'true').toLowerCase() !== 'false' && targets.length > 15) {
    const rest = targets.slice(1);
    const slot = Math.floor(Date.now() / (30 * 60 * 1000));
    const off = (slot * 7) % rest.length;
    targets = [targets[0]].concat(rest.slice(off), rest.slice(0, off));
    partialCoverage = true;
    log.info(`Category queue rotated (start at position ${off + 1} of ${rest.length}) — each run covers a different slice until the full catalog is imported.`);
  }

  // ---- Pass 2: scrape every target page (with pagination) ----
  let imported = 0, updated = 0, skipped = 0;
  const touchedIds = []; // product ids written this run (for the no-bundles setting)
  const seenTitles = new Set();
  const norm = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();

  // The products.category column is optional — if the user has not run the
  // SQL yet, warn ONCE and keep importing without categories.
  let CATEGORY_OK = true;

  /* r104: BROAD CATEGORIES — squeeze supplier-specific labels into a few simple buckets.
     Kept in sync with dkBroadCat in maybeworking.html (both are idempotent). */
  function broadCat(raw) {
    const s = String(raw || '').toLowerCase();
    if (!s) return '';
    const has = (...ws) => ws.some((w) => s.includes(w));
    /* r131: Perfumes and Cat Food are their own TOP-LEVEL categories (user
       request) — they must win before the Pet Supplies / Health & Beauty lines. */
    if (has('cat food', 'cat treat', 'cat litter', 'kitten food')) return 'Cat Food';
    if (has('perfume', 'fragrance', 'attar', 'cologne', 'eau de')) return 'Perfumes';
    if (has('pet ', 'dog ', 'dog food', 'bird ', 'aquarium', 'pet supplies')) return 'Pet Supplies';
    /* r129: Bangla labels are common on Dhaka supplier sites — map the frequent
       ones too (বোরকা borka, শাড়ি saree, সালোয়ার salwar, পাঞ্জাবি panjabi, লেহেঙ্গা lehenga). */
    /* r134: baby/kid words win over the women keywords — a "3 Piece Baby Care
       Set" must land in Kids & Toys, not Women. */
    /* r136: MOM & BABY is its own top-level category (diapers, baby care, maternity, feeding...) - it must win before Women / Kids & Toys. */
    /* r144: strong makeup/skincare words WIN over Mom & Baby - "Baby Bright" is a cosmetics
         BRAND, not a baby product; lip tints, toners and face masks must never land in Mom & Baby. */
    if (has('lip tint', 'lipstick', 'lip gloss', 'lip cream', 'mascara', 'eyeliner', 'blush', 'concealer', 'foundation', 'toner', 'serum', 'face mask', 'sheet mask', 'mud mask', 'makeup')) return 'Health & Beauty';
    if (has('baby', 'diaper', 'nappy', 'maternity', 'breast pump', 'nursing', 'feeding bottle', 'pacifier', 'stroller', 'pram', 'newborn', 'infant', 'mom ', "mom's", 'mother', 'শিশু', 'বেবি')) return 'Mom & Baby';
    if (has('women', 'ladies', 'saree', 'sari', 'salwar', 'borka', 'burka', 'abaya', 'girl', 'kameez', 'three piece', '3 piece', 'lehenga', 'gown', 'kurti', 'frock', 'anarkali', 'hijab', 'sharara', 'shalwar', 'sharee', 'ghagra', 'বোরকা', 'বুরকা', 'শাড়ি', 'সালোয়ার', 'কামিজ', 'লেহেঙ্গা', 'থ্রি পিস') && !has('baby', 'kid', 'child', 'toy', 'doll')) return 'Women';
    /* r123: 'men' is a substring of words like "supplements" / "ornament" —
       those must NOT drag categories into Men. */
    const menish = has('men', "men's", 'shirt', 't-shirt', 'tshirt', 'pant', 'trouser', 'jeans', 'panjabi', 'punjabi', 'hoodie', 'jacket', 'sweater', 'boxer', 'trunks', 'undergarment', 'sock', 'boy', 'clothing', 'fashion', 'lungi', 'payjama', 'pajama', 'pyjama', 'kabli', 'sherwani', 'genji', 'gents', 'fatua') && !has('supplement', 'complement', 'instrument', 'element', 'cement', 'ornament', 'document', 'achievement', 'moment', 'recommend');
    if (menish) return 'Men';
    if (has('kid', 'toy', 'doll', 'child')) return 'Kids & Toys'; /* r136: 'baby' moved to Mom & Baby above */
    if (has('electronic', 'gadget', 'mobile', 'phone', 'earphone', 'headphone', 'neckband', 'speaker', 'charger', 'cable', 'power bank', 'smart watch', 'bluetooth', 'tv', 'computer', 'laptop', 'mouse', 'keyboard', 'camera', 'electric', 'led', 'lcd', 'tablet', 'bulb', 'light')) return 'Electronics';
    if (has('home', 'kitchen', 'appliance', 'bed sheet', 'bedsheet', 'bedding', 'blanket', 'dining', 'cook', 'blender', 'furniture', 'decor', 'lifestyle', 'bottle', 'flask', 'curtain') || /\b(pot|pan|mug)\b/.test(s)) return 'Home & Kitchen'; /* r144: word boundaries - "Potent" is not a pot, "Japan" is not a pan */
    /* r123: + cosmetics/hair/oral words from banglashoppers' category tree
       (Lipstick, Foundation, Blush, Mascara, Shampoo, Vitamins… all belong in
       Health & Beauty instead of showing up as their own tiny categories). */
    if (has('beauty', 'health', 'cosmetic', 'skin', 'hair', 'cream', 'lotion', 'soap', 'perfume', 'fragrance', 'grooming', 'shav', 'oral', 'dental', 'medicine', 'serum', 'sunscreen', 'makeup', 'lipstick', 'lip gloss', 'mascara', 'eyeliner', 'foundation', 'blush', 'concealer', 'nail', 'shampoo', 'conditioner', 'vitamin', 'supplement', 'toothpaste', 'sanitary', 'feminine', 'wellness', 'lenses', 'shower', 'bath &', 'body wash', 'talcum', 'deodorant')) return 'Health & Beauty';
    if (has('food', 'snack', 'drink', 'tea', 'coffee', 'honey', 'cooking oil', 'spice', 'grocery', 'masala', 'ghee')) return 'Food';
    if (has('bag', 'shoe', 'sandals', 'slipper', 'wallet', 'backpack', 'leather')) return 'Bags & Shoes';
    /* r136: JEWELRY is its own top-level category (necklace, earrings, bangles...). */
    if (has('jewel', 'jewellery', 'jewelry', 'necklace', 'earring', 'bangle', 'pendant', 'anklet', 'bracelet', 'mangalsutra', 'nose pin', 'toe ring')) return 'Jewelry';
    if (has('watch', 'belt', 'sunglass', 'ornament', 'cap', 'hat', 'glass')) return 'Accessories';
    if (has('winter', 'scarf', 'muffler', 'glove', 'shawl')) return 'Winter';
    /* r133: "Other" is reserved for MYSTERY BOXES only — anything else unknown
       returns '' so the caller can judge by the product title, with a final
       Accessories fallback. The Other bucket never collects stray junk. */
    if (has('mystery', 'lucky box', 'surprise box', 'blind box', 'random gift')) return 'Other';
    return '';
  }

  /* r130: SUB-CATEGORIES — the supplier's own page label is the natural
     sub-category ("Face Makeup", "Perfumes", "Cat Food"). Stored as
     "Broad|Sub" so the UI can offer a second dropdown while the broad
     bucket stays the primary filter. Generic labels (Featured, Home, Sale…)
     and labels that just repeat the broad name carry no sub. */
  const SUB_STOP = /^(featured|home|homepage|shop|all|new|new arrivals|sale|offers?|best sellers?|popular|trending|top|special|products?|categories?|brand|brands)$/i;
  function subCatOf(rawLabel, broad) {
    const label = String(rawLabel || '').replace(/\s+/g, ' ').trim().replace(/\.html?$/i, ''); /* r136: drop .html suffix junk */
    if (!label) return '';
    if (SUB_STOP.test(label)) return '';
    if (/\d{2,}/.test(label) || /tk|৳|price/i.test(label)) return '';
    if (label.length < 3 || label.length > 40) return '';
    const sub = label.replace(/\b\w/g, (c) => c.toUpperCase()).trim();
    if (!sub || sub.toLowerCase() === String(broad || '').toLowerCase()) return '';
    return sub;
  }

  /* r109: every database call gets a 20s deadline too — a stalled network
     connection used to freeze the run just like a hung page did. */
  const safeDb = (pr, label) =>
    withTimeout(Promise.resolve(pr), 20000, `database ${label}`).catch((e) => {
      log.warn(`DB problem (${label}): ${e && e.message} — retrying once...`);
      return withTimeout(Promise.resolve(pr), 20000, `database ${label} retry`).catch((e2) => {
        log.warn(`DB problem (${label}): ${e2 && e2.message} — skipping this item.`);
        return { data: null, error: { message: String(e2 && e2.message) } };
      });
    });

  /* r131: cache of the titles already in the catalog store, so upsertRows can
     REPAIR rows the supplier's listing cards truncated (banglashoppers cuts
     card text at ~35 chars) instead of inserting near-duplicates. Loaded once
     per run, kept in sync as rows are repaired. */
  let storeTitles = null;
  async function loadStoreTitles() {
    if (storeTitles) return storeTitles;
    storeTitles = new Map();
    for (let from = 0; ; from += 1000) {
      const { data } = await safeDb(sb.from('products').select('id,title').eq('store_id', store.id).range(from, from + 999), 'title cache read');
      const rows = data || [];
      for (const r of rows) {
        const e = { id: r.id, title: String(r.title || '') };
        const k = norm(e.title);
        storeTitles.set(k, e);
        const ck = norm(titleJunk(e.title)); /* r131: rows polluted with "13% OFF (Reviews) 0 ..." junk are findable by their clean name */
        if (ck && ck !== k && ck.length >= 15 && !storeTitles.has(ck)) storeTitles.set(ck, e);
      }
      if (rows.length < 1000 || storeTitles.size >= 20000) break;
    }
    return storeTitles;
  }

  async function upsertRows(rows, category) {
    const rawLabel = category;
    category = broadCat(category); /* r104: store broad, simple category names */
    const sub = category ? subCatOf(rawLabel, category) : ''; /* r130: keep the supplier's own sub-label */
    if (sub) category = `${category}|${sub}`;
    for (const row of rows) {
      if (imported + updated >= MAX_TOTAL) return;
      const title = String(row.title || '').trim();
      if (!title || isJunkTitle(title)) { skipped++; continue; }
      /* r133: plain Women rows get a title-based sub-category
         (Borka & Abaya / Saree & Lehenga / Salwar & Kameez) per row. */
      let rowCat = category;
      if (rowCat === 'Women') {
        const ws = womenSubOf(title);
        if (ws) rowCat = 'Women|' + ws;
      }
      if ((rowCat === 'Men' || rowCat === 'Women') && !rowCat.includes('|')) {
        const ug = undergarmentSubOf(title); /* r136: Men/Women|Undergarments */
        if (ug) rowCat = rowCat + '|' + ug;
      }
      if (!rowCat) rowCat = broadCat(title) || 'Other'; /* r136: unknown label — judge by the title; random/unmapped titles go to Other */
      const desc = String(row.description || '').replace(/<img[^>]*>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); /* r136: one image per product — descriptions never carry pictures */
      const key = norm(title);
      if (seenTitles.has(key)) continue;
      seenTitles.add(key);
      const priceNum = parsePrice(row.price);
      if (!priceNum) { skipped++; continue; } /* r119: never import a product whose price is hidden (e.g. dropshipping.com.bd hides prices from guests) */
      const sell = sellPrice(priceNum);
      const image = String(row.image || '');
      if (!image) { skipped++; continue; } // no picture — never import
      log.info(`  ${DRY_RUN ? 'WOULD IMPORT' : 'import'}: ${title} — supplier ৳${priceNum} → your price ৳${sell}${rowCat ? ` [${rowCat}]` : ''}`);
      if (DRY_RUN) { imported++; continue; }
      const { data: existing } = await safeDb(sb.from('products').select('id').eq('store_id', store.id).eq('title', title).maybeSingle(), 'product lookup');
      if (existing) {
        const patch = { price: sell, image_url: image };
        if (desc) patch.description = desc;
        if (rowCat && CATEGORY_OK) patch.category = rowCat;
        const up = await safeDb(sb.from('products').update(patch).eq('id', existing.id), 'product update');
        if (up.error && CATEGORY_OK && /column/i.test(String(up.error.message || '')) && /category/i.test(String(up.error.message || ''))) {
          CATEGORY_OK = false;
          log.warn('products.category column missing — run the SQL in bot/README.md to enable categories. Importing without them for now.');
          delete patch.category;
          await safeDb(sb.from('products').update(patch).eq('id', existing.id), 'product update retry');
        }
        touchedIds.push(existing.id);
        updated++;
      } else {
        /* r131: prefix-repair — a row already in the store whose (truncated)
           title is a strict prefix of this full title gets UPDATED in place
           with the full name, instead of inserting a near-duplicate. */
        const titles = await loadStoreTitles();
        let repair = null;
        if (key.length >= 15) {
          const hit = titles.get(key);
          if (hit && norm(hit.title) !== key) repair = hit; /* polluted row found by its clean name — update it with the full clean title */
          for (const [k, v] of (!repair ? titles : [])) {
            if (key.length > k.length && k.length >= 15 && key.startsWith(k) && (!repair || k.length > norm(repair.title).length)) repair = v;
          }
        }
        if (repair) {
          const patch = { title, price: sell, image_url: image };
          if (desc) patch.description = desc;
          if (rowCat && CATEGORY_OK) patch.category = rowCat;
          const up = await safeDb(sb.from('products').update(patch).eq('id', repair.id), 'title repair update');
          if (!up.error) {
            titles.delete(norm(repair.title));
            titles.set(key, { id: repair.id, title });
            touchedIds.push(repair.id);
            log.info(`  repaired: "${repair.title}" -> "${title}"`);
            updated++;
            continue;
          }
        }
        const payload = { store_id: store.id, title, price: sell, image_url: image, description: desc };
        if (rowCat && CATEGORY_OK) payload.category = rowCat;
        const ins = await safeDb(sb.from('products').insert([payload]).select('id'), 'product insert');
        if (ins.error && CATEGORY_OK && /column/i.test(String(ins.error.message || '')) && /category/i.test(String(ins.error.message || ''))) {
          CATEGORY_OK = false;
          log.warn('products.category column missing — run the SQL in bot/README.md to enable categories. Importing without them for now.');
          delete payload.category;
          const ins2 = await safeDb(sb.from('products').insert([payload]).select('id'), 'product insert retry');
          if (ins2.data && ins2.data[0] && ins2.data[0].id) touchedIds.push(ins2.data[0].id);
          imported++;
          continue;
        }
        if (ins.data && ins.data[0] && ins.data[0].id) touchedIds.push(ins.data[0].id);
        imported++;
      }
    }
  }

  /* r134: BROAD_CATS must be declared BEFORE the start-of-run cleanup below —
     the first live run proved it: declared further down, the cleanup hit a
     temporal-dead-zone ReferenceError that the .catch swallowed silently. */
  const BROAD_CATS = new Set(['Electronics', 'Men', 'Women', 'Kids & Toys', 'Home & Kitchen', 'Health & Beauty', 'Food', 'Pet Supplies', 'Perfumes', 'Cat Food', 'Bags & Shoes', 'Jewelry', 'Accessories', 'Winter', 'Mom & Baby', 'Other']);

  /* r131/r132: clean up EXISTING catalog rows FIRST — titles (rating/discount
     junk like "13% OFF (Reviews) 0 0.0/5 Rated …") and categories — so the
     fixes land at the START of every run and can never be starved by a slow
     crawl exhausting the run budget. Update-only; nothing is deleted; new
     imports are already clean at insert time. */
  await normalizeCategories().catch((e) => { log.warn(`Category cleanup skipped: ${e && e.message}`); });
  await (async function normalizeDescriptions() {
    /* r136: ONE IMAGE PER PRODUCT — strip <img> (and any other HTML) tags out
       of stored descriptions so a product page shows only its own picture. */
    if (DRY_RUN) return;
    const bad = [];
    const all = [];
    let from = 0;
    for (;;) {
      const { data } = await safeDb(sb.from('products').select('id,description').eq('store_id', store.id).range(from, from + 999), 'description read');
      const rows = data || [];
      all.push(...rows);
      if (rows.length < 1000 || all.length >= 20000) break;
      from += 1000;
    }
    for (const r of all) {
      const dv = String(r.description || '');
      if (/<[a-z][\s\S]*>/i.test(dv)) {
        bad.push({ id: r.id, d: dv.replace(/<img[^>]*>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() });
      }
    }
    if (!bad.length) { log.info('Description check: OK \u2014 no product description carries extra images.'); return; }
    let fixed = 0;
    for (const r of bad) {
      const up = await safeDb(sb.from('products').update({ description: r.d }).eq('id', r.id), 'description fix');
      if (!up.error) fixed++;
    }
    log.info(`Description cleanup: cleaned ${fixed}/${bad.length} product description(s).`);
  })().catch((e) => { log.warn(`Description cleanup skipped: ${e && e.message}`); });
  await (async function normalizeTitles() {
    if (DRY_RUN) return;
    const all = [];
    let from = 0;
    for (;;) {
      const { data } = await safeDb(sb.from('products').select('id,title').eq('store_id', store.id).range(from, from + 999), 'title read');
      const rows = data || [];
      all.push(...rows);
      if (rows.length < 1000 || all.length >= 20000) break;
      from += 1000;
    }
    let fixed = 0;
    for (const r of all) {
      const nt = titleJunk(r.title);
      if (nt && nt !== String(r.title || '').trim()) {
        const up = await safeDb(sb.from('products').update({ title: nt }).eq('id', r.id), 'title fix');
        if (!up.error) fixed++;
      }
    }
    if (fixed) log.info(`Title cleanup: cleaned ${fixed} product title(s) (rating/discount junk removed).`);
  })().catch(() => {});

  // ---- Azan Wholesale via the official reseller API (no browser needed) ----
  const hasAzanSeed = URLS.some((u) => detectSupplier(u) === 'azan-wholesale');
  if (hasAzanSeed && azanApi.configured()) {
    log.info('[azan-wholesale] API keys found — importing ALL Azan products straight from the official reseller API (every category at once, no clicking)...');
    try {
      const items = await azanApi.fetchProducts({ maxProducts: MAX_TOTAL });
      log.info(`[azan-wholesale] API returned ${items.length} product(s) — applying +${MARKUP}% markup`);
      const rows = items.map((p) => ({ title: p.title, price: p.price, image: p.image, description: p.description }));
      await upsertRows(rows, 'Azan Wholesale');
    } catch (e) {
      log.err('[azan-wholesale] API import failed:', e && e.message);
    }
  } else if (hasAzanSeed) {
    log.warn('[azan-wholesale] no AZAN_APP_ID / AZAN_SECRET_KEY in bot/.env — Azan BLOCKS automated browsers, so scraping its website usually fails.');
    log.warn('[azan-wholesale] FIX: Azan gives resellers an official API. Get your App-ID + Secret-Key from the Azan reseller admin portal (API section) and add them to bot/.env — then ALL Azan products import in one go with zero clicking.');
  }

  outer:
  for (const target of targets) {
    if (!budgetLeft()) { runComplete = false; log.warn(`Run time budget (${RUN_BUDGET_MIN} min) reached — stopping cleanly. Everything imported so far is saved; the next run continues.`); break; }
    const supplierId = detectSupplier(target.url);
    if (!supplierId) { log.warn(`unknown supplier for ${target.url} — skipping`); continue; }
    if (supplierId === 'azan-wholesale' && azanApi.configured()) { log.info(`[azan-wholesale] ${target.url}: already imported via the API — skipping the browser crawl`); continue; }
    const sel = JSON.parse(fs.readFileSync(path.join(__dirname, 'selectors', `${supplierId}.json`), 'utf8'));
    const sc = sel.scraping || {};
    const catLabel = target.label || '';
    let context;
    try {
      context = await launch(supplierId, { headless: true });
      const page = await context.newPage();
      /* r123: pagination scheme — some shops use ?page=2 (WooCommerce-style),
         Magento shops (banglashoppers) use ?p=2. Asking for the wrong one
         silently returns page 1 again, so only the first 50 products of every
         category were ever read. The page's own "next" link reveals the right
         scheme on page 1. */
      let pagScheme = 'page';
      for (let p = 1; p <= MAX_PAGES; p++) {
        if (!budgetLeft()) { runComplete = false; log.warn('Run time budget reached mid-category — moving on. Everything imported so far is saved.'); break; }
        const pageUrl = p === 1 ? target.url : target.url + (target.url.includes('?') ? '&' : '?') + pagScheme + '=' + p;
        /* r109: heartbeat so a slow page is visible in the terminal instead of silence */
        const heartbeat = setInterval(() => log.info(`  (still working on ${String(pageUrl).slice(0, 90)})`), 45000);
        try {
        await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForTimeout(2000);
        await settlePage(page).catch(() => {});

        /* r106/r108: MULTI-LEVEL DISCOVERY — gateway pages like mohasagor's
           /dropshipper/categories are themselves category LISTINGS, not product
           listings. When we crawl one, harvest the category links it shows and
           add them to the crawl queue. Mohasagor's structure is
           gateway -> top-level category (e.g. "Gadgets & Electronics") ->
           subcategory (e.g. "Mobile Accessories") -> PRODUCTS, so we harvest
           down to depth 2 (and depth 0+1 pages get re-harvested too, still
           loop-safe via seenTargets dedupe). Discovered pages are crawled later
           in this same run because the queue is walked with for...of. */
        let seededFresh = 0; /* r112: did link discovery on this page find any new category pages? */
        if (p === 1 && SCRAPE_CATEGORIES && target.depth < 2) {
          try {
            const links = await withTimeout(collectLinks(page, catPatternFor(supplierId)), 30000, 'link harvest');
            const catLinks = links.filter((c) => !looksLikeProductUrl(c.href)).filter((c) => !isJunkUrl(c.href));
            const fresh = [];
            for (const c of catLinks.slice(0, MAX_CATEGORIES)) {
              const before = targets.length;
              pushTarget({ url: c.href, label: catLabelFromUrl(c.href, c.text), depth: target.depth + 1 });
              if (targets.length > before) fresh.push(catLabelFromUrl(c.href, c.text) || c.href);
            }
            seededFresh = fresh.length;
            if (fresh.length) { harvestCount += fresh.length; log.info(`[${supplierId}] harvested ${fresh.length} more category page(s) from ${target.url} — queue is now ${targets.length} page(s)`); }
            else if (target.depth === 0) {
              /* r112 diagnostic: show which links exist so a crawl that only ever
                 finds the front page is explainable from the log alone */
              try {
                const all = await withTimeout(page.evaluate(() => Array.from(document.querySelectorAll('a[href]')).map((a) => (a.getAttribute('href') || '').slice(0, 110)).filter(Boolean)), 20000, 'href dump');
                log.info(`[${supplierId}] no category links matched on the seed page — link sample: ` + Array.from(new Set(all)).slice(0, 20).join('  |  '));
              } catch (_) {}
            }
          } catch (_) {}
        }

        /* r123: read the page's own pager links to learn the pagination scheme */
        if (p === 1) {
          try {
            const pagHref = await withTimeout(page.evaluate(() => {
              const a = Array.from(document.querySelectorAll('a[href]')).find((x) => /[?&](p|page)=\d+/.test(x.href || ''));
              return a ? (a.href || '') : '';
            }), 15000, 'pager detect');
            if (/[?&]p=\d+/.test(pagHref) && !/[?&]page=\d+/.test(pagHref)) pagScheme = 'p';
          } catch (_) {}
        }

        let rows = [];
        if (sc.cards && sc.title && sc.price) {
          const cards = await withTimeout(page.locator(sc.cards).all(), 30000, 'find product cards');
          if (p === 1) log.info(`[${supplierId}] ${target.url}: ${cards.length} product card(s) (recorded selectors)`);
          await withTimeout((async () => {
            for (const card of cards) {
              let title = '', price = '', image = '', link = '';
              try { title = ((await card.locator(sc.title).first().textContent({ timeout: 10000 })) || '').trim(); } catch (_) {}
              try { price = ((await card.locator(sc.price).first().textContent({ timeout: 10000 })) || '').trim(); } catch (_) {}
              try { image = sc.image ? ((await card.locator(sc.image).first().getAttribute('src', { timeout: 10000 })) || '') : ''; } catch (_) {}
              try { link = sc.link ? ((await card.locator(sc.link).first().getAttribute('href', { timeout: 10000 })) || '') : ''; } catch (_) {}
              rows.push({ title, price, image, link });
            }
          })(), 120000, 'card scraping');
        } else {
          rows = await withTimeout(smartScrape(page, pageUrl), 90000, 'smart scrape');
          rows = rows.slice(0, MAX_PER_URL);
          if (p === 1) {
            log.info(`[${supplierId}] ${target.url}${catLabel ? ` (${catLabel})` : ''}: ${rows.length} product(s) (SMART mode)`);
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
        await upsertRows(rows, catLabel);
        const fresh = imported + updated - before;
        if (p > 1 && fresh === 0) break; // no page-N content -> stop paginating
        if (imported + updated >= MAX_TOTAL) { log.warn(`Reached MAX_PRODUCTS_TOTAL=${MAX_TOTAL} — stopping.`); runComplete = false; break outer; }

        /* r112/r114: CLICK MODE — some shops filter categories with JavaScript or
           hide listings behind menu navigation. Only trigger when THIS page truly
           had nothing to read (0 rows scraped): r114 found the old gate also fired
           on rich pages whose links were simply already queued, wasting ~10 min
           clicking a portal's nav menu (Dashboard, Orders… — no products there). */
        if (p === 1 && SCRAPE_CATEGORIES && rows.length === 0 && imported + updated < MAX_TOTAL && budgetLeft()) {
          try {
            const labels = await withTimeout(page.evaluate(() => {
              const out = [];
              const seen = new Set();
              for (const a of Array.from(document.querySelectorAll('a, [role="menuitem"]'))) {
                const t = String(a.innerText || a.textContent || '').trim().replace(/\s+/g, ' ');
                if (!t || t.length < 2 || t.length > 40 || seen.has(t)) continue;
                if (/^(home|categor(?:y|ies)|cart|call|login|register|view all|order now|place order|checkout|blog|contact|faqs?|0 items?)$/i.test(t)) continue;
                if (/^[\d\s.,()%+\-TKtk\u09f3]+$/.test(t)) continue; /* prices / numbers */
                seen.add(t);
                out.push(t);
              }
              return out.slice(0, 150);
            }), 20000, 'menu labels');
            if (labels.length) {
              log.info(`[${supplierId}] link discovery came up empty — CLICK MODE: trying ${labels.length} menu item(s)`);
              for (const t of labels) {
                try {
                  await withTimeout(page.click(`text="${t.replace(/["\\]/g, '')}"`, { timeout: 8000 }).catch(() => {}), 15000, `click "${t}"`);
                  await page.waitForTimeout(2500);
                  let crows = [];
                  if (sc.cards && sc.title && sc.price) {
                    const cards = await withTimeout(page.locator(sc.cards).all(), 20000, 'find cards');
                    await withTimeout((async () => {
                      for (const card of cards.slice(0, MAX_PER_URL)) {
                        let title = '', price = '', image = '';
                        try { title = ((await card.locator(sc.title).first().textContent({ timeout: 5000 })) || '').trim(); } catch (_) {}
                        try { price = ((await card.locator(sc.price).first().textContent({ timeout: 5000 })) || '').trim(); } catch (_) {}
                        try { image = sc.image ? ((await card.locator(sc.image).first().getAttribute('src', { timeout: 5000 })) || '') : ''; } catch (_) {}
                        if (title && price) crows.push({ title, price, image, link: '' });
                      }
                    })(), 60000, 'click-mode card scraping');
                  } else {
                    crows = (await withTimeout(smartScrape(page, target.url), 60000, 'click-mode smart scrape')).slice(0, MAX_PER_URL);
                  }
                  const before2 = imported + updated;
                  await upsertRows(crows, t);
                  const got = imported + updated - before2;
                  log.info(`[${supplierId}] click "${t}": ${crows.length} product(s), ${got} new`);
                  if (imported + updated >= MAX_TOTAL) { log.warn('Reached MAX_PRODUCTS_TOTAL — stopping click mode.'); break; }
                  await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
                  await page.waitForTimeout(1200);
                } catch (_) { /* one bad click never kills the run */ }
              }
            }
          } catch (e) { log.warn(`[${supplierId}] click mode failed: ${e && e.message} — continuing.`); }
        }
        } catch (e) {
          /* r109: one bad page never kills the run */
          log.warn(`[${supplierId}] page problem at ${pageUrl}: ${e && e.message} — moving on.`);
          runComplete = false;
          if (p > 1) break;
        } finally {
          clearInterval(heartbeat);
        }
      }
      await page.close().catch(() => {});
    } catch (e) {
      runComplete = false; /* r107: a target failed — coverage incomplete, never auto-hide */
      log.err(`[${supplierId}] scrape failed for ${target.url}:`, e && e.message);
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
        const { data: fresh } = await safeDb(sb.from('stores').select('custom_css').eq('id', store.id).maybeSingle(), 'store meta read');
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
        const { error: metaErr } = await safeDb(sb.from('stores').update({ custom_css: css }).eq('id', store.id), 'store meta write');
        if (metaErr) throw metaErr;
        log.info(`Bundles: turned OFF for ${touchedIds.length} product(s) — no fake discount tiers (variations untouched). ✔`);
      } catch (e) {
        log.warn('Could not save the no-bundles setting:', e && e.message);
      }
    }
  }

  /* r107: AUTO-HIDE PRODUCTS THE SUPPLIER NO LONGER LISTS (stock check).
     After a COMPLETE run, any catalog product missing from the supplier's
     listings on THIS run AND the previous run is moved to an invisible
     archive store (${STORE_SLUG}-archive). The public site and the Sourcing
     Catalog only read the catalog store, so the product disappears everywhere
     with zero database/website changes — and if the supplier lists it again,
     the next run re-imports it fresh (price refreshed, category back-filled).
     The two-miss rule means one slow page or one hiccup never hides anything. */
  async function hideUnavailable() {
    if (DRY_RUN) { log.info('Stock check: skipped (DRY RUN — nothing was hidden).'); return; }
    if (!SCRAPE_CATEGORIES) { log.info('Stock check: skipped (SCRAPE_CATEGORIES=false — run only covers the seed pages).'); return; }
    if (!runComplete) { log.warn('Stock check: skipped — this run did not finish cleanly (a page failed or a limit was hit). Nothing was hidden.'); return; }
    /* r124: a rotated run only walks a SLICE of the category tree, so products
       from the other slices look "missing" even though they are fine. */
    if (partialCoverage) { log.info('Stock check: skipped — this run crawled a rotated slice, not the whole tree. Nothing was hidden.'); return; }
    /* r110: never judge stock from a thin run. If discovery barely found any
       pages (like the mohasagor portal gateway that renders no links), the run
       only saw a handful of products — hiding based on that would wrongly
       archive the whole catalog. Require real coverage first. */
    if (targets.length < 10 || seenTitles.size < 20) {
      log.warn(`Stock check: skipped — coverage too thin to judge (only ${targets.length} page(s) crawled, ${seenTitles.size} product(s) seen). Nothing was hidden.`);
      return;
    }
    const archiveSlug = STORE_SLUG + '-archive';
    const archive = await ensureStore(sb, archiveSlug);
    if (!archive || archive.id === store.id) { log.warn('Stock check: could not get the archive store — nothing hidden.'); return; }
    // what the PREVIOUS run saw (two-miss rule). No baseline yet (first run,
    // or the last run saw nothing) -> just record this run and hide nothing.
    const cachePath = path.join(__dirname, '.missing-cache.json');
    let lastSeen = {};
    try { lastSeen = JSON.parse(fs.readFileSync(cachePath, 'utf8')) || {}; } catch (_) { lastSeen = {}; }
    if (!fs.existsSync(cachePath) || Object.keys(lastSeen).length === 0) {
      const cur = {};
      for (const k of seenTitles) cur[k] = true;
      try { fs.writeFileSync(cachePath, JSON.stringify(cur)); } catch (_) {}
      log.info('Stock check: first run — recorded the catalog baseline. Products only get hidden if they stay missing on the NEXT run too.');
      return;
    }
    // every product of the catalog store (1000 at a time)
    let rows = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await safeDb(sb.from('products').select('id,title').eq('store_id', store.id).range(from, from + 999), 'stock check read');
      if (error) { log.warn('Stock check: could not read the catalog products — nothing hidden.', error && error.message); return; }
      rows = rows.concat(data || []);
      if (!data || data.length < 1000) break;
    }
    const stale = rows.filter((r) => { const k = norm(r.title); return !seenTitles.has(k) && !lastSeen[k]; });
    let hidden = 0;
    for (const r of stale) {
      try {
        // keep at most ONE archive copy per product
        const { data: dups } = await safeDb(sb.from('products').select('id').eq('store_id', archive.id).eq('title', r.title), 'archive dup read');
        for (const d of (dups || [])) await safeDb(sb.from('products').delete().eq('id', d.id), 'archive dup delete');
        const up = await safeDb(sb.from('products').update({ store_id: archive.id }).eq('id', r.id), 'hide product');
        if (!up.error) hidden++;
      } catch (_) {}
    }
    // remember what THIS run saw for the next run's two-miss rule
    const cur = {};
    for (const k of seenTitles) cur[k] = true;
    try { fs.writeFileSync(cachePath, JSON.stringify(cur)); } catch (_) {}
    if (hidden) log.info(`Stock check: moved ${hidden} product(s) the supplier no longer lists to the archive (invisible everywhere). If they come back in stock they are re-imported automatically.`);
    else log.info(`Stock check: OK — all ${rows.length} catalog product(s) are still listed by the supplier.`);
  }
  await hideUnavailable();

  /* r129: CATEGORY CLEANUP — the catalog should only ever show the broad
     buckets. Old runs left junk behind (supplier "Featured", raw product
     titles, Bengali labels, blanks) and those broke the category dropdown.
     Re-map every row whose category is not a broad bucket by its title;
     whatever still maps nowhere lands in "Other". */
  async function normalizeCategories() {
    if (DRY_RUN) return;
    const all = [];
    let from = 0;
    for (;;) {
      const { data } = await safeDb(sb.from('products').select('id,title,category').eq('store_id', store.id).range(from, from + 999), 'category read');
      const rows = data || [];
      all.push(...rows);
      if (rows.length < 1000 || all.length >= 20000) break;
      from += 1000;
    }
    /* r130: categories may now be "Broad|Sub" — only the part before | must be
       a broad bucket. r131: a sub that has since become its own broad category
       (Health & Beauty|Perfumes, Pet Supplies|Cat Food) is promoted to the top level. */
    const bad = [];
    for (const r of all) {
      const raw = String(r.category || '');
      /* r137: strip ".html" suffixes from EVERY segment of stored categories
         (user request - no category or sub-category may ever end in .html). */
      const c = raw.split('|').map((seg) => seg.replace(/\.html?$/i, '').trim()).filter(Boolean).join('|');
      let cat = c.split('|')[0].trim();
      let promoted = false;
      if (BROAD_CATS.has(cat) && c.includes('|')) {
        const subBroad = broadCat(c.slice(c.indexOf('|') + 1));
        if (BROAD_CATS.has(subBroad) && subBroad !== cat) { cat = subBroad; promoted = true; }
      }
      /* r136: TITLE WINS — every row is re-sorted by its own title first, so
         products that landed in the wrong bucket move to the right one. */
      const tTitle = broadCat(r.title);
      if (tTitle && BROAD_CATS.has(tTitle) && tTitle !== 'Other' && tTitle !== cat) {
        let newCat = tTitle;
        if (newCat === 'Women') {
          const ws = womenSubOf(r.title);
          if (ws) newCat = 'Women|' + ws;
        }
        if ((newCat === 'Men' || newCat === 'Women') && !newCat.includes('|')) {
          const ug = undergarmentSubOf(r.title);
          if (ug) newCat = newCat + '|' + ug;
        }
        bad.push({ id: r.id, cat: newCat });
        continue;
      }
      if (!BROAD_CATS.has(cat)) {
        let t = broadCat(r.title);
        if (!t || !BROAD_CATS.has(t)) t = 'Other'; /* r136: random/unmapped titles go to Other */
        bad.push({ id: r.id, cat: t });
      }
      else if (promoted) bad.push({ id: r.id, cat });
      else if (cat === 'Other' && !c.includes('|')) {
        /* r136: Other = mystery boxes AND random/unmatchable titles. Rows whose
           title maps to a real bucket were already re-sorted by TITLE WINS above;
           everything left here stays in Other. */
        if (c !== raw) bad.push({ id: r.id, cat: c }); /* r137: still strip .html */
      }
      else if ((cat === 'Women' || cat === 'Men') && !c.includes('|')) {
        /* r133/r136: refine plain Women rows into Women|Borka & Abaya /
           Saree & Lehenga / Salwar & Kameez, and plain Men/Women rows into
           |Undergarments, when the title names one. */
        const ws = cat === 'Women' ? womenSubOf(r.title) : '';
        if (ws) bad.push({ id: r.id, cat: 'Women|' + ws });
        else {
          const ug = undergarmentSubOf(r.title);
          if (ug) bad.push({ id: r.id, cat: cat + '|' + ug });
        }
      }
      else if (c !== raw) bad.push({ id: r.id, cat: c }); /* r137: .html stripped, category otherwise valid */
    }
    if (!bad.length) { log.info(`Category check: OK — all ${all.length} product(s) already carry broad categories.`); return; }
    let fixed = 0;
    for (const r of bad) {
      const up = await safeDb(sb.from('products').update({ category: r.cat }).eq('id', r.id), 'category fix');
      if (!up.error) fixed++;
    }
    log.info(`Category cleanup: re-mapped ${fixed}/${bad.length} product(s) into the broad categories.`);
  }
  log.info(`Done. new=${imported} updated=${updated} skipped=${skipped}${DRY_RUN ? ' (DRY RUN — nothing was written)' : ''}`);
})();
