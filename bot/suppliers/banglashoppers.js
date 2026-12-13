/**
 * suppliers/banglashoppers.js — adapter for https://www.banglashoppers.com
 * (public retail site, no login required). Import runs through the scraper's
 * SMART mode. Order placement is intentionally NOT enabled: checkout
 * selectors are null, so the bot never auto-places orders here until they are
 * recorded with Codegen.
 */
const base = require('./base');

module.exports = {
  id: 'banglashoppers',
  name: 'BanglaShoppers.com',
  codegenCommand: null,
  async placeOrder(ctx) { return base.placeOrder({ ...ctx, supplierId: this.id }); },
  async readStatuses(ctx) { return base.readStatuses({ ...ctx, supplierId: this.id }); },
  async needsLogin(ctx, sel) { return base.needsLogin(ctx, sel); }
};
