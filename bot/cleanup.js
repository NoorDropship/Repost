/**
 * cleanup.js — removes junk left by earlier import runs from your store:
 *   - button/label rows that are not products ("Order Now", "Product Images", ...)
 *   - rows with no image
 *   - duplicate rows with the exact same title (keeps the oldest)
 *   - truncated duplicate rows (title is a cut-off prefix of a longer title,
 *     e.g. "Full sleeves double pocket Shi" vs "Full sleeves double pocket Shirt")
 *   - titles written in stylized fancy-font unicode (\u{1D400}-\u{1D7FF})
 *
 * DRY_RUN=true (default): only SHOWS what it would delete.
 * DRY_RUN=false: really deletes.
 *
 * Run:  npm run cleanup
 */
require('dotenv').config();
const { makeClient } = require('./lib/supabase');
const log = require('./lib/log');

const DRY_RUN = String(process.env.DRY_RUN || 'true').toLowerCase() !== 'false';
const STORE_SLUG = process.env.STORE_SLUG || '';
const JUNK_RE = /^(order now|buy now|add to cart|shop now|view more|see more|read more|learn more|product images|order|cart|checkout|home|login|register|sign in|search|more info|details|hot|new|sale|sold out|in stock)$/i;
// Titles written in stylized "fancy font" unicode (𝐂𝐨𝐭𝐭𝐨𝐧…) — unreadable junk from
// supplier font tricks; the scraper now normalizes these, so old ones are deletable.
const FANCY_RE = /[\u{1D400}-\u{1D7FF}]/u;

(async () => {
  const sb = makeClient();
  const { data: store, error } = await sb.from('stores').select('id, slug, store_name').eq('slug', STORE_SLUG).maybeSingle();
  if (error || !store) { log.err(`Store slug "${STORE_SLUG}" not found — set STORE_SLUG in bot/.env.`); process.exit(1); }
  const { data: prods, error: perr } = await sb.from('products').select('id, title, image_url, created_at').eq('store_id', store.id).order('created_at', { ascending: true });
  if (perr) { log.err('Could not read products:', perr.message); process.exit(1); }
  const rows = prods || [];
  log.info(`Store ${store.slug} (${store.store_name}): ${rows.length} product(s). DRY_RUN=${DRY_RUN}`);

  const titles = rows.map((r) => String(r.title || '').toLowerCase().replace(/\s+/g, ' ').trim());
  const doomed = new Set();
  const seenTitle = new Set();
  rows.forEach((r, i) => {
    if (doomed.has(r.id)) return;
    const title = String(r.title || '').trim();
    if (!title || JUNK_RE.test(title)) { doomed.add(r.id); log.info(`  DELETE (junk text): "${title}"`); return; }
    if (FANCY_RE.test(title)) { doomed.add(r.id); log.info(`  DELETE (stylized unicode title): "${title}"`); return; }
    if (!String(r.image_url || '').trim()) { doomed.add(r.id); log.info(`  DELETE (no image): "${title}"`); return; }
    if (seenTitle.has(titles[i])) { doomed.add(r.id); log.info(`  DELETE (duplicate title): "${title}"`); return; }
    seenTitle.add(titles[i]);
  });
  // Truncated copies: a title that is a cut-off prefix of a longer product title.
  for (let i = 0; i < rows.length; i++) {
    if (doomed.has(rows[i].id)) continue;
    const a = titles[i];
    if (a.length < 15) continue;
    for (let j = 0; j < rows.length; j++) {
      if (i === j || doomed.has(rows[j].id)) continue;
      if (titles[j].length > a.length && titles[j].startsWith(a)) {
        doomed.add(rows[i].id);
        log.info(`  DELETE (truncated copy of "${String(rows[j].title).trim()}"): "${String(rows[i].title).trim()}"`);
        break;
      }
    }
  }

  if (!doomed.size) { log.info('Nothing to clean — catalog is already tidy. ✔'); process.exit(0); }
  if (DRY_RUN) { log.info(`DRY RUN — would delete ${doomed.size} row(s). Set DRY_RUN=false in .env to delete for real.`); process.exit(0); }
  const ids = Array.from(doomed);
  const { error: delErr } = await sb.from('products').delete().in('id', ids);
  if (delErr) { log.err('Delete failed:', delErr.message); process.exit(1); }
  log.info(`Deleted ${ids.length} junk row(s). ✔ Catalog is clean.`);
  process.exit(0);
})();
