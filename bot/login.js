/**
 * login.js — opens a visible browser for ONE supplier so you can log in by hand.
 * The session is saved in bot/.sessions/<supplier>/ and the bot reuses it
 * afterwards without asking again. Close the browser window when done.
 *
 *   npm run login:dropshipping
 *   npm run login:azan
 */
const { launch } = require('./lib/browser');
const suppliers = require('./suppliers/index');
const fs = require('fs');
const path = require('path');

const id = process.argv[2];
const supplier = suppliers[id];
if (!supplier) {
  console.error('Usage: node login.js <dropshipping-combd|azan-wholesale>  (or npm run login:dropshipping / login:azan)');
  process.exit(1);
}

(async () => {
  const sel = JSON.parse(fs.readFileSync(path.join(__dirname, 'selectors', `${id}.json`), 'utf8'));
  console.log(`\nOpening ${supplier.name} in a visible browser...`);
  console.log('Log in with YOUR account. Keep the page open for ~5 minutes; the session is saved automatically.\n');
  const ctx = await launch(id, { headless: false });
  const page = await ctx.newPage();
  await page.goto(sel.loginUrl || 'https://example.com', { waitUntil: 'domcontentloaded', timeout: 60000 });
  console.log(`Now waiting 5 minutes while you log in (current URL: ${page.url()}) ...`);
  await page.waitForTimeout(5 * 60 * 1000);
  await ctx.close().catch(() => {});
  console.log('Session saved. The bot can now use this login.\n');
  process.exit(0);
})();
