/**
 * suppliers/dropshipping-combd.js — adapter for https://dropshipping.com.bd
 * All site-specific clicks come from selectors/dropshipping-combd.json.
 */
const base = require('./base');

module.exports = {
  id: 'dropshipping-combd',
  name: 'Dropshipping.com.bd',
  codegenCommand: 'codegen:dropshipping',
  async placeOrder(ctx) { return base.placeOrder({ ...ctx, supplierId: this.id }); },
  async readStatuses(ctx) { return base.readStatuses({ ...ctx, supplierId: this.id }); },
  async needsLogin(ctx, sel) { return base.needsLogin(ctx, sel); }
};
