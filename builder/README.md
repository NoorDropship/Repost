# Dokkanio Builder

Multi-tenant store builder UI with per-user dashboards, the classic store editor, supplier catalog imports, and owner/admin support tickets.

## Dashboard

The dashboard starts empty for a new account. Overview KPIs and the revenue graph are calculated from the signed-in user's orders: Net revenue, Active customers, Conversion (paid/confirmed order share), and Churn (returned/refunded/failed order share). Every KPI has a real trend and sparkline when data exists; zero states stay neutral. The 7D/30D/90D/12M ranges have aligned current and previous periods, Chart/Table views, and a full-width graph.

Orders support search, colored fulfillment/payment statuses, supplier status labels, filters, and CSV export. Products shows the signed-in user's products and supplier sources. Tickets includes threads, replies, escalation, and resolution. Settings includes the store profile, COD/payment preferences, and dark/light appearance controls.

Demo mode keeps data in `localStorage` under `dk-builder-data-<user id>` and `dk-builder-store-<user id>`. Live mode reads and writes the existing Supabase `stores`, `products`, and `orders` tables for the authenticated user.

## Live Supabase mode

Provide a runtime configuration before `app.js` loads. Do not commit real keys; inject these values through the hosting environment instead of editing the repository.

```html
<script>
  window.DOKKANIO_SUPABASE_CONFIG = {
    url: "https://your-project.supabase.co",
    publishableKey: "your-publishable-key"
  };
</script>
```

### GitHub Pages

`.github/workflows/pages.yml` builds the static site and generates `builder/runtime-config.js` in the deployment artifact from the `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` repository secrets. In **Settings → Pages → Build and deployment → Source**, select **GitHub Actions**. The checked-in `builder/runtime-config.js` is only a null fallback for local or legacy use; the workflow replaces it in the deployment artifact. Do not commit real keys or use `SUPABASE_SERVICE_KEY` in browser configuration.

When configuration is present, demo login is disabled and authentication uses Supabase. If no store exists for the first authenticated user, the builder creates one owned by that user. Store, product, order, slug, and ticket operations use the existing owner RLS policies; a failed remote request is reported instead of silently replacing live data with demo data.

## Supplier catalog and automations

The Store Editor's Mohasagor Catalog reads only Mohasagor products from the shared Supabase store whose slug is `catalog`. BanglaShoppers and other suppliers are excluded from new imports, and the import bridge rejects non-Mohasagor products as a second safeguard. Existing products already in a seller's store are not deleted. Requests are paginated, with server-side title search and category filtering.

The existing supplier bot and GitHub workflows remain the automation layer: `.github/workflows/supplier-sync.yml` imports the committed BanglaShoppers and Mohasagor feeds into the shared catalog, while the builder exposes only Mohasagor products for import. The supplier crawler/status workflows maintain the shared catalog and order automation. No service-role credential is used by the browser builder.

## Tickets and admin access

Apply `migrations/001_tickets.sql` in the Supabase project before expecting remote ticket sync. The migration creates the tickets table, indexes, owner RLS policies, and an admin check based on Supabase `app_metadata.role = "admin"`. Owners can read/create/update their own tickets; admins can read and update the shared queue. Legacy tickets without an owner are visible only to admins.

Grant the admin role only through Supabase's trusted auth app metadata, never through editable user metadata or a browser-side password list. The RLS policy, not the hidden navigation button, is the security boundary. Until the migration is applied, ticket creation still works in the current browser and reports that remote sync is unavailable.

## Store editor

The Store Editor view embeds the classic Dokkanio Ecommerce Studio (`editor.html`, recovered from the old app in `404.html`) in a full-screen iframe. After login the editor opens; the dashboard is one click away via the back button or the studio's exit action.

`app.js` bridges `postMessage` between the studio and the builder: store context, product catalog, store slug, save-preview, product description updates, paginated supplier catalog requests, catalog import, and exit all sync with builder state. Extended editor data is cached per user; live store/profile/product changes use Supabase when configured.

## Run locally

Open `builder/index.html` in a browser. Demo mode uses local storage and starts with empty data. Live mode requires the runtime configuration above.

## Backup

Set environment variables in your hosting environment, never in the repository:

```bash
export SUPABASE_URL="https://your-project.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"
python3 builder/backup.py --out backups
```

The script exports `stores`, `products`, `orders`, and legacy `builder_stores` rows plus a manifest. Keep the service-role key server-side only.

## Tests

```bash
cd builder
node --check app.js
node --check live.js
node test_live.js
python3 -m unittest test_backup.py
```
