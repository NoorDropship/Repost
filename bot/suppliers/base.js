/**
 * suppliers/base.js — shared order-placement flow for every supplier portal.
 *
 * SAFETY RULES (this is how the bot avoids mistakes):
 *  1. A supplier is used ONLY if every required selector is filled in
 *     selectors/<id>.json. Missing selector -> order left untouched and the
 *     bot logs exactly which selector to record with Codegen.
 *  2. An order is sent ONLY if it has a customer name, phone, address and at
 *     least one product line (see lib/map-order.js missingFields).
 *  3. In dry-run mode the bot fills the whole form, screenshots it, and STOPS
 *     before the final submit click. Nothing is submitted, nothing is written
 *     to the database.
 */
const { shot } = require('../lib/browser');

class NeedsRecording extends Error {
  constructor(supplierId, missing) {
    super(`[${supplierId}] selectors not recorded yet: ${missing.join(', ')} — run \`npm run codegen:${supplierId === 'dropshipping-combd' ? 'dropshipping' : 'azan'}\` and copy them into bot/selectors/${supplierId}.json`);
    this.needsRecording = true;
  }
}

function requireSelectors(supplierId, sel, paths) {
  const missing = paths.filter((p) => {
    const v = p.split('.').reduce((o, k) => (o ? o[k] : null), sel);
    return v === null || v === undefined || v === '';
  });
  if (missing.length) throw new NeedsRecording(supplierId, missing);
}

const get = (o, p) => p.split('.').reduce((x, k) => (x ? x[k] : null), o);

async function safeFill(page, selector, value, label) {
  if (!selector || !value) { if (!selector) return false; return true; }
  const el = page.locator(selector).first();
  await el.waitFor({ state: 'visible', timeout: 15000 });
  await el.fill(String(value));
  return true;
}

async function safeClick(page, selector, label) {
  const el = page.locator(selector).first();
  await el.waitFor({ state: 'visible', timeout: 15000 });
  await el.click();
  return true;
}

/**
 * Generic order flow: search product -> open it -> qty -> add to cart ->
 * checkout -> customer info -> (dry-run stop) -> submit -> read order id.
 * Every click goes through the recorded selectors; nothing is guessed.
 */
async function placeOrder(ctx) {
  const { supplierId, sel, order, dryRun, log } = ctx;
  requireSelectors(supplierId, sel, [
    'productSearchUrlTemplate', 'product.searchInput', 'product.resultLink', 'product.addToCart',
    'checkout.name', 'checkout.phone', 'checkout.address', 'checkout.submitOrder'
  ]);

  const item = order.items[0]; // v1: first product line; multi-line support comes after this works
  const searchUrl = String(sel.productSearchUrlTemplate).replace('{query}', encodeURIComponent(item.title));
  log.info(`[${supplierId}] opening product search: ${searchUrl}`);
  const page = await ctx.context.newPage();
  try {
    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });

    await safeFill(page, sel.product.searchInput, item.title, 'search');
    await page.keyboard.press('Enter');
    await page.waitForLoadState('domcontentloaded');

    await safeClick(page, sel.product.resultLink, 'result');
    await page.waitForLoadState('domcontentloaded');

    if (sel.product.quantityInput) {
      try {
        const qi = page.locator(sel.product.quantityInput).first();
        await qi.waitFor({ state: 'visible', timeout: 5000 });
        await qi.fill(String(item.qty || 1));
      } catch (_) { log.warn(`[${supplierId}] quantity input not found — continuing with default qty`); }
    }
    await safeClick(page, sel.product.addToCart, 'add to cart');
    await page.waitForTimeout(1500);
    await shot(page, `${supplierId}-order-${order.id}-cart`);

    const checkoutUrl = get(sel, 'checkout.url');
    await page.goto(checkoutUrl || 'about:blank', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await safeFill(page, sel.checkout.name, order.name, 'name');
    await safeFill(page, sel.checkout.phone, order.phone, 'phone');
    await safeFill(page, sel.checkout.address, order.address, 'address');
    if (sel.checkout.note && order.note) { try { await safeFill(page, sel.checkout.note, order.note, 'note'); } catch (_) {} }
    await shot(page, `${supplierId}-order-${order.id}-form`);

    if (dryRun) {
      log.info(`[${supplierId}] DRY RUN — form filled for order ${order.id}, screenshot saved, NOT submitting.`);
      return { dryRun: true };
    }

    await safeClick(page, sel.checkout.submitOrder, 'submit');
    if (sel.checkout.successSelector) {
      await page.locator(sel.checkout.successSelector).first().waitFor({ state: 'visible', timeout: 30000 });
    } else {
      await page.waitForLoadState('domcontentloaded');
      await page.waitForTimeout(3000);
    }
    await shot(page, `${supplierId}-order-${order.id}-done`);

    let supplierOrderId = '';
    if (sel.checkout.orderIdSelector) {
      try { supplierOrderId = (await page.locator(sel.checkout.orderIdSelector).first().textContent()) || ''; } catch (_) {}
    }
    log.info(`[${supplierId}] order ${order.id} submitted. Supplier order id: ${supplierOrderId || '(not captured)'}`);
    return { dryRun: false, supplierOrderId: supplierOrderId.trim() };
  } finally {
    await page.close().catch(() => {});
  }
}

/** Read delivery statuses for orders already sent (Active/Delivered/Cancelled). */
async function readStatuses(ctx) {
  const { supplierId, sel, log } = ctx;
  if (!sel.ordersList || !sel.ordersList.url || !sel.ordersList.rowSelector || !sel.ordersList.statusSelector) {
    log.warn(`[${supplierId}] status sync skipped — record selectors ordersList.url / rowSelector / statusSelector with Codegen`);
    return [];
  }
  const page = await ctx.context.newPage();
  try {
    await page.goto(sel.ordersList.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    const rows = await page.locator(sel.ordersList.rowSelector).all();
    const out = [];
    for (const r of rows.slice(0, 100)) {
      let id = '', status = '';
      try { id = ((sel.ordersList.idSelector) ? ((await r.locator(sel.ordersList.idSelector).first().textContent()) || '') : (await r.textContent() || '')).trim(); } catch (_) {}
      try { status = ((await r.locator(sel.ordersList.statusSelector).first().textContent()) || '').trim(); } catch (_) {}
      if (id) out.push({ supplierOrderId: id, statusText: status });
    }
    return out;
  } finally {
    await page.close().catch(() => {});
  }
}

/** Best-effort login check: if we land on a login page, the session expired. */
async function needsLogin(ctx, sel) {
  const page = await ctx.context.newPage();
  try {
    await page.goto(sel.loginUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    const url = page.url();
    return url.includes('login') || url.includes('signin') || url.includes('auth');
  } catch (_) { return false; } finally { await page.close().catch(() => {}); }
}

module.exports = { placeOrder, readStatuses, needsLogin, requireSelectors, NeedsRecording };
