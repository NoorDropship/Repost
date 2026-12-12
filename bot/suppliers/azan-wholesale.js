/**
 * suppliers/azan-wholesale.js — adapter for https://azanwholesale.com
 *
 * PREFERRED: official reseller API (azan-api.js). Azan BLOCKS automated
 * browsers, so when AZAN_APP_ID / AZAN_SECRET_KEY are set in bot/.env both
 * product import and order placement run entirely through the API — no
 * browser, no codegen, no selectors. Without keys it falls back to the
 * (unreliable) Playwright flow.
 */
const base = require('./base');
const azanApi = require('../azan-api');

module.exports = {
  id: 'azan-wholesale',
  name: 'Azan Wholesale',
  codegenCommand: 'codegen:azan',
  // bot.js skips launching a browser entirely when this returns true.
  apiReady() { return azanApi.configured(); },
  async placeOrder(ctx) {
    if (azanApi.configured()) {
      const r = await azanApi.placeOrder(ctx);
      if (r) return r;
      if (!ctx || !ctx.context) {
        throw new Error('Azan API is on but could not match the order items to catalog products (titles changed?). Re-run `npm run scrape` to re-import, or remove AZAN_APP_ID/AZAN_SECRET_KEY from .env to use the browser flow.');
      }
      // A browser context exists — fall through to the Playwright flow.
    }
    return base.placeOrder({ ...ctx, supplierId: this.id });
  },
  async readStatuses(ctx) { return base.readStatuses({ ...ctx, supplierId: this.id }); },
  async needsLogin(ctx, sel) { return base.needsLogin(ctx, sel); }
};
