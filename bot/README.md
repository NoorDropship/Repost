# Dokkanio Supplier Bot 🤖

This bot runs on **your laptop** (or a small VPS) and does three things, fully automatically:

1. **Watches your Dokkanio database** for new orders (Supabase `orders` table).
2. **Places each order on the supplier portal** — [mohasagor.com](https://mohasagor.com) (default), [dropshipping.com.bd](https://dropshipping.com.bd) and/or [azanwholesale.com](https://azanwholesale.com) — using Playwright (a robot Chrome) with **your own saved login**.
3. **Writes the result back** to the order: `supplier_status` (sent / error / delivered / cancelled) and the supplier's order id. It can also import supplier **products** into your store.

**Safety first:** the bot starts in **DRY RUN** mode — it fills the complete order form on the supplier site, takes a screenshot into `bot/shots/`, and **stops before the final submit click**. Nothing is ordered and nothing is written until you flip `DRY_RUN=false` yourself.

---

## One-time setup (about 30 minutes)

### Step 1 — Install Node.js and the bot
1. Install **Node.js LTS** from https://nodejs.org (just keep clicking Next).
2. Open **Command Prompt** (Windows) or Terminal (Mac) and run:
   ```
   cd path-to-this-repo/bot
   npm install
   npx playwright install chromium
   ```

### Step 2 — Connect the bot to your Dokkanio database
1. Open https://supabase.com → your project (the Dokkanio one).
2. Left sidebar → ⚙️ **Project Settings** → **API**.
3. Copy the **service_role** *secret* key (the long one marked secret — **never** share it, never put it on the website).
4. In the `bot` folder: copy `.env.example` to a new file named exactly `.env`, open it, and paste the key after `SUPABASE_SERVICE_KEY=`.
5. Check the connection (read-only, safe):
   ```
   npm run check-db
   ```
   You should see your orders columns, product count, and your store list. If any orders column shown is missing from `lib/map-order.js`, add its name to the fallback list there.

### Step 3 — Add two columns to the orders table (one-time, safe)
1. Supabase dashboard → **SQL Editor** → **New query**.
2. Paste this and press **Run**:
   ```sql
   alter table orders add column if not exists supplier_status text default 'pending';
   alter table orders add column if not exists supplier_name text;
   alter table orders add column if not exists supplier_order_id text;
   alter table orders add column if not exists supplier_note text;
   ```
   This only **adds** columns — it does not touch your existing data or the website.

### Step 4 — Log in to each supplier ONCE
The bot reuses your login, so it never needs your password again:
```
npm run login:mohasagor
npm run login:dropshipping
npm run login:azan
```
A Chrome window opens → log in normally (phone + OTP) → close the window as soon as you're logged in (the session is saved instantly; waiting is not needed).

BanglaShoppers.com needs NO login — it is a public retail site, so skip this step for it.

### Step 5 — Record the clicks (no coding, no guessing)
Playwright's built-in recorder writes the exact selectors for you:
```
npm run codegen:mohasagor
npm run codegen:dropshipping
npm run codegen:azan
npm run codegen:banglashoppers
```
A Chrome window opens (plus a "Playwright Inspector" window that writes down every click — don't touch it, just watch it fill up). In the Chrome window: **search a product → open it → add to cart → open checkout → fill a test order (DON'T press the final Place Order button)**. As you click, the Inspector shows lines like `page.getByLabel('Phone').fill(...)`.

When you close the windows, your whole recording is ALSO auto-saved to `bot/recorded-mohasagor.js` (or `bot/recorded-dropshipping.js` / `bot/recorded-azan.js`) — so nothing is lost even if the Inspector closes by accident.
Copy the selector part of each line into the matching field of:
- `bot/selectors/mohasagor.json`
- `bot/selectors/dropshipping-combd.json`
- `bot/selectors/azan-wholesale.json`
- `bot/selectors/banglashoppers.json` (search URL, search box, quantity and Add to Cart are already filled — you only record the first product result link plus the checkout fields)

Fields to fill (leave anything you can't find as `null` — the bot will simply skip that step and tell you):
| JSON field | What to record |
|---|---|
| `productSearchUrlTemplate` | the search page URL, put `{query}` where the search word goes |
| `product.searchInput` | the search box |
| `product.resultLink` | the first product result link |
| `product.quantityInput` | the quantity box (optional) |
| `product.addToCart` | the Add to Cart button |
| `checkout.url` | the checkout page URL (optional) |
| `checkout.name / phone / address / note` | the customer fields |
| `checkout.submitOrder` | the final "Place Order" button |
| `checkout.successSelector` | something that only appears after ordering (optional) |
| `ordersList.*` | the supplier's "My Orders" page (for Delivered/Cancelled sync) |
| `scraping.*` | a product card on a catalog page (for product import) |

### Step 6 — First run (dry run)
```
npm start
```
When a real order arrives at the trigger stage, the bot fills the form and saves a screenshot into `bot/shots/`. **Open the screenshot and check it looks right.**

### Step 7 — Go live
In `.env` set `DRY_RUN=false` and restart (`npm start`). From now on the bot really places orders. It writes `sent_to_supplier` + the supplier order id back to the order; failures become `error` with a note, and the order stays safe in your panel.

---

## COD automation

- Checkout accepts **Cash on Delivery only**.
- COD orders at a configured trigger stage with `supplier_status = pending` are sent to the supplier automatically.
- The bot requires a positive order amount and complete customer name, phone, address, and product details.
- Real supplier submission requires `DRY_RUN=false`; the default remains dry-run for safety.
- Non-COD legacy orders are left for manual review rather than being automatically submitted.

## Azan Wholesale — official API (recommended, easiest of all)

Azan **blocks automated browsers**, but they give resellers a real **API** — so for Azan you skip Steps 4 & 5 (login/codegen) entirely:

1. Log in to the **Azan Wholesale reseller admin portal** and find the **API** section (App-ID + Secret-Key). If you don't see one, message Azan support and ask them to enable API access for your account.
2. Add both keys to `bot/.env`:
   ```
   AZAN_APP_ID=paste-your-app-id
   AZAN_SECRET_KEY=paste-your-secret-key
   ```
3. Put `https://azanwholesale.com` in `SCRAPE_URLS` and run `npm run scrape`.

That's it:
- **Import:** ALL Azan products (every category, every page) come straight from the API in one go — no browser, no clicking, and your +10% markup is applied exactly like with Mohasagor.
- **Orders:** when an Azan order arrives, the bot places it with a single API POST (customer name/phone/address, quantities, cash on delivery) — no browser either. It checks live stock, uses Azan's current wholesale price, and duplicate sends are detected safely (order ids are deterministic per Dokkanio order).
- If a product title no longer matches Azan's catalog (renamed/removed), the bot tells you clearly and re-running `npm run scrape` fixes it.

## Daily use
- Keep the terminal window open (or run it on a small VPS so it's always on).
- `npm run once` = single check, then exit (handy for testing).
- Product import: put catalog URLs into `SCRAPE_URLS` in `.env`, then `npm run scrape` (dry-runs first). With `STORE_SLUG=catalog` the bot stocks the shared **Supplier Catalog** store — it creates that store automatically on first run.
- Categories (one-time SQL): in the Supabase dashboard -> SQL Editor run
  ```sql
  alter table products add column if not exists category text;
  ```
  After that every imported product remembers which supplier category page it came from (e.g. "Electronics"), and the Dokkanio editor's Supplier Catalog can filter by it. Without the SQL the import still works — it just skips categories with a warning.
- Catalog cleanup: `npm run cleanup` removes junk rows from earlier runs (button texts like "Order Now", rows with no image, duplicate titles, truncated copies). Dry-runs first; deletes when `DRY_RUN=false`.
- Catalog quality review: `npm run catalog:quality` checks every product in the supplier catalog for messy titles, missing broad categories, and archive/stock mismatches. It is read-only by default and prints aggregate results only.
- Apply quality fixes explicitly: `npm run catalog:quality:apply` saves the reviewed title/category changes. Set `CATALOG_QUALITY_ALL_STORES=true` to also propagate archive availability to seller stores without changing their custom titles/categories. The daily `supplier-crawl` workflow runs `node catalog-quality.js --apply` after the supplier crawl.
- Product detail review: `npm run product:details` reads the committed supplier CSVs and refreshes both suppliers’ public product pages in batches of four, using available live descriptions, ingredients, and shipping information. It is read-only by default, checks 50 rows, and prints aggregate results only. Set `DETAILS_LIMIT=0` for every row, `DETAILS_FETCH=missing` to fetch only rows without a CSV description, or `DETAILS_ALL_STORES=true` to include seller stores; nonempty seller descriptions are preserved.
- Apply product details explicitly after reviewing the dry run: `npm run product:details:apply`. This writes supplier descriptions only; it does not change titles, categories, prices, stock, or orders. Later CSV/browser imports preserve these structured descriptions. No workflow runs this command automatically.
- Optional stock fields: run this one-time SQL in Supabase if you want numeric quantities and explicit labels in addition to archive-based availability:
  ```sql
  alter table products add column if not exists stock integer;
  alter table products add column if not exists stock_status text;
  ```
  The website and bot fall back to the existing catalog/archive stores when these columns are absent.
- No bundle discounts on imported products: every product the scraper imports automatically gets bundle discount tiers turned OFF (the fake "Duo Set 15% Off"-style cards never show for imported products). Variations are untouched.
- Status sync: automatic after each pass — supplier pages showing "Delivered/Cancelled" are written to `supplier_status` (and to your panel's stage too only if `ALLOW_STAGE_UPDATE=true`).

## Troubleshooting
| Message | Fix |
|---|---|
| `selectors not recorded yet: ...` | Run Codegen for that supplier and fill the named fields |
| `login expired` | Run `npm run login:<supplier>` again |
| `The supplier_status column is missing` | Run the Step 3 SQL |
| `incomplete order` | The order has no name/phone/address — extend `lib/map-order.js` with your real column name (check `npm run check-db`) |
| Order stuck as `error` | Fix the cause, then in Supabase set that order's `supplier_status` back to `pending` — the bot retries it |

## Cloud sync (GitHub Actions)

Two workflows run on GitHub's computers — the user's laptop stays off:

- `.github/workflows/supplier-sync.yml` runs every 15 minutes in CSV-only mode. It imports the committed BanglaShoppers and Mohasagor feeds and then checks for pending orders.
- `.github/workflows/supplier-crawl.yml` runs the full browser/API crawl once daily and can also be started manually. Keeping the slow crawl separate prevents it from blocking the frequent sync.

`sync-run.js` supports `SYNC_MODE=csv`, `crawl`, or `all` (the default). Both
workflows need these repository secrets (Settings → Secrets and variables →
Actions): `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `MOHASAGOR_USER`,
`MOHASAGOR_PASS`, `AZAN_USER`, `AZAN_PASS`, `DROPSHIPPING_API_KEY`,
`DROPSHIPPING_API_SECRET`, and optionally `DROPSHIPPING_RESELLER_ID`.

The fast sync imports the FULL BanglaShoppers catalog CSV
(`data/banglashoppers-products.csv`) and the Mohasagor portal CSV
(`data/mohasagor-portal.csv`). It skips stock archiving (`SYNC_STOCK=false`)
so frequent runs finish quickly and cannot hide products because of a partial
export. The daily `supplier-crawl` workflow performs the full crawl and stock
sync, then runs the catalog-quality bot with `--apply`. Catalog titles and
categories are normalized there; seller stores receive stock-only updates.
Catalog counts are logged before/after; imports upsert inside the catalog
store only, and the daily stock sync reversibly moves unavailable items to
`catalog-archive`.

## Files
```
bot.js            main loop (watch orders → place → write back → status sync)
scraper.js        product import from supplier catalogs
cleanup.js        removes junk/no-image/duplicate rows from the catalog
catalog-quality.js reviews/applies title, category, and stock cleanup
product-details.js reviews/applies supplier description and shipping details
azan-api.js       official Azan reseller API (import + order placement, no browser)
check-db.js       read-only database self-test
login.js          one-time supplier login window
lib/map-order.js  order row -> bot fields (column fallbacks)
suppliers/        one adapter per portal (all clicks come from selectors/)
selectors/        recorded clicks per supplier — the ONLY files you edit
.env              your secret key + settings (never committed)
```
