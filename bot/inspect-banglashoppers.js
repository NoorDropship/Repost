const fs = require('fs');
const os = require('os');
const path = require('path');

const CHECKOUT_URL = 'https://www.banglashoppers.com/checkout/';
const FIELD_SELECTORS = {
  name: '#shipping-fullName',
  phone: '#shipping-phone',
  address: '#shipping-street0',
  region: '#shipping-region',
  city: '#shipping-city',
  thana: '#shipping-thana',
  terms: '#agreeTerms'
};

function validateProductUrl(value) {
  if (!value) throw new Error('Usage: node inspect-banglashoppers.js <product-url>');
  let url;
  try {
    url = new URL(value);
  } catch (_) {
    throw new Error('Invalid product URL');
  }
  if (url.protocol !== 'https:' || !['banglashoppers.com', 'www.banglashoppers.com'].includes(url.hostname)) {
    throw new Error('Product URL must be an HTTPS BanglaShoppers URL');
  }
  return url.toString();
}

function shouldBlockRequest({ method, url, postData = '' }) {
  if (!['GET', 'HEAD'].includes(String(method).toUpperCase())) return true;
  return /(place|create|submit)[-_/]?order|order[-_/]?create|checkout\/submit/i.test(url) ||
    /agreeTerms|shipping_fullName|cartLines/.test(postData || '');
}

function challengeFromText(text, url = '') {
  if (/__cf_chl|cf-chl/i.test(url)) return 'Cloudflare challenge URL';
  if (/just a moment|verify you are human|attention required/i.test(text)) return 'Cloudflare or human-verification page';
  if (/recaptcha|hcaptcha|turnstile/i.test(text)) return 'CAPTCHA page';
  return null;
}

async function detectChallenge(page) {
  const text = await page.locator('body').innerText().catch(() => '');
  const fromText = challengeFromText(text, page.url());
  if (fromText) return fromText;
  const captcha = page.locator('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], .g-recaptcha, .h-captcha, [data-sitekey]').first();
  if (await captcha.count() && await captcha.isVisible().catch(() => false)) return 'CAPTCHA element visible';
  return null;
}

async function inspectPage(page, label) {
  const challenge = await detectChallenge(page);
  if (challenge) throw new Error(`${label}: ${challenge}; dry run stopped`);
}

async function fieldCounts(page) {
  const counts = {};
  for (const [name, selector] of Object.entries(FIELD_SELECTORS)) {
    counts[name] = await page.locator(selector).count();
  }
  return counts;
}

async function main() {
  const productUrl = validateProductUrl(process.argv[2] || '');
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const blockedRequests = [];
  try {
    await context.route('**/*', async route => {
      const request = route.request();
      if (shouldBlockRequest({ method: request.method(), url: request.url(), postData: request.postData() || '' })) {
        const url = new URL(request.url());
        blockedRequests.push({ method: request.method(), path: url.pathname });
        await route.abort('blockedbyclient');
        return;
      }
      await route.continue();
    });
    const page = await context.newPage();
    await page.goto(productUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await inspectPage(page, 'product');
    const productTitle = await page.title();
    await page.goto(CHECKOUT_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await inspectPage(page, 'checkout');
    const checkoutFields = await fieldCounts(page);
    const screenshotDir = fs.mkdtempSync(path.join(os.tmpdir(), 'banglashoppers-dry-run-'));
    const screenshot = path.join(screenshotDir, 'checkout.png');
    await page.screenshot({ path: screenshot, fullPage: true });
    console.log(JSON.stringify({ dryRun: true, submitted: false, productTitle, checkoutFields, blockedRequests, screenshot }, null, 2));
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(error && error.message ? error.message : error);
    process.exitCode = 1;
  });
}

module.exports = { CHECKOUT_URL, FIELD_SELECTORS, validateProductUrl, shouldBlockRequest, challengeFromText, detectChallenge };
