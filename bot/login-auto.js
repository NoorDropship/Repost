/** login-auto.js <supplierId> — NON-interactive portal login from env credentials.
 *  Used by the GitHub Actions runner (bot/sync-run.js) where nobody can type
 *  into a browser. Fills the supplier's login form automatically:
 *    - password  -> the input[type=password]
 *    - username  -> best-scoring other input (phone/mobile hint > email/user hint,
 *                   input[type=tel] > input[type=email] > input[type=text])
 *  The session is saved into bot/.sessions/<supplierId>/ (persistent profile),
 *  so the scraper run right after it is already logged in.
 *
 *  Env: LOGIN_USER, LOGIN_PASS (set per-supplier by sync-run.js).
 *  Exit codes: 0 ok, 1 bad usage/config, 3 login failed.
 */
const fs = require('fs');
const path = require('path');
const log = require('./lib/log');
const { launch } = require('./lib/browser');
const suppliers = require('./suppliers/index');

const USER = process.env.LOGIN_USER;
const PASS = process.env.LOGIN_PASS;
const id = process.argv[2];
if (!id || !suppliers[id] || !USER || !PASS) {
  log.err('Usage: LOGIN_USER=... LOGIN_PASS=... node login-auto.js <supplierId>');
  process.exit(1);
}

let sel = {};
try {
  sel = JSON.parse(fs.readFileSync(path.join(__dirname, 'selectors', `${id}.json`), 'utf8'));
} catch (_) {}

(async () => {
  const context = await launch(id, { headless: process.env.HEADFUL === '1' ? false : true });
  const page = await context.newPage();
  try {
    await page.goto(sel.loginUrl || suppliers[id].loginUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    /* wait for the SPA to render the login form */
    const pw = await page.waitForSelector('input[type="password"]', { state: 'visible', timeout: 30000 });
    await pw.fill(PASS, { timeout: 10000 });

    /* pick the username field inside the page (works for phone or email login) */
    const uHandle = await page.evaluateHandle(() => {
      const cands = Array.from(document.querySelectorAll('input')).filter((i) => {
        const t = (i.type || 'text').toLowerCase();
        return !['hidden', 'checkbox', 'radio', 'submit', 'button', 'password'].includes(t);
      });
      const score = (i) => {
        const m = ((i.name || '') + ' ' + (i.id || '') + ' ' + (i.placeholder || '') + ' ' + (i.getAttribute('aria-label') || '')).toLowerCase();
        let s = 0;
        if (/phone|mobile|মোবাইল|ফোন|নম্বর/.test(m)) s += 10;
        if (/email|user|login/.test(m)) s += 8;
        if ((i.type || '').toLowerCase() === 'tel') s += 6;
        if ((i.type || '').toLowerCase() === 'email') s += 5;
        return s;
      };
      cands.sort((a, b) => score(b) - score(a));
      return cands[0] || null;
    });
    const uEl = uHandle.asElement();
    if (!uEl) throw new Error('no username input found on the login page');
    await uEl.fill(USER, { timeout: 10000 });

    /* submit: Enter first, then real buttons if the form is still there */
    await uEl.press('Enter').catch(() => {});
    await page.waitForTimeout(6000);
    if (await page.$('input[type="password"]')) {
      const clicks = [
        'button[type="submit"]',
        'input[type="submit"]',
        'button:has-text("Login"), button:has-text("Log in"), button:has-text("Sign in"), button:has-text("লগইন")',
        'a:has-text("Login"), a:has-text("লগইন")',
      ];
      for (const c of clicks) {
        try {
          const b = await page.$(c);
          if (b) { await b.click({ timeout: 5000 }); await page.waitForTimeout(6000); break; }
        } catch (_) {}
      }
    }

    const still = await page.$('input[type="password"]');
    if (still && (await still.isVisible().catch(() => false))) {
      log.err(`Login did NOT complete for ${id} — password field still visible. URL: ${page.url()}`);
      try { await page.screenshot({ path: path.join(__dirname, '..', 'shots', `login-fail-${id}.png`), fullPage: false }); } catch (_) {}
      process.exitCode = 3;
      return;
    }
    log.info(`Login OK for ${id} — session saved (URL: ${page.url()})`);
    return;
  } catch (e) {
    log.err(`login-auto failed for ${id}: ${e && e.message}`);
    try { await page.screenshot({ path: path.join(__dirname, '..', 'shots', `login-fail-${id}.png`), fullPage: false }); } catch (_) {}
    process.exitCode = 3;
  } finally {
    await context.close().catch(() => {});
  }
})();
