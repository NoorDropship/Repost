/** npm run dump-portal — DIAGNOSTIC (r115b): open the supplier portal exactly like the
 *  bot (same saved login, headless), let it fully render, save
 *  bot/portal-dump.html + bot/portal-dump.png, and print WHY the page is empty:
 *  HTTP status + final URL, the page's actual body text, console errors, and
 *  failed network requests — everything in the terminal, no file dragging. */
const fs = require('fs');
const path = require('path');
const { launch } = require('./lib/browser');
const log = require('./lib/log');

(async () => {
  const url = process.argv[2] || 'https://mohasagor.com/dropshipper/products/show/all';
  log.info(`Opening ${url} with the saved login (headless, exactly like the bot)…`);
  const context = await launch('mohasagor', { headless: process.env.HEADFUL !== '1' });
  const page = await context.newPage();
  const consoleErrs = [];
  const failedReq = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && consoleErrs.length < 10) consoleErrs.push(String(m.text()).slice(0, 200));
  });
  page.on('pageerror', (e) => {
    if (consoleErrs.length < 10) consoleErrs.push('pageerror: ' + String(e && e.message).slice(0, 200));
  });
  page.on('requestfailed', (r) => {
    if (failedReq.length < 10) failedReq.push(r.url().slice(0, 120) + ' :: ' + ((r.failure() && r.failure().errorText) || 'failed'));
  });
  try {
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    log.info('HTTP status: ' + (resp ? resp.status() : 'n/a') + ' — final URL: ' + page.url());
    await page.waitForTimeout(8000);
    for (let i = 0; i < 4; i++) {
      try { await page.mouse.wheel(0, 2500); } catch (_) {}
      await page.waitForTimeout(600);
    }
    /* second chance: some SPAs only finish after network goes quiet */
    try { await page.waitForLoadState('networkidle', { timeout: 15000 }); } catch (_) {}
    await page.waitForTimeout(5000);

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

    /* THE decisive evidence: what does the page actually SAY? */
    const bodyText = await page.evaluate(() => (document.body.innerText || '').trim());
    log.info('BODY TEXT (' + bodyText.length + ' chars): ' + JSON.stringify(bodyText.slice(0, 1200)));
    if (consoleErrs.length) log.warn('CONSOLE ERRORS: ' + JSON.stringify(consoleErrs));
    else log.info('No console errors.');
    if (failedReq.length) log.warn('FAILED REQUESTS: ' + JSON.stringify(failedReq));
    else log.info('No failed requests.');

    const head = bodyText.slice(0, 3000);
    if (/login|log in|sign in/i.test(head)) {
      log.warn('Page looks like a LOGIN page — saved session may have expired. Run: npm run login:mohasagor');
    } else if (bodyText.length < 200) {
      log.warn('Page is nearly EMPTY (' + bodyText.length + ' chars) — the portal app is failing to boot inside the bot browser. Read CONSOLE ERRORS / FAILED REQUESTS above.');
    } else {
      log.info('Session looks logged-in.');
    }
    log.info('Saved: bot/portal-dump.html + bot/portal-dump.png — screenshot the terminal output and send it back.');
  } catch (e) {
    log.err('dump failed:', e && e.message);
  } finally {
    await context.close().catch(() => {});
  }
})();
