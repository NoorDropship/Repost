/**
 * suppliers/mohasagor.js — adapter for https://mohasagor.com (Mohasagor Group;
 * same platform family as dropshipping.com.bd).
 * All site-specific clicks come from selectors/mohasagor.json.
 */
const base = require('./base');

module.exports = {
  id: 'mohasagor',
  name: 'Mohasagor.com',
  codegenCommand: 'codegen:mohasagor',
  async placeOrder(ctx) { return base.placeOrder({ ...ctx, supplierId: this.id }); },
  async readStatuses(ctx) { return base.readStatuses({ ...ctx, supplierId: this.id }); },
  async needsLogin(ctx, sel) { return base.needsLogin(ctx, sel); }
};
