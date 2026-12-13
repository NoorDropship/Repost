/**
 * restore.js — brings back every product the stock check moved to the
 * archive store. One command:  npm run restore
 *
 * Moves all products from <STORE_SLUG>-archive back to <STORE_SLUG>.
 * If the catalog already has a product with the same title, the archive
 * copy is deleted instead (never duplicates).
 * Nothing is ever deleted unless a copy already exists in the catalog.
 */
require('dotenv').config();
const { makeClient } = require('./lib/supabase');
const log = require('./lib/log');

const STORE_SLUG = process.env.STORE_SLUG || '';

(async () => {
  if (!STORE_SLUG) { log.err('STORE_SLUG is empty — set it in bot/.env first.'); process.exit(1); }
  const sb = makeClient();

  const getStore = async (slug) => {
    const { data } = await sb.from('stores').select('id, slug, store_name').eq('slug', slug).maybeSingle();
    return data || null;
  };
  const catalog = await getStore(STORE_SLUG);
  if (!catalog) { log.err(`Store "${STORE_SLUG}" not found — check STORE_SLUG in bot/.env (should be catalog).`); process.exit(1); }
  const archive = await getStore(STORE_SLUG + '-archive');
  if (!archive) { log.info('No archive store exists — nothing to restore. ✔'); process.exit(0); }

  const loadAll = async (storeId) => {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from('products').select('id,title').eq('store_id', storeId).range(from, from + 999);
      if (error) { log.err('Could not read products:', error.message); process.exit(1); }
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return out;
  };

  const catalogRows = await loadAll(catalog.id);
  const archiveRows = await loadAll(archive.id);
  log.info(`Catalog "${catalog.slug}" has ${catalogRows.length} product(s); archive has ${archiveRows.length}.`);

  const norm = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const inCatalog = new Set(catalogRows.map((r) => norm(r.title)));
  let moved = 0, dropped = 0, failed = 0;
  for (const r of archiveRows) {
    try {
      if (inCatalog.has(norm(r.title))) {
        await sb.from('products').delete().eq('id', r.id); // catalog already has it
        dropped++;
      } else {
        await sb.from('products').update({ store_id: catalog.id }).eq('id', r.id);
        inCatalog.add(norm(r.title));
        moved++;
      }
    } catch (e) { failed++; log.warn(`Could not restore "${r.title}": ${e && e.message}`); }
  }
  log.info(`Restore done ✔ — ${moved} product(s) moved back to "${catalog.slug}", ${dropped} duplicate archive copy(ies) removed.${failed ? ` ${failed} failed (rerun npm run restore to retry).` : ''}`);
  log.info(`Catalog now holds ${catalogRows.length + moved} product(s).`);
})();
