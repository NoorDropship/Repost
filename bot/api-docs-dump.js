/** api-docs-dump.js <supplierId> — dump the supplier's (login-only) API docs
 *  page into the run log.
 *  r135: the earlier endpoint guesses never answered ("no API endpoint answered
 *  with product rows") — the REAL base URL + endpoints + auth header names live
 *  on the docs page, which only renders for a logged-in reseller. The bot IS
 *  logged in right after login-auto.js, so it prints the page here: title,
 *  every api-ish URL on it, and the text of each docs tab.
 *  Env: HEADFUL=1 for a visible window (debugging). Read-only — changes nothing.
 */
const log = require('./lib/log');
const { launch } = require('./lib/browser');

const DOCS = {
  mohasagor: 'https://mohasagor.com/dropshipper/documentation/api',
  'dropshipping-combd': 'https://dropshipping.com.bd/dropshipper/documentation/api',
};

const id = process.argv[2];
const url = DOCS[id];
if (!url) {
  log.err('Usage: node api-docs-dump.js <mohasagor|dropshipping-combd>');
  process.exit(1);
}

(async () => {
  const context = await launch(id, { headless: process.env.HEADFUL === '1' ? false : true });
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(4000);
    const info = await page.evaluate(async () => {
      const seen = new Set();
      const urls = [];
      for (const a of Array.from(document.querySelectorAll('a[href]'))) {
        const h = a.href || '';
        if (/api/i.test(h) && !seen.has(h)) { seen.add(h); urls.push(h); }
      }
      const grab = () => (document.body ? (document.body.innerText || '') : '').replace(/\n{3,}/g, '\n');
      let text = grab();
      /* the docs page is tabbed — click each tab-like control and collect its text too */
      const tabs = Array.from(document.querySelectorAll('[role="tab"], .nav-link, button, .tab')).filter((el) => {
        if (!el.offsetParent) return false;
        const t = (el.textContent || '').trim();
        return t && t.length <= 40;
      }).slice(0, 12);
      for (const tab of tabs) {
        try {
          tab.click();
          await new Promise((r) => setTimeout(r, 600));
          const t = grab();
          if (t.length > text.length) text = t;
        } catch (_) {}
      }
      return { title: document.title, urls, text: text.slice(0, 14000) };
    });
    log.info(`[api-docs] ${url} — title: ${info.title}`);
    if (info.urls.length) log.info(`[api-docs] api URL(s) on the page: ${info.urls.slice(0, 40).join(' | ')}`);
    else log.info('[api-docs] no api-ish links found on the page.');
    log.info('[api-docs] ---- docs text start ----');
    for (const chunk of String(info.text).match(/[\s\S]{1,1400}/g) || []) {
      log.info(`[api-docs] ${chunk.replace(/\n/g, ' | ')}`);
    }
    log.info('[api-docs] ---- docs text end ----');
  } catch (e) {
    log.warn(`[api-docs] could not read ${url}: ${e && e.message}`);
  } finally {
    await context.close().catch(() => {});
  }
})();
