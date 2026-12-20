const log = require('./lib/log');

const norm = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]+/g, ' ').trim();
const imageKey = (value) => String(value || '').trim();

function normalizeFancy(value) {
  let out = '';
  for (const ch of String(value || '')) {
    const cp = ch.codePointAt(0);
    if (cp === 0x210e) { out += 'h'; continue; }
    if (cp >= 0x1d7ce && cp <= 0x1d7ff) { out += String((cp - 0x1d7ce) % 10); continue; }
    if (cp >= 0x1d400 && cp <= 0x1d7ff) {
      const pos = (cp - 0x1d400) % 52;
      out += pos < 26 ? String.fromCharCode(65 + pos) : String.fromCharCode(97 + pos - 26);
      continue;
    }
    out += ch;
  }
  return out;
}

function titleJunk(value) {
  let text = String(value || '');
  const cut = text.search(/(?:\d+\s*%\s*off|\(reviews?\b|\d(?:\.\d+)?\s*\/\s*5\b|\bout of 5\b|\brated\s+\d)/i);
  if (cut > 0) text = text.slice(0, cut);
  return text
    .replace(/rated\s+\d+(?:\.\d+)?\s+out\s+of\s+5(?:\s+from\s+\d+\s+reviews?)?/gi, ' ')
    .replace(/\d+(?:\.\d+)?\s*\/\s*5/g, ' ')
    .replace(/\(reviews?\)\s*[:\-]?\s*\d*/gi, ' ')
    .replace(/\d+\s*%\s*off/gi, ' ')
    .replace(/[-\u2013\u2014.\u00b7|:,]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanTitle(value) {
  let text = titleJunk(normalizeFancy(value));
  text = text.replace(/\bSold\b[\s\S]*$/i, ' ');
  text = text.replace(/\bsold\s*[\d\u0980-\u09ff,]+/gi, ' ');
  const price = text.match(/(?:৳|\bTk\b|\bTK\b|\bটাকা\b)/);
  if (price) text = text.slice(0, price.index);
  text = text.replace(/[\d,]+\.\d{1,2}\s*$/, ' ');
  text = text.replace(/[-\u2013\u2014.·|:]+\s*$/, ' ');
  return text.replace(/\s+/g, ' ').trim().slice(0, 300);
}

function broadCat(raw) {
  const text = String(raw || '').toLowerCase();
  if (!text) return '';
  const has = (...words) => words.some((word) => text.includes(word));
  if (has('cat food', 'cat treat', 'cat litter', 'kitten food')) return 'Cat Food';
  if (has('perfume', 'fragrance', 'attar', 'cologne', 'eau de')) return 'Perfumes';
  if (has('pet ', 'dog ', 'dog food', 'bird ', 'aquarium', 'pet supplies')) return 'Pet Supplies';
  if (has('lip tint', 'lipstick', 'lip gloss', 'lip cream', 'lip balm', 'mascara', 'eyeliner', 'eyelash', 'lash glue', 'blush', 'concealer', 'foundation', 'toner', 'serum', 'face mask', 'sheet mask', 'mud mask', 'makeup')) return 'Health & Beauty';
  if (has('baby', 'diaper', 'nappy', 'maternity', 'breast pump', 'nursing', 'feeding bottle', 'pacifier', 'stroller', 'pram', 'newborn', 'infant', 'mom ', "mom's", 'mother', 'শিশু', 'বেবি')) return 'Mom & Baby';
  if (has('women', 'ladies', 'saree', 'sari', 'salwar', 'borka', 'burka', 'abaya', 'girl', 'kameez', 'three piece', '3 piece', 'lehenga', 'gown', 'kurti', 'frock', 'anarkali', 'hijab', 'sharara', 'shalwar', 'sharee', 'ghagra', 'বোরকা', 'বুরকা', 'শাড়ি', 'সালোয়ার', 'কামিজ', 'লেহেঙ্গা', 'থ্রি পিস') && !has('baby', 'kid', 'child', 'toy', 'doll')) return 'Women';
  const menish = has('men', "men's", 'shirt', 't-shirt', 'tshirt', 'pant', 'trouser', 'jeans', 'panjabi', 'punjabi', 'hoodie', 'jacket', 'sweater', 'boxer', 'trunks', 'undergarment', 'sock', 'boy', 'clothing', 'fashion', 'lungi', 'payjama', 'pajama', 'pyjama', 'kabli', 'sherwani', 'genji', 'gents', 'fatua') && !has('supplement', 'complement', 'instrument', 'element', 'cement', 'ornament', 'document', 'achievement', 'moment', 'recommend');
  if (menish) return 'Men';
  if (has('kid', 'toy', 'doll', 'child')) return 'Kids & Toys';
  if (has('electronic', 'gadget', 'mobile', 'phone', 'earphone', 'headphone', 'neckband', 'speaker', 'charger', 'cable', 'power bank', 'smart watch', 'bluetooth', 'tv', 'computer', 'laptop', 'mouse', 'keyboard', 'camera', 'turbo fan', 'handheld fan', 'portable fan', 'electric fan', 'standing fan', 'table fan', 'ceiling fan', 'electric', 'led', 'lcd', 'tablet', 'bulb', 'light')) return 'Electronics';
  if (has('home', 'kitchen', 'appliance', 'bed sheet', 'bedsheet', 'bedding', 'blanket', 'dining', 'cook', 'blender', 'furniture', 'decor', 'lifestyle', 'bottle', 'flask', 'curtain', 'air wick', 'freshmatic', 'table cloth', 'tablecloth', 'portable juicer', 'crusher juicer') || /\b(pot|pan|mug)\b/.test(text)) return 'Home & Kitchen';
  if (has('beauty', 'health', 'cosmetic', 'skin', 'hair', 'cream', 'lotion', 'soap', 'perfume', 'fragrance', 'grooming', 'shav', 'oral', 'dental', 'medicine', 'serum', 'sunscreen', 'makeup', 'lipstick', 'lip gloss', 'mascara', 'eyeliner', 'foundation', 'blush', 'concealer', 'nail', 'shampoo', 'conditioner', 'vitamin', 'supplement', 'toothpaste', 'sanitary', 'feminine', 'wellness', 'lenses', 'shower', 'bath &', 'body wash', 'talcum', 'deodorant', 'micellar', 'moisturizer', 'moisturiser', 'moisturizing', 'moisturising')) return 'Health & Beauty';
  if (has('food', 'snack', 'drink', 'tea', 'coffee', 'honey', 'cooking oil', 'spice', 'grocery', 'masala', 'ghee')) return 'Food';
  if (has('bag', 'shoe', 'sandals', 'slipper', 'wallet', 'backpack', 'leather')) return 'Bags & Shoes';
  if (has('jewel', 'jewellery', 'jewelry', 'necklace', 'earring', 'bangle', 'pendant', 'anklet', 'bracelet', 'mangalsutra', 'nose pin', 'toe ring')) return 'Jewelry';
  if (has('watch', 'belt', 'sunglass', 'ornament', 'cap', 'hat', 'glass')) return 'Accessories';
  if (has('winter', 'scarf', 'muffler', 'glove', 'shawl')) return 'Winter';
  if (has('mystery', 'lucky box', 'surprise box', 'blind box', 'random gift')) return 'Other';
  return '';
}

function womenSubOf(value) {
  const text = String(value || '').toLowerCase();
  const has = (...words) => words.some((word) => text.includes(word));
  if (has('borka', 'burka', 'boorka', 'abaya', 'hijab', 'niqab', 'বোরকা', 'বুরকা', 'হিজাব')) return 'Borka & Abaya';
  if (has('saree', 'sari', 'lehenga', 'শাড়ি', 'লেহেঙ্গা')) return 'Saree & Lehenga';
  if (has('salwar', 'kameez', 'three piece', '3 piece', 'সালোয়ার', 'কামিজ', 'থ্রি পিস')) return 'Salwar & Kameez';
  return '';
}

function undergarmentSubOf(value) {
  return /\b(underwear|undergarments?|innerwear|panty|panties|lingerie|boxers?|briefs|trunks|thongs?|bikini|stockings|bras?|vest pack|sleepwear|nightwear)\b/i.test(String(value || '')) ? 'Undergarments' : '';
}

function categoryFor(row, title) {
  const rawParts = String(row.category || '').split('|');
  const rawBroad = broadCat(rawParts[0]);
  const titleBroad = broadCat(title);
  const titleWins = titleBroad && titleBroad !== 'Other' && titleBroad !== rawBroad;
  let broad = titleWins ? titleBroad : rawBroad || titleBroad || 'Other';
  let sub = titleWins ? '' : String(rawParts[1] || '').trim();
  if (broad === 'Women') sub = womenSubOf(title) || (undergarmentSubOf(title) ? 'Undergarments' : '');
  else if (undergarmentSubOf(title)) sub = 'Undergarments';
  else if (!sub || sub.length > 40 || sub.toLowerCase() === broad.toLowerCase()) sub = '';
  const subBroad = sub ? broadCat(sub) : '';
  if (subBroad && subBroad !== broad) return subBroad;
  return sub ? `${broad}|${sub}` : broad;
}

function stockFor(row, archived, active, isCatalog) {
  const titleKey = norm(row.title);
  const image = imageKey(row.image_url);
  const isArchived = archived.has(titleKey) || (image && archived.has(image));
  const isActive = active.has(titleKey) || (image && active.has(image));
  if (isArchived) return { stock: 0, stock_status: 'out_of_stock' };
  if (!isCatalog && row.stock_status && /out[ _-]*of[ _-]*stock|unavailable|archived|inactive|stock[ _-]*out/i.test(String(row.stock_status))) return {};
  if (isCatalog || isActive) {
    if (row.stock !== undefined && row.stock !== null && Number(row.stock) <= 0) return { stock: 0, stock_status: 'out_of_stock' };
    return { stock: row.stock === undefined || row.stock === null ? undefined : Number(row.stock), stock_status: 'in_stock' };
  }
  return {};
}

async function fetchStore(sb, storeId, archive = false) {
  const variants = archive ? ['id,store_id,title,image_url'] : ['id,store_id,title,category,image_url,stock,stock_status', 'id,store_id,title,category,image_url', 'id,store_id,title,image_url'];
  let lastError = null;
  for (const columns of variants) {
    const rows = [];
    let pageError = null;
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from('products').select(columns).eq('store_id', storeId).range(from, from + 999);
      if (error) { pageError = error; break; }
      rows.push(...(data || []));
      if (!data || data.length < 1000) return { rows, columns };
    }
    if (pageError && rows.length) throw pageError;
    lastError = pageError || lastError;
  }
  throw lastError || new Error(`Could not read products for store ${storeId}`);
}

async function main(options = {}) {
  let sb = options.sb;
  if (!sb) {
    require('dotenv').config();
    const { makeClient } = require('./lib/supabase');
    sb = makeClient();
  }
  const apply = options.apply === undefined ? process.argv.includes('--apply') || String(process.env.CATALOG_QUALITY_APPLY || '').toLowerCase() === 'true' : options.apply;
  const storeSlug = options.storeSlug || process.env.CATALOG_QUALITY_STORE || 'catalog';
  const allStores = options.allStores === undefined ? String(process.env.CATALOG_QUALITY_ALL_STORES || '').toLowerCase() === 'true' : options.allStores;
  const { data: catalog, error: catalogError } = await sb.from('stores').select('id,slug').eq('slug', storeSlug).maybeSingle();
  if (catalogError || !catalog) throw new Error(`Catalog store ${storeSlug} was not found`);
  const { data: archive } = await sb.from('stores').select('id,slug').eq('slug', `${storeSlug}-archive`).maybeSingle();
  const catalogData = await fetchStore(sb, catalog.id);
  const archiveData = archive ? await fetchStore(sb, archive.id, true) : { rows: [] };
  const archived = new Set();
  const active = new Set();
  for (const row of archiveData.rows) {
    if (norm(row.title)) archived.add(norm(row.title));
    if (norm(cleanTitle(row.title))) archived.add(norm(cleanTitle(row.title)));
    if (imageKey(row.image_url)) archived.add(imageKey(row.image_url));
  }
  for (const row of catalogData.rows) {
    if (norm(row.title)) active.add(norm(row.title));
    if (norm(cleanTitle(row.title))) active.add(norm(cleanTitle(row.title)));
    if (imageKey(row.image_url)) active.add(imageKey(row.image_url));
  }
  let stores = [catalog];
  if (allStores) {
    const { data: all, error } = await sb.from('stores').select('id,slug').neq('slug', `${storeSlug}-archive`);
    if (!error && Array.isArray(all)) stores = all;
  }
  const hasStockColumns = catalogData.columns.includes('stock') && catalogData.columns.includes('stock_status');
  const hasCategoryColumn = catalogData.columns.includes('category');
  let reviewed = 0;
  let changed = 0;
  let failed = 0;
  const updates = [];
  for (const store of stores) {
    const isCatalog = store.id === catalog.id;
    const data = isCatalog ? catalogData : await fetchStore(sb, store.id);
    for (const row of data.rows) {
      reviewed += 1;
      const title = isCatalog ? cleanTitle(row.title) : String(row.title || '').trim();
      if (!title) continue;
      const patch = {};
      if (isCatalog) {
        if (title !== String(row.title || '')) patch.title = title;
        if (hasCategoryColumn) {
          const category = categoryFor(row, title);
          if (category !== String(row.category || '')) patch.category = category;
        }
      }
      if (hasStockColumns) {
        const stock = stockFor(row, archived, active, isCatalog);
        for (const key of ['stock', 'stock_status']) {
          if (stock[key] !== undefined && stock[key] !== row[key]) patch[key] = stock[key];
        }
      }
      if (!Object.keys(patch).length) continue;
      changed += 1;
      if (apply) updates.push({ id: row.id, patch });
    }
  }
  for (let from = 0; apply && from < updates.length; from += 20) {
    const batch = updates.slice(from, from + 20);
    const results = await Promise.all(batch.map(async (item) => {
      try { return await sb.from('products').update(item.patch).eq('id', item.id); }
      catch (error) { return { error }; }
    }));
    results.forEach((result, index) => {
      if (result && result.error) {
        failed += 1;
        log.warn(`Could not update product ${batch[index].id}: ${result.error.message}`);
      }
    });
    if (from % 1000 === 0) log.info(`Catalog quality: attempted ${Math.min(from + batch.length, updates.length)} / ${updates.length} update(s)`);
  }
  log.info(`Catalog quality ${apply ? 'apply' : 'review'}: ${reviewed} product(s) reviewed, ${changed} change(s) ${apply ? 'attempted' : 'recommended'}, ${failed} failure(s).`);
  if (!hasStockColumns) log.warn('Optional stock/stock_status columns are not present; archive matching still runs, but stock fields were not written.');
  if (!apply) log.info('Dry run only. Re-run with --apply to save the recommended changes.');
  if (failed) throw new Error(`${failed} catalog quality update(s) failed`);
}

if (require.main === module) {
  main().catch((error) => {
    log.err(`Catalog quality failed: ${error && error.message ? error.message : error}`);
    process.exit(1);
  });
}

module.exports = { cleanTitle, normalizeFancy, titleJunk, broadCat, categoryFor, stockFor, fetchStore, main, norm };
