const assert = require("node:assert/strict");

const calls = [];

function query(result) {
  const builder = {
    select() { return builder; },
    eq() { return builder; },
    neq() { return builder; },
    in() { return builder; },
    ilike(column, value) { calls.push({ method: "ilike", column, value }); return builder; },
    order() { return builder; },
    range(from, to) { calls.push({ method: "range", from, to }); return builder; },
    maybeSingle() { return Promise.resolve({ data: Array.isArray(result.data) ? result.data[0] || null : result.data || null, error: result.error || null }); },
    single() { return Promise.resolve({ data: Array.isArray(result.data) ? result.data[0] || null : result.data || null, error: result.error || null }); },
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); }
  };
  return builder;
}

const catalogProducts = [
  { id: "p1", title: "Shirt", price: 100, image_url: "https://banglashoppers.com/image.jpg", category: "Men" },
  { id: "p2", title: "Saree", price: 200, image_url: "https://mohasagor.com/image.jpg", category: "Women" }
];

const db = {
  from(table) {
    return {
      select(selection) {
        if (table === "stores") return query({ data: [{ id: "catalog-id", slug: "catalog" }] });
        if (table === "products") {
          if (String(selection).includes("stock_status")) return query({ error: { message: "column stock_status does not exist" } });
          return query({ data: catalogProducts.filter((product) => String(product.image_url).includes("mohasagor")), count: 205 });
        }
        return query({ data: [] });
      },
      insert(payload) {
        calls.push({ method: "insert", table, payload });
        return {
          select() {
            return { single: () => Promise.resolve({ data: Object.assign({ id: "new-row-id" }, payload), error: null }) };
          }
        };
      },
      update(payload) {
        calls.push({ method: "update", table, payload });
        return query({ data: [Object.assign({ id: "new-row-id" }, payload)] });
      }
    };
  }
};

global.window = {
  DOKKANIO_SUPABASE_CONFIG: { url: "https://example.supabase.co", publishableKey: "test-publishable-key" },
  supabase: { createClient: () => db }
};

require("./live.js");

async function main() {
  const api = window.DokkanioLive;
  assert.equal(api.isLiveUser({ id: "user-1" }), true);
  assert.equal(api.isLiveUser({ id: "demo-1" }), false);
  assert.equal(api.isAdmin({ app_metadata: { role: "admin" } }), true);
  assert.equal(api.isAdmin({ app_metadata: { role: "seller" } }), false);
  assert.equal(api.mapProduct(catalogProducts[0]).supplier, "BanglaShoppers");
  assert.equal(api.mapProduct(catalogProducts[1]).supplier, "Mohasagor");
  assert.equal(api.mapOrder({ id: "o1", customer_name: "Customer", customer_phone: "01", amount: "125" }).customer, "Customer");

  const catalog = await api.fetchSupplierCatalog({ offset: 100, limit: 100, query: "shirt" });
  assert.equal(catalog.products.length, 1);
  assert.equal(catalog.products[0].supplier, "Mohasagor");
  assert.equal(catalog.total, 205);
  assert.equal(catalog.offset, 100);
  assert.equal(catalog.hasMore, true);
  assert.equal(calls.some((call) => call.method === "range" && call.from === 100 && call.to === 199), true);
  assert.equal(calls.some((call) => call.method === "ilike" && call.column === "title"), true);
  assert.equal(calls.some((call) => call.method === "ilike" && call.column === "image_url" && call.value === "%mohasagor%"), true);

  const product = await api.saveProduct({ id: "user-1" }, { id: "store-1" }, { title: "New product", price: 50 });
  assert.equal(product.id, "new-row-id");
  assert.equal(calls.some((call) => call.method === "insert" && call.table === "products"), true);

  const ticket = await api.createTicket({ id: "user-1" }, { id: "store-1" }, { id: "TK-1", subject: "Help", messages: [] });
  assert.equal(ticket.id, "TK-1");
  assert.equal(ticket.uuid, "new-row-id");
  assert.equal(calls.some((call) => call.method === "insert" && call.table === "tickets"), true);

  const updated = await api.updateTicket({ id: "TK-1", uuid: "new-row-id", subject: "Updated", messages: [] });
  assert.equal(updated.subject, "Updated");
  assert.equal(calls.some((call) => call.method === "update" && call.table === "tickets"), true);

  const workspaceDb = {
    from(table) {
      return {
        select() {
          if (table === "stores") return query({ data: [{ id: "store-1", slug: "seller", store_name: "Seller store", theme: "midnight" }] });
          if (table === "products") return query({ data: [catalogProducts[0]] });
          if (table === "orders") return query({ data: [{ id: "order-1", customer_name: "Buyer", customer_phone: "01", amount: 75, created_at: "2026-01-01T00:00:00Z" }] });
          return query({ data: [{ id: "ticket-row-1", ticket_id: "TK-1", subject: "Remote help", messages: [] }] });
        }
      };
    }
  };
  window.DOKKANIO_SUPABASE_CONFIG.publishableKey = "workspace-test-key";
  window.supabase.createClient = () => workspaceDb;
  const workspace = await api.loadWorkspace({ id: "user-1", email: "seller@example.com" });
  assert.equal(workspace.store.id, "store-1");
  assert.equal(workspace.products.length, 1);
  assert.equal(workspace.orders[0].customer, "Buyer");
  assert.equal(workspace.tickets[0].id, "TK-1");
  console.log("live.js tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
