const fs = require('fs');
const path = require('path');
const log = require('./lib/log');

const norm = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]+/g, ' ').trim();

function parseCsv(text) {
  const rows = [];
  let row = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { current += '"'; i++; }
        else quoted = false;
      } else current += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(current); current = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(current); current = '';
      if (row.length > 1 || row[0]) rows.push(row);
      row = [];
    } else current += char;
  }
  if (current || row.length) {
    row.push(current);
    if (row.length > 1 || row[0]) rows.push(row);
  }
  return rows;
}

function titleFromLink(link) {
  const match = String(link || '').match(/\/product\/([^/?#]+)/i) || String(link || '').match(/\/([^/?#]+)\.html?(?:[?#]|$)/i);
  if (!match) return '';
  let slug = match[1];
  try { slug = decodeURIComponent(slug); } catch (_) {}
  slug = slug.replace(/-\d+$/, '').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  return slug.replace(/(^|\s)[a-z]/g, (letter) => letter.toUpperCase());
}

function readSupplierRows(file, supplier) {
  const table = parseCsv(fs.readFileSync(file, 'utf8'));
  if (!table.length) return [];
  const header = table[0].map((value) => String(value || '').toLowerCase().replace(/^\ufeff/, '').trim());
  const index = (...names) => header.findIndex((value) => names.includes(value));
  const titleIndex = supplier === 'mohasagor' ? index('p-name', 'title', 'name') : index('title', 'name', 'product');
  const linkIndex = supplier === 'mohasagor' ? index('p-img-wrap href', 'link', 'url', 'product_url') : index('link', 'url', 'product_url');
  const imageIndex = supplier === 'mohasagor' ? index('p-img-wrap src', 'image', 'image_url') : index('image', 'image_url', 'img');
  const descriptionIndex = supplier === 'mohasagor' ? index('description', 'details', 'desc') : index('description', 'details', 'desc');
  const rows = [];
  for (let i = 1; i < table.length; i++) {
    const cells = table[i];
    const get = (position) => position >= 0 ? String(cells[position] || '').trim() : '';
    let title = get(titleIndex);
    const link = get(linkIndex);
    if (!title || !link) continue;
    const slugTitle = titleFromLink(link);
    if (slugTitle && (slugTitle.length >= title.length || title.length >= 34)) title = slugTitle;
    rows.push({ title, link, image: get(imageIndex), description: get(descriptionIndex), supplier });
  }
  return rows;
}

function decodeEntities(value) {
  return String(value || '').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity) => {
    const lower = entity.toLowerCase();
    if (lower === 'amp') return '&';
    if (lower === 'lt') return '<';
    if (lower === 'gt') return '>';
    if (lower === 'quot') return '"';
    if (lower === 'apos') return "'";
    if (lower === 'nbsp') return ' ';
    const number = lower.startsWith('#x') ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10);
    return Number.isFinite(number) && number >= 0 && number <= 0x10ffff ? String.fromCodePoint(number) : match;
  });
}

