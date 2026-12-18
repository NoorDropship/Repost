/**
 * suppliers/banglashoppers.js — adapter for https://www.banglashoppers.com
 * (public retail site, NO login needed). Import runs through the scraper's
 * SMART mode or `npm run import-csv` with a pre-built BanglaShoppers CSV.
 *
 * r199: search-side selectors are pre-filled from verified site evidence
 * (search URL /search?q={query}, search box #header-search, Add to Cart
 * button, quantity input). The search RESULTS grid is rendered client-side,
 * so product.resultLink and every checkout.* selector stay null until they
 * are recorded once with `npm run codegen:banglashoppers` — no login, just
 * click through a test order. Until then the bot NEVER auto-places orders
 * here (requireSelectors blocks with a clear log message; nothing is guessed).
 */
const base = require('./base');

module.exports = {
  id: 'banglashoppers',
  name: 'BanglaShoppers.com',
  codegenCommand: 'banglashoppers',
  async placeOrder(ctx) { return base.placeOrder({ ...ctx, supplierId: this.id }); },
  async readStatuses(ctx) { return base.readStatuses({ ...ctx, supplierId: this.id }); },
  async needsLogin(ctx, sel) { return base.needsLogin(ctx, sel); }
};
