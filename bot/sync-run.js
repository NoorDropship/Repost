/** sync-run.js — CI orchestrator: import EVERY supplier product into the catalog.
 *  Runs on GitHub Actions (workflow: .github/workflows/supplier-sync.yml) with a
 *  virtual screen, so the user's laptop never needs to be on. For each supplier:
 *
 *    1. log in automatically with the stored credentials (login-auto.js)
 *    2. run the full scraper (scraper.js) against the supplier's product list
 *    3. if the scraper imported nothing (portal renders blank), fall back to the
 *       portal's own CSV export (import-csv.js)
 *    4. log the catalog count before/after so the logs prove progress
 *
 *  Safety: everything upserts by title INSIDE the catalog store only — it adds
 *  new products and updates matching ones; nothing is ever deleted, and the
 *  user's own stores are never touched.
 */
require('dotenv').config();
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const log = require('./lib/log');
const { makeClient } = require('./lib/supabase');

const STORE_SLUG = process.env.STORE_SLUG || 'catalog';
const STEP_TIMEOUT_MS = 40 * 60 * 1000;
/* r123: soft budget for the WHOLE sync (minutes). The GitHub Actions job has a
   hard timeout, and crawls that outlive it are cancelled mid-flight — every
   recent sync died exactly that way with nothing finished. sync-run now tracks
   the clock and hands each scraper only the minutes that remain, so a run always
   ends cleanly (work saved, stock check safely skipped) before the hard kill. */
const RUN_BUDGET_MIN = Number(process.env.RUN_BUDGET_MINUTES || 70);
const RUN_T0 = Date.now();
const SYNC_MODE = String(process.env.SYNC_MODE || 'all').toLowerCase();
const RUN_CSV = SYNC_MODE !== 'crawl';
const RUN_CRAWL = SYNC_MODE !== 'csv';
const SYNC_STOCK = String(process.env.SYNC_STOCK || (SYNC_MODE === 'csv' ? 'false' : 'true')).toLowerCase();
function remainingMin() { return Math.floor(RUN_BUDGET_MIN - (Date.now() - RUN_T0) / 60000); }

const SUPPLIERS = [
  {
    /* r121b: PUBLIC site — no login needed. FAST, so it runs FIRST and its
       products land within minutes of every sync, before the slow logged-in crawls. */
    id: 'banglashoppers',
    url: process.env.BANGLASHOPPERS_URL || 'https://www.banglashoppers.com',
    userEnv: null,
    passEnv: null,
    csvFallback: false,
  },
  {
    /* r128: runs SECOND, right after the fast public crawl — its official API
       import is a plain HTTP call (seconds), so it gets its turn before the
       slow logged-in crawls can eat the run's time budget. */
    id: 'dropshipping-combd',
    url: process.env.DROPSHIPPING_URL || 'https://www.dropshipping.com.bd',
    userEnv: 'DROPSHIPPING_USER',
    passEnv: 'DROPSHIPPING_PASS',
    csvFallback: false,
  },
  {
    id: 'mohasagor',
    url: process.env.MOHASAGOR_URL || 'https://mohasagor.com/dropshipper/products/show/all',
    userEnv: 'MOHASAGOR_USER',
    passEnv: 'MOHASAGOR_PASS',
    csvFallback: true,
  },
  {
    id: 'azan-wholesale',
    url: process.env.AZAN_URL || 'https://azanwholesale.com',
    userEnv: 'AZAN_USER',
    passEnv: 'AZAN_PASS',
    csvFallback: false,
  },
];

async function catalogCount(sb) {
  const { data: store } = await sb.from('stores').select('id, slug').eq('slug', STORE_SLUG).maybeSingle();
  if (!store) return -1;
  const { count, error } = await sb.from('products').select('id', { count: 'exact', head: true }).eq('store_id', store.id);
  if (error) return -1;
  return count || 0;
}