function cleanText(value) {
  return decodeEntities(String(value || '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4000);
}

function jsonLdBlocks(html) {
  const blocks = [];
  for (const match of String(html || '').matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { blocks.push(JSON.parse(match[1].trim())); } catch (_) {}
  }
  return blocks;
}

function findJsonLd(root, predicate) {
  const pending = [root];
  while (pending.length) {
    const item = pending.pop();
    if (!item) continue;
    if (Array.isArray(item)) { pending.push(...item); continue; }
    if (typeof item !== 'object') continue;
    if (predicate(item)) return item;
    pending.push(...Object.values(item));
  }
  return null;
}

function jsonLdType(item) {
  return Array.isArray(item['@type']) ? item['@type'] : [item['@type']];
}

function productJsonLd(html) {
  for (const block of jsonLdBlocks(html)) {
    const product = findJsonLd(block, (item) => jsonLdType(item).includes('Product') && item.description);
    if (product) return product;
  }
  return null;
}

function productFromJsonLd(html) {
  const product = productJsonLd(html);
  return product ? cleanText(product.description) : '';
}

function metaDescription(html) {
  for (const match of String(html || '').matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    if (!/name=["']description["']/i.test(tag)) continue;
    const content = tag.match(/content=["']([^"']*)["']/i);
    if (content) return cleanText(content[1]);
  }
  return '';
}

function shippingFromJsonLd(product) {
  if (!product) return '';
  const container = findJsonLd(product, (item) => item.shippingDetails) || product;
  const details = container.shippingDetails ? (Array.isArray(container.shippingDetails) ? container.shippingDetails : [container.shippingDetails]) : [];
  const parts = details.map((detail) => {
    if (!detail || typeof detail !== 'object') return '';
    const rate = detail.shippingRate && detail.shippingRate.value;
    const currency = detail.shippingRate && detail.shippingRate.currency;
    const time = detail.deliveryTime || {};
    const transit = time.transitTime || time.handlingTime || {};
    const min = transit.minValue === undefined || transit.minValue === null ? null : Number(transit.minValue);
    const max = transit.maxValue === undefined || transit.maxValue === null ? null : Number(transit.maxValue);
    const unit = String(transit.unitCode || 'DAY').toUpperCase();
    const days = Number.isFinite(min) && Number.isFinite(max) ? `${min === max ? min : `${min}–${max}`} ${unit === 'DAY' ? 'day' : unit.toLowerCase()}${max === 1 ? '' : 's'}` : '';
    const price = rate === undefined || rate === null || rate === '' ? '' : currency === 'BDT' ? `৳${rate}` : `${rate} ${currency || ''}`.trim();
    return [price, days].filter(Boolean).join(' · ');
  }).filter(Boolean);
  return cleanText(parts.join('; '));
}

function faqShippingFromHtml(html) {
  for (const block of jsonLdBlocks(html)) {
    const question = findJsonLd(block, (item) => jsonLdType(item).includes('Question') && /deliver|shipping|nationwide/i.test(String(item.name || '')));
    if (!question) continue;
    const answer = question.acceptedAnswer;
    const text = Array.isArray(answer) ? answer.map((entry) => entry && entry.text).filter(Boolean).join(' ') : answer && answer.text;
    if (text) return cleanText(text);
  }
  return '';
}

function htmlProductDescription(html) {
  const match = String(html || '').match(/<([a-z0-9]+)[^>]*class=["'][^"']*product-description[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i);
  return match ? cleanText(match[2]) : '';
}

function shippingFromHtml(html, product) {
  const specification = String(html || '').match(/<([a-z0-9]+)[^>]*class=["'][^"']*single_product_specification_list[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i);
  return shippingFromJsonLd(product) || (specification ? cleanText(specification[2]) : '') || faqShippingFromHtml(html);
}

function ingredientsFromDescription(description) {
  const text = String(description || '');
  const labeled = text.match(/(?:ingredients?|materials?|composition|fabric)\s*[:\-]\s*([^.!\n]{1,500})/i);
  if (labeled) return cleanText(labeled[1]);
  const containing = text.match(/(?:containing|contains|with)\s+[^.!\n]{1,300}?ingredients?\b/i);
  return containing ? cleanText(containing[0]) : '';
}

function extractProductPage(html) {
  const product = productJsonLd(html);
  const description = cleanText(product && product.description) || htmlProductDescription(html) || metaDescription(html);
  return { description, shipping: shippingFromHtml(html, product), ingredients: ingredientsFromDescription(description) };
}

async function fetchProductDetails(link, fetchImpl) {
  const response = await fetchImpl(link, { headers: { 'User-Agent': 'Mozilla/5.0 DokkanioProductDetails' }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) return null;
  return extractProductPage(await response.text());
}

function serializeDetails(details) {
  const sections = [];
  const description = cleanText(details.description).replace(/^Details:\s*/i, '');
  if (description) sections.push(`Details: ${description}`);
  const ingredients = cleanText(details.ingredients || ingredientsFromDescription(description));
  if (ingredients) sections.push(`Ingredients & Materials: ${ingredients}`);
  const shipping = cleanText(details.shipping);
  if (shipping) sections.push(`Shipping: ${shipping}`);
  return sections.join('\n\n');
}

async function fetchStoreProducts(sb, storeId) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('products').select('id,store_id,title,image_url,description').eq('store_id', storeId).range(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
}

async function main(options = {}) {
  let sb = options.sb;
  if (!sb) {
    require('dotenv').config();
    const { makeClient } = require('./lib/supabase');
    sb = makeClient();
  }
  const apply = options.apply === undefined ? process.argv.includes('--apply') || String(process.env.DETAILS_APPLY || '').toLowerCase() === 'true' : options.apply;
  const requestedLimit = options.limit === undefined ? Number(process.env.DETAILS_LIMIT || 50) : Number(options.limit);
  const limit = Number.isFinite(requestedLimit) && requestedLimit >= 0 ? Math.floor(requestedLimit) : 50;
  const allStores = options.allStores === undefined ? String(process.env.DETAILS_ALL_STORES || '').toLowerCase() === 'true' : options.allStores;
  const fetchImpl = options.fetch || fetch;
  const { data: catalog, error: catalogError } = await sb.from('stores').select('id,slug').eq('slug', 'catalog').maybeSingle();
  if (catalogError || !catalog) throw new Error('Catalog store was not found');
  let stores = [catalog];
  if (allStores) {
    const { data, error } = await sb.from('stores').select('id,slug').neq('slug', 'catalog-archive');
    if (error) throw error;
    stores = data || stores;
  }
  const dbRows = [];
  for (const store of stores) dbRows.push(...await fetchStoreProducts(sb, store.id));
  const titleMap = new Map();
  const imageMap = new Map();
  const add = (map, key, row) => {
    if (!key) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  };
  for (const row of dbRows) {
    add(titleMap, norm(row.title), row);
    add(imageMap, String(row.image_url || '').trim(), row);
  }
  const supplierRows = options.supplierRows || [
    ...readSupplierRows(path.join(__dirname, 'data', 'banglashoppers-products.csv'), 'banglashoppers'),
    ...readSupplierRows(path.join(__dirname, 'data', 'mohasagor-portal.csv'), 'mohasagor')
  ];
  const selected = limit > 0 ? supplierRows.slice(0, limit) : supplierRows;
  const fetchAll = options.fetchAll === undefined ? String(process.env.DETAILS_FETCH || 'all').toLowerCase() !== 'missing' : options.fetchAll;
  const fetchedDetails = new Map();
  let fetchFailed = 0;
  for (let from = 0; from < selected.length; from += 4) {
    const batch = selected.slice(from, from + 4);
    const results = await Promise.all(batch.map(async (supplier) => {
      if (!supplier.link || (!fetchAll && cleanText(supplier.description))) return null;
      try {
        const details = await fetchProductDetails(supplier.link, fetchImpl);
        if (!details) fetchFailed += 1;
        return details;
      } catch (_) { fetchFailed += 1; return null; }
    }));
    results.forEach((details, index) => { if (details) fetchedDetails.set(batch[index], details); });
  }
  const updates = new Map();
  const reviewed = new Set();
  let changed = 0;
  let failed = 0;
  let ambiguous = 0;
  for (const supplier of selected) {
    const csvDescription = cleanText(supplier.description);
    const fetched = fetchedDetails.get(supplier);
    let details = fetched ? {
      description: fetched.description || csvDescription,
      shipping: fetched.shipping || '',
      ingredients: fetched.ingredients || ingredientsFromDescription(fetched.description) || ingredientsFromDescription(csvDescription)
    } : { description: csvDescription, shipping: '', ingredients: '' };
    details.ingredients = details.ingredients || ingredientsFromDescription(details.description);
    const description = serializeDetails(details);
    if (!description) continue;
    const matches = new Map();
    const addMatches = (rows) => (rows || []).forEach((row) => matches.set(row.id, row));
    const imageMatches = imageMap.get(String(supplier.image || '').trim()) || [];
    const titleMatches = new Map();
    (titleMap.get(norm(supplier.title)) || []).forEach((row) => titleMatches.set(row.id, row));
    (titleMap.get(norm(titleFromLink(supplier.link))) || []).forEach((row) => titleMatches.set(row.id, row));
    const supplierTitles = new Set([norm(supplier.title), norm(titleFromLink(supplier.link))].filter(Boolean));
    const imageTitleMatches = imageMatches.filter((row) => supplierTitles.has(norm(row.title)));
    const identifiedMatches = imageTitleMatches.length ? imageTitleMatches : imageMatches;
    if (identifiedMatches.length) {
      addMatches(identifiedMatches);
    } else {
      const candidates = Array.from(titleMatches.values());
      const catalogCandidates = candidates.filter((row) => row.store_id === catalog.id);
      const unique = catalogCandidates.length ? catalogCandidates : candidates;
      if (unique.length === 1) addMatches(unique);
      else if (unique.length > 1) ambiguous += 1;
    }
    for (const row of matches.values()) {
      if (reviewed.has(row.id)) continue;
      reviewed.add(row.id);
      if (row.store_id !== catalog.id && String(row.description || '').trim()) continue;
      if (String(row.description || '') === description) continue;
      changed += 1;
      if (apply) updates.set(row.id, { id: row.id, patch: { description } });
    }
  }
  const pendingUpdates = Array.from(updates.values());
  for (let from = 0; apply && from < pendingUpdates.length; from += 20) {
    const batch = pendingUpdates.slice(from, from + 20);
    const results = await Promise.all(batch.map(async (item) => {
      try { return await sb.from('products').update(item.patch).eq('id', item.id); }
      catch (error) { return { error }; }
    }));
    results.forEach((result, index) => {
      if (result && result.error) { failed += 1; log.warn(`Could not update product ${batch[index].id}: ${result.error.message}`); }
    });
  }
  log.info(`Product details ${apply ? 'apply' : 'review'}: ${selected.length} supplier row(s) checked, ${changed} description change(s) ${apply ? 'attempted' : 'recommended'}, ${failed} update failure(s), ${ambiguous} ambiguous match(es) skipped, ${fetchFailed} page fetch failure(s).`);
  if (!apply) log.info('Dry run only. Use --apply to save descriptions, or set DETAILS_LIMIT=0 to process every supplier row.');
  if (failed) throw new Error(`${failed} product detail update(s) failed`);
}

if (require.main === module) {
  main().catch((error) => {
    log.err(`Product details failed: ${error && error.message ? error.message : error}`);
    process.exit(1);
  });
}

module.exports = { parseCsv, titleFromLink, readSupplierRows, cleanText, extractProductPage, serializeDetails, fetchProductDetails, shippingFromHtml, ingredientsFromDescription, main };
