/**
 * lib/map-order.js — turns a raw Dokkanio order row into the simple shape the
 * supplier adapters need. Column names can differ between databases, so every
 * field has fallbacks. Run `npm run check-db` to print your real column names;
 * if one of your columns is missing from a fallback list below, add it there.
 */
const pick = (o, keys) => {
  for (const k of keys) {
    const v = o ? o[k] : undefined;
    if (v !== undefined && v !== null && String(v).trim() !== '') return v;
  }
  return '';
};

function mapOrder(o) {
  const itemsRaw = pick(o, ['items', 'cart', 'products', 'order_items', 'lines']);
  let items = [];
  if (Array.isArray(itemsRaw)) items = itemsRaw;
  else if (typeof itemsRaw === 'string' && itemsRaw.trim().startsWith('[')) {
    try { items = JSON.parse(itemsRaw); } catch (_) { items = []; }
  }
  if (!items.length) {
    const t = pick(o, ['product_title', 'product', 'item_name', 'product_name']);
    if (t) items = [{ title: t, qty: Number(pick(o, ['quantity', 'qty'])) || 1, price: Number(pick(o, ['price', 'unit_price', 'amount'])) || 0 }];
  }
  return {
    id: o.id,
    name: String(pick(o, ['customer_name', 'name', 'full_name', 'shipping_name', 'recipient_name', 'receiver_name'])),
    phone: String(pick(o, ['phone', 'customer_phone', 'mobile', 'contact_phone', 'receiver_phone'])),
    address: String(pick(o, ['address', 'shipping_address', 'customer_address', 'delivery_address', 'full_address'])),
    note: String(pick(o, ['note', 'notes', 'order_note', 'comment'])),
    amount: Number(pick(o, ['amount', 'total', 'total_amount', 'grand_total'])) || 0,
    district: String(pick(o, ['district', 'city', 'shipping_city'])),
    payment_method: String(pick(o, ['payment_method', 'payment', 'payment_type'])),
    trx_id: String(pick(o, ['trx_id', 'transaction_id', 'trxid'])),
    items: items.map((it) => ({
      title: String(pick(it, ['title', 'name', 'product_title', 'product', 'product_name'])),
      qty: Number(pick(it, ['qty', 'quantity'])) || 1,
      price: Number(pick(it, ['price', 'unit_price'])) || 0,
      url: String(pick(it, ['url', 'link', 'product_url', 'supplier_url']))
    }))
  };
}

/** An order may only be sent when the customer basics are present. */
function missingFields(m) {
  const miss = [];
  if (!m.name) miss.push('customer name');
  if (!m.phone) miss.push('phone');
  if (!m.address) miss.push('address');
  if (!m.items.length || !m.items.some((i) => i.title)) miss.push('at least one product line');
  return miss;
}

module.exports = { mapOrder, missingFields };
