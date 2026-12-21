const fs = require('fs');
const path = require('path');

const cache = new Map();

function norm(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s*[×x]\s*\d+\s*$/i, '')
    .replace(/[^a-z0-9\u0980-\u09ff]+/g, ' ')
    .trim();
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { current += '"'; i++; } else quoted = false;
      } else current += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(current); current = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(current);
      current = '';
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
  const match = String(link || '').match(/\/product\/([^/?#]+)/i);
  if (!match) return '';
  let slug = match[1];
  try { slug = decodeURIComponent(slug); } catch (_) {}
  slug = slug.replace(/-\d+$/, '').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  return slug.replace(/(^|\s)[a-z]/g, (letter) => letter.toUpperCase());
}

function objectsFromCsv(text) {
  const table = parseCsv(text);
  const headers = table.shift() || [];
  return table.map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] || ''])));
}

function entriesFor(supplierId) {
  if (cache.has(supplierId)) return cache.get(supplierId);
  const file = supplierId === 'mohasagor'
    ? path.join(__dirname, '..', 'data', 'mohasagor-portal.csv')
    : supplierId === 'banglashoppers'
      ? path.join(__dirname, '..', 'data', 'banglashoppers-products.csv')
      : null;
  const entries = new Map();
  if (!file || !fs.existsSync(file)) { cache.set(supplierId, entries); return entries; }
  const add = (title, link) => {
    const key = norm(title);
    if (!key || !link) return;
    if (!entries.has(key)) entries.set(key, new Set());
    entries.get(key).add(String(link));
  };
  for (const row of objectsFromCsv(fs.readFileSync(file, 'utf8'))) {
    if (supplierId === 'mohasagor') {
      const link = row['p-img-wrap href'];
      add(row['p-name'], link);
      add(titleFromLink(link), link);
    } else {
      add(row.title, row.link);
    }
  }
  cache.set(supplierId, entries);
  return entries;
}

function findSupplierUrl(supplierId, title) {
  const choices = entriesFor(supplierId).get(norm(title));
  if (!choices || choices.size !== 1) return '';
  return Array.from(choices)[0];
}

module.exports = { findSupplierUrl, norm, titleFromLink, parseCsv };