function run(cmd, args, extraEnv) {
  log.info(`$ ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, {
    stdio: 'inherit',
    cwd: __dirname,
    env: { ...process.env, ...extraEnv },
    timeout: STEP_TIMEOUT_MS,
  });
  return r.status === 0;
}

(async () => {
  const sb = makeClient();
  const before = await catalogCount(sb);
  log.info(`Catalog "${STORE_SLUG}" product count before: ${before}`);

  if (RUN_CSV) {
    /* r125: the mohasagor portal never renders for bots, but its own CSV export
       works (bot/data/mohasagor-portal.csv, committed to the repo). Import it
       FIRST — no browser, a couple of minutes — so mohasagor products land in
       every run: new rows are added, existing ones get price/category refreshed,
       nothing is ever deleted. */
    /* r201: the FULL BanglaShoppers catalog as a committed CSV (scraped from their
       own sitemap; in-stock items only). Import it FIRST — pure database work, no
       browser — so the complete, current list lands in the catalog every run:
       new rows are added, existing titles get price/image refreshed, and the
       supplier stock sync hides banglashoppers items that are no longer listed.
       PRICE_MARKUP_PERCENT=0 because this CSV's price column already holds the
       supplier's own price; the storefront applies its pricing rule during import. */
    const bhCsv = path.join(__dirname, 'data', 'banglashoppers-products.csv');
    if (fs.existsSync(bhCsv)) {
      if (remainingMin() >= 10) {
        const bBh = await catalogCount(sb);
        log.info('[banglashoppers-csv] full catalog CSV found — importing/updating banglashoppers products (no browser needed)…');
        const okBh = run('node', ['import-csv.js', 'data/banglashoppers-products.csv'], { STORE_SLUG, PRICE_MARKUP_PERCENT: '0', SYNC_STOCK });
        const aBh = await catalogCount(sb);
        log.info(`banglashoppers-csv: catalog ${bBh} -> ${aBh}${okBh ? '' : ' (import-csv exited non-zero)'}`);
      } else {
        log.warn('Run time budget too low — skipping the BanglaShoppers CSV import this run.');
      }
    }

    const portalCsv = path.join(__dirname, 'data', 'mohasagor-portal.csv');
    if (fs.existsSync(portalCsv)) {
      if (remainingMin() >= 10) {
        const bCsv = await catalogCount(sb);
        log.info('[mohasagor-csv] portal export found — importing/updating mohasagor products (no browser needed)…');
        const okCsv = run('node', ['import-csv.js', 'data/mohasagor-portal.csv'], { STORE_SLUG, SYNC_STOCK });
        const aCsv = await catalogCount(sb);
        log.info(`mohasagor-csv: catalog ${bCsv} -> ${aCsv}${okCsv ? '' : ' (import-csv exited non-zero)'}`);
      } else {
        log.warn('Run time budget too low — skipping the mohasagor CSV import this run.');
      }
    }
  }

  if (!RUN_CRAWL) {
    const after = await catalogCount(sb);
    log.info(`DONE: catalog "${STORE_SLUG}" ${before} -> ${after} (CSV-only sync)`);
    return;
  }

  for (const s of SUPPLIERS) {
    log.info(`=== supplier: ${s.id} ===`);
    let user = process.env[s.userEnv];
    let pass = process.env[s.passEnv];
    if (s.id === 'dropshipping-combd' && !(user && pass)) {
      /* r120: dropshipping.com.bd is Mohasagor Group's own marketplace — the same
         Mohasagor account usually works on both doors, so fall back to the
         MOHASAGOR_* secrets when DROPSHIPPING_* are absent (zero setup). */
      user = user || process.env.MOHASAGOR_USER;
      pass = pass || process.env.MOHASAGOR_PASS;
      if (user && pass) log.info(`DROPSHIPPING_* secrets absent — falling back to the MOHASAGOR_* credentials for ${s.id}.`);
    }
    if (user && pass) {
      const okLogin = run('node', ['login-auto.js', s.id], { LOGIN_USER: user, LOGIN_PASS: pass });
      if (!okLogin) log.warn(`Auto-login failed for ${s.id} — trying the saved session anyway.`);
    } else {
      log.warn(`No credentials for ${s.id} (${s.userEnv}/${s.passEnv}) — trying the saved session.`);
    }

    /* r135: the official API docs pages are login-only — the bot IS logged in
       here, so dump the docs into the log to capture the REAL base URL and
       endpoints (the earlier endpoint guesses never answered with rows). */
    if (s.id === 'mohasagor' || s.id === 'dropshipping-combd') {
      run('node', ['api-docs-dump.js', s.id]);
    }

    /* r121: dropshipping.com.bd has an OFFICIAL reseller API — try it FIRST
       (no browser, no blank pages, no bot-blocking). Only scrape if the API
       credentials are absent or the API imports nothing. */
    let apiDelivered = false;
    if (s.id === 'dropshipping-combd') {
      const hasApiCreds = !!(process.env.DROPSHIPPING_API_KEY && process.env.DROPSHIPPING_API_SECRET);
      if (hasApiCreds) {
        const bApi = await catalogCount(sb);
        const apiOk = run('node', ['import-api.js'], { STORE_SLUG });
        const aApi = await catalogCount(sb);
        log.info(`${s.id}: after API import ${bApi} -> ${aApi}${apiOk ? '' : ' (import-api exited non-zero)'}`);
        if (aApi - bApi > 0) apiDelivered = true;
        else log.info('API imported nothing — falling back to the browser scraper for this supplier.');
      } else {
        log.warn('No DROPSHIPPING_API_KEY/DROPSHIPPING_API_SECRET — using the browser scraper for dropshipping.com.bd.');
      }
    }
    if (apiDelivered) continue; /* API delivered — no browser needed at all */

    const b = await catalogCount(sb);
    const left = remainingMin();
    if (left < 5) { log.warn(`Run time budget (${RUN_BUDGET_MIN} min) exhausted — skipping ${s.id}; the next scheduled run continues.`); continue; }
    const ok = run('node', ['scraper.js'], { SCRAPE_URLS: s.url, STORE_SLUG, MAX_RUN_MINUTES: String(Math.min(left, 38)) });
    const a = await catalogCount(sb);
    log.info(`${s.id}: catalog ${b} -> ${a}${ok ? '' : ' (scraper exited non-zero)'}`);

    if (s.id === 'mohasagor' && a - b <= 0) {
      if (remainingMin() < 5) {
        log.warn('Run time budget exhausted — skipping the mohasagor portal-dump/CSV fallback this run.');
      } else {
        log.info('Scraper imported nothing — capturing the portal page state (body text / console errors / failed requests) into this log…');
        run('node', ['dump-portal.js'], { HEADFUL: '1' });
        log.info('Now trying the portal CSV export fallback…');
        run('node', ['import-csv.js'], { STORE_SLUG });
        const a2 = await catalogCount(sb);
        log.info(`${s.id}: after CSV fallback ${a} -> ${a2}`);
      }
    }
  }

  const after = await catalogCount(sb);
  log.info(`DONE: catalog "${STORE_SLUG}" ${before} -> ${after}`);
})().catch((e) => {
  log.err('sync-run failed: ' + (e && e.message));
  process.exit(1);
});
