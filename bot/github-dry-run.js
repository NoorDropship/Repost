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
  try {
    await page.goto(banglashoppersProduct, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(3000);
    const box = page.locator('#pdp-buy-box');
    log.info(`Banglashoppers product box: ${(await box.innerText()).slice(0, 1000)}`);
    const addToCart = box.locator('button').filter({ hasText: /add to cart/i }).first();
    if (await addToCart.count() && await addToCart.isEnabled()) {
      await addToCart.click();
      await page.waitForTimeout(3000);
      log.info('Banglashoppers Add to Cart clicked for dry-run inspection only');
    } else {
      log.warn('Banglashoppers Add to Cart was not enabled');
    }
    await page.goto('https://www.banglashoppers.com/checkout/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(3000);
    log.info(`Banglashoppers checkout URL: ${page.url()}`);
    const fields = await page.locator('input, textarea, select, button').evaluateAll((elements) => elements.map((element) => ({
      tag: element.tagName,
      type: element.getAttribute('type'),
      name: element.getAttribute('name'),
      id: element.id,
      placeholder: element.getAttribute('placeholder'),
      aria: element.getAttribute('aria-label'),
      text: (element.innerText || '').trim().slice(0, 100)
    })));
    log.info(`Banglashoppers checkout fields: ${JSON.stringify(fields)}`);
    const forms = await page.locator('form').evaluateAll((elements) => elements.map((element) => ({
      action: element.getAttribute('action'),
      html: element.outerHTML.slice(0, 12000)
    })));
    log.info(`Banglashoppers checkout forms: ${JSON.stringify(forms)}`);
    await page.locator('#shipping-fullName').fill('Dry Run');
    await page.locator('#shipping-phone').fill('000000000');
    await page.locator('#shipping-street0').fill('Dry Run Address');
    for (const selector of ['#shipping-region', '#shipping-city', '#shipping-thana']) {
      const button = page.locator(selector);
      await button.waitFor({ state: 'visible', timeout: 15000 });
      await button.click();
      const option = page.locator('[role="option"]:visible').first();
      await option.waitFor({ state: 'visible', timeout: 15000 });
      log.info(`Banglashoppers selected ${selector}: ${await option.innerText()}`);
      await option.click();
      await page.waitForTimeout(1500);
    }
    await page.waitForTimeout(3000);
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
