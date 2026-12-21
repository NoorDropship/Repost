const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const log = require('./lib/log');
const { launch } = require('./lib/browser');
const suppliers = require('./suppliers');

const banglashoppersProduct = 'https://www.banglashoppers.com/3w-clinic-intensive-uv-sunstick-balm-spf-50-pa-10g.html';
const mohasagorProduct = 'Sabr Square Arabic Numerals Analogue Watch Silicone Strap';
const mohasagorProductUrl = 'https://mohasagor.com/shop/dropshipping48017/product/sabr-square-arabic-numerals-analogue-watch-silicone-strap-13332?o=1';

function selectorsFor(supplierId) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'selectors', `${supplierId}.json`), 'utf8'));
}

function dummyOrder(item) {
  return {
    id: 'github-dry-run-fixture',
    name: 'Dry Run',
    phone: '000000000',
    address: 'Dry Run Address',
    note: 'No submission',
    items: [item]
  };
}

async function runSupplier(supplierId) {
  const supplier = suppliers[supplierId];
  const selectors = selectorsFor(supplierId);
  const context = await launch(supplierId, { headless: true });
  try {
    if (await supplier.needsLogin({ context }, selectors)) {
      throw new Error(`${supplierId} login is required`);
    }
    const item = supplierId === 'mohasagor'
      ? { title: process.env.TEST_PRODUCT_TITLE || mohasagorProduct, url: mohasagorProductUrl, qty: 1 }
      : { title: '3W Clinic Intensive UV Sunstick Balm', url: banglashoppersProduct, qty: 1 };
    const result = await supplier.placeOrder({
      context,
      sel: selectors,
      order: dummyOrder(item),
      dryRun: true,
      log
    });
    if (!result || result.dryRun !== true) {
      throw new Error(`${supplierId} did not confirm dry-run mode`);
    }
    log.info(`${supplierId} DRY RUN PASS — no order submitted`);
  } finally {
    await context.close().catch(() => {});
  }
}

async function discoverBanglashoppers() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const urls = [
    banglashoppersProduct,
    'https://www.banglashoppers.com/3w-clinic-anti-wrinkle-sanil-eye-cream-40-ml.html',
    'https://www.banglashoppers.com/3w-clinic-avocado-cleansing-foam-100ml.html'
  ];
  try {
    let cartReady = false;
    for (const url of urls) {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(2500);
      const box = page.locator('#pdp-buy-box');
      if (!await box.count()) continue;
      const addToCart = box.locator('button').filter({ hasText: /add to cart/i }).first();
      if (await addToCart.count() && await addToCart.isEnabled()) {
        await addToCart.click();
        await page.waitForTimeout(2500);
        cartReady = true;
        log.info(`Banglashoppers Add to Cart clicked for dry-run inspection only: ${url}`);
        break;
      }
    }
    if (!cartReady) throw new Error('No enabled Banglashoppers product buy box found');
    await page.goto('https://www.banglashoppers.com/checkout/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(3000);
    log.info(`Banglashoppers checkout URL: ${page.url()}`);
    await page.locator('#shipping-fullName').fill('Dry Run');
    await page.locator('#shipping-phone').fill('000000000');
    await page.locator('#shipping-street0').fill('Dry Run Address');
    for (const selector of ['#shipping-region', '#shipping-city', '#shipping-thana']) {
      const button = page.locator(selector);
      await button.waitFor({ state: 'visible', timeout: 15000 });
      await button.click();
      await page.waitForTimeout(1000);
      const options = page.locator('[role="option"]:visible');
      const count = await options.count();
      log.info(`Banglashoppers options for ${selector}: ${JSON.stringify(await options.allInnerTexts())}`);
      if (!count) throw new Error(`No visible options for ${selector}`);
      await options.first().click();
      await page.waitForTimeout(1500);
    }
    await page.waitForTimeout(3000);
    log.info(`Banglashoppers checkout after location URL: ${page.url()}`);
    log.info(`Banglashoppers checkout after location: ${(await page.locator('body').innerText()).slice(0, 16000)}`);
  } finally {
    await browser.close();
  }
}

(async () => {
  const mode = process.argv[2];
  if (mode === 'mohasagor' || mode === 'banglashoppers') {
    await runSupplier(mode);
  } else if (mode === 'banglashoppers-discover') {
    await discoverBanglashoppers();
  } else {
    throw new Error('Usage: node github-dry-run.js mohasagor|banglashoppers|banglashoppers-discover');
  }
})().catch((error) => {
  log.err(error && error.message ? error.message : error);
  process.exitCode = 1;
});
