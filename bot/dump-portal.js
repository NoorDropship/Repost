/** npm run dump-portal — DIAGNOSTIC (r115): open the supplier portal exactly like the
 *  bot (same saved login, headless), let it fully render, save
 *  bot/portal-dump.html + bot/portal-dump.png, and print a structure summary
 *  (tables / rows / priceRows / links / images / login-page detection) so the
 *  scraper fix can be written from the REAL page instead of guesses. */
const fs = require('fs');
const path = require('path');
const { launch } = require('./lib/browser');
const log = require('./lib/log');

(async () => {
  const url = process.argv[2] || 'https://mohasagor.com/dropshipper/products/show/all';
  log.info(`Opening ${url} with the saved login (headless, exactly like the bot)…`);
  const context = await launch('mohasagor', { headless: true });
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(8000);
    for (let i = 0; i < 4; i++) {
      try { await page.mouse.wheel(0, 2500); } catch (_) {}
      await page.waitForTimeout(600);
    }
    const html = await page.content();
    fs.writeFileSync(path.join(__dirname, 'portal-dump.html'), html);
    try {
      await page.screenshot({ path: path.join(__dirname, 'portal-dump.png'), fullPage: false });
    } catch (_) {}
    const summary = await page.evaluate(() => {
      const q = (s) => document.querySelectorAll(s).length;
      const priceRe = /(?:৳|Tk|TK|টাকা)\s*[\d,]+(?:\.\d+)?|[\d,]+(?:\.\d+)?\s*(?:Tk|TK|টাকা)/g;
      const priceRows = Array.from(document.querySelectorAll('tr, .product-row, [role="row"]'))
        .filter((r) => priceRe.test(r.innerText || '')).length;
      return {
        title: document.title,
        tables: q('table'),
        rows: q('tr'),
        priceRows,
        productLinks: q('a[href*="product"]'),
        iframes: q('iframe'),
        images: q('img'),
        priceLikeTexts: ((document.body.innerText || '').match(priceRe) || []).length,
        bodyChars: (document.body.innerText || '').length,
      };
    });
    log.info('Page summary: ' + JSON.stringify(summary));
    const head = await page.evaluate(() => (document.body.innerText || '').slice(0, 3000));
    if (/login|log in|sign in/i.test(head)) {
      log.warn('Page looks like a LOGIN page — saved session may have expired. Run: npm run login:mohasagor');
    } else {
      log.info('Session looks logged-in.');
    }
    log.info('Saved: bot/portal-dump.html + bot/portal-dump.png — send both back.');
  } catch (e) {
    log.err('dump failed:', e && e.message);
  } finally {
    await context.close().catch(() => {});
  }
})();
