/**
 * suppliers/azan-wholesale.js — adapter for https://azanwholesale.com
 * All site-specific clicks come from selectors/azan-wholesale.json.
 */
const base = require('./base');

module.exports = {
  id: 'azan-wholesale',
  name: 'Azan Wholesale',
  codegenCommand: 'codegen:azan',
  async placeOrder(ctx) { return base.placeOrder({ ...ctx, supplierId: this.id }); },
  async readStatuses(ctx) { return base.readStatuses({ ...ctx, supplierId: this.id }); },
  async needsLogin(ctx, sel) { return base.needsLogin(ctx, sel); }
};
