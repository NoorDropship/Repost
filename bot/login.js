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
  console.log('Log in with YOUR account. As soon as you see yourself logged in (dashboard), you can close the window right away — the session is already saved. No need to wait.\n');
  const ctx = await launch(id, { headless: false });
  const page = await ctx.newPage();
  await page.goto(sel.loginUrl || 'https://example.com', { waitUntil: 'domcontentloaded', timeout: 60000 });
  console.log(`Waiting while you log in (up to 5 minutes; current URL: ${page.url()}) ...`);
  console.log('(Closing the browser window at any time is FINE and stops this cleanly.)\n');
  try {
    await new Promise((resolve) => {
      const t = setTimeout(resolve, 5 * 60 * 1000);
      ctx.once('close', () => { clearTimeout(t); resolve(); });
    });
  } catch (_e) { /* window closed early — that is fine, session is already on disk */ }
  try { await ctx.close(); } catch (_e) {}
  console.log('\n✔ Done. Session saved — the bot can now use this login.\n');
  process.exit(0);
})();
