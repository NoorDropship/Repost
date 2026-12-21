const fs = require('fs');
const path = require('path');
const log = require('./lib/log');
const { launch } = require('./lib/browser');
const suppliers = require('./suppliers');

const supplierId = process.argv[2];
const selectors = JSON.parse(fs.readFileSync(path.join(__dirname, 'selectors', `${supplierId}.json`), 'utf8'));
const items = {
  mohasagor: [{ title: 'Sabr Square Arabic Numerals Analogue Watch Silicone Strap', qty: 1 }],
  banglashoppers: [{ title: '3W Clinic Intensive UV Sunstick Balm', qty: 1 }]
};
const order = {
  id: 'github-safe-dry-run',
  name: 'Dry Run',
  phone: '000000000',
  address: 'Dry Run Address',
  items: items[supplierId]
};

(async () => {
  if (!items[supplierId]) throw new Error('Unknown supplier');
  const context = await launch(supplierId, { headless: true });
  try {
    const supplier = suppliers[supplierId];
    if (await supplier.needsLogin({ context }, selectors)) throw new Error('Login required');
    const result = await supplier.placeOrder({ context, sel: selectors, order, dryRun: true, log });
    if (!result || result.dryRun !== true) throw new Error('Dry-run was not confirmed');
    log.info(`${supplierId} SAFE DRY RUN PASS`);
  } finally {
    await context.close().catch(() => {});
  }
})().catch((error) => {
  log.err(error && error.message ? error.message : error);
  process.exitCode = 1;
});
