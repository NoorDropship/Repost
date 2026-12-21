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

const CODEGEN_CMD = { 'dropshipping-combd': 'dropshipping', 'azan-wholesale': 'azan', 'mohasagor': 'mohasagor', 'banglashoppers': 'banglashoppers' };

class NeedsRecording extends Error {
  constructor(supplierId, missing) {
    super(`[${supplierId}] selectors not recorded yet: ${missing.join(', ')} — run \`npm run codegen:${CODEGEN_CMD[supplierId] || supplierId}\` and copy them into bot/selectors/${supplierId}.json`);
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
  const { supplierId, sel, order, dryRun, log, configureCheckout } = ctx;
  const item = order.items[0] || {};
  const directUrl = /^https?:\/\//i.test(String(item.url || '')) ? String(item.url) : '';
  const required = ['product.addToCart', 'checkout.name', 'checkout.phone', 'checkout.address', 'checkout.submitOrder'];
  if (!directUrl) required.push('productSearchUrlTemplate', 'product.searchInput', 'product.resultLink');
  requireSelectors(supplierId, sel, required);

  const searchUrl = directUrl || String(sel.productSearchUrlTemplate).replace('{query}', encodeURIComponent(item.title || ''));
  log.info(`[${supplierId}] opening ${directUrl ? 'product' : 'product search'}: ${searchUrl}`);
  const page = await ctx.context.newPage();
  const pages = [page];
  const safeTitle = String(item.title || '').replace(/["\\]/g, '').trim();
  // Some portals open the product in a NEW TAB — follow the popup when that happens.
  const clickFollow = async (pg, selector, label) => {
    const popPromise = pg.waitForEvent('popup', { timeout: 6000 }).catch(() => null);
    await safeClick(pg, selector, label);
    const pop = await popPromise;
    if (pop) { pages.push(pop); try { await pop.waitForLoadState('domcontentloaded', { timeout: 15000 }); } catch (_) {} }
    return pop || pg;
  };
  try {
    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    log.info(`[${supplierId}] product page: ${page.url()}`);

    let work = page;
    if (!directUrl) {
      await safeFill(page, sel.product.searchInput, item.title, 'search');
      await page.keyboard.press('Enter');
      await page.waitForLoadState('domcontentloaded');
      const resultSel = String(sel.product.resultLink).replace('{title}', safeTitle);
      work = await clickFollow(page, resultSel, 'result');
      try { await work.waitForLoadState('domcontentloaded'); } catch (_) {}
    }

    if (sel.product.quantityInput) {
      try {
        const qi = work.locator(sel.product.quantityInput).first();
        await qi.waitFor({ state: 'visible', timeout: 5000 });
        await qi.fill(String(item.qty || 1));
      } catch (_) { log.warn(`[${supplierId}] quantity input not found — continuing with default qty`); }
    }
    if (sel.product.buyNow) {
      work = await clickFollow(work, sel.product.addToCart, 'buy now');
    } else {
      work = await clickFollow(work, sel.product.addToCart, 'add to cart');
    }
    log.info(`[${supplierId}] after product action: ${work.url()}`);
    await work.waitForTimeout(1500);
    await shot(work, `${supplierId}-order-${order.id}-cart`);

    // Where is checkout? Either a URL template with {productId}/{qty} (product id
    // is read from the page we landed on), a fixed checkout.url, or the click
    // above already took us to the checkout page — then we simply stay here.
    let checkoutUrl = null;
    if (sel.checkout && sel.checkout.urlTemplate) {
      const urlNow = work.url();
      const m = urlNow.match(/[?&]product=(\d+)/) || urlNow.match(/\/product\/(\d+)/);
      let pid = m ? m[1] : '';
      if (!pid) {
        try {
          const href = await work.locator('a[href*="product="]').first().getAttribute('href');
          const m2 = String(href || '').match(/product=(\d+)/);
          if (m2) pid = m2[1];
        } catch (_) {}
      }
      if (!pid) throw new Error(`[${supplierId}] could not find a product id on ${urlNow} — cannot build the checkout URL`);
      checkoutUrl = String(sel.checkout.urlTemplate).replace('{productId}', pid).replace('{qty}', String(item.qty || 1));
    } else {
      checkoutUrl = get(sel, 'checkout.url');
    }
    if (checkoutUrl && !/checkout/.test(work.url())) {
      await work.goto(checkoutUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    }
    await safeFill(work, sel.checkout.name, order.name, 'name');
    await safeFill(work, sel.checkout.phone, order.phone, 'phone');
    await safeFill(work, sel.checkout.address, order.address, 'address');
    if (sel.checkout.note && order.note) { try { await safeFill(work, sel.checkout.note, order.note, 'note'); } catch (_) {} }
    if (configureCheckout) await configureCheckout({ page: work, order, sel, log });
    await shot(work, `${supplierId}-order-${order.id}-form`);

    if (dryRun) {
      log.info(`[${supplierId}] DRY RUN — form filled for order ${order.id}, screenshot saved, NOT submitting.`);
      return { dryRun: true };
    }

    await safeClick(work, sel.checkout.submitOrder, 'submit');
    if (sel.checkout.successSelector) {
      await work.locator(sel.checkout.successSelector).first().waitFor({ state: 'visible', timeout: 30000 });
    } else {
      await work.waitForLoadState('domcontentloaded');
      await work.waitForTimeout(3000);
    }
    await shot(work, `${supplierId}-order-${order.id}-done`);

    let supplierOrderId = '';
    if (sel.checkout.orderIdSelector) {
      try { supplierOrderId = (await work.locator(sel.checkout.orderIdSelector).first().textContent()) || ''; } catch (_) {}
    }
    log.info(`[${supplierId}] order ${order.id} submitted. Supplier order id: ${supplierOrderId || '(not captured)'}`);
    return { dryRun: false, supplierOrderId: supplierOrderId.trim() };
  } finally {
    for (const p of pages) { try { await p.close(); } catch (_) {} }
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
    await page.goto(sel.sessionCheckUrl || sel.loginUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    const url = page.url();
    if (url.includes('login') || url.includes('signin') || url.includes('auth')) return true;
    if (!sel.sessionCheckUrl) return false;
    const password = page.locator('input[type="password"]').first();
    return await password.count() > 0 && await password.isVisible().catch(() => false);
  } catch (_) { return false; } finally { await page.close().catch(() => {}); }
}

module.exports = { placeOrder, readStatuses, needsLogin, requireSelectors, NeedsRecording };
