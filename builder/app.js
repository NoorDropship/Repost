const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function bdt(value) {
  return "৳" + Number(value || 0).toLocaleString("en-IN");
}

function orderDate(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return iso || "";
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

const defaultStore = {
  theme: "midnight",
  template: "landing",
  font: "Inter",
  accent: "#6758df",
  name: "My Dokkanio Store",
  slug: "",
  meta: {},
  products: []
};

const defaultSettings = {
  fullName: "",
  phone: "",
  city: "Dhaka, Bangladesh",
  sound: true,
  autoCredit: true,
  paymentMethod: "COD"
};

const state = {
  user: JSON.parse(localStorage.getItem("dk-builder-user") || "null"),
  store: Object.assign({}, defaultStore, JSON.parse(localStorage.getItem("dk-builder-store") || "null") || {}),
  data: { orders: [], tickets: [], settings: Object.assign({}, defaultSettings) },
  panel: "overview"
};

function dataKey() {
  return `dk-builder-data-${(state.user && state.user.id) || "guest"}`;
}

function loadData() {
  const saved = JSON.parse(localStorage.getItem(dataKey()) || "null");
  state.data = {
    orders: (saved && saved.orders) || [],
    tickets: (saved && saved.tickets) || [],
    settings: Object.assign({}, defaultSettings, (saved && saved.settings) || {})
  };
}

function saveData() {
  localStorage.setItem(dataKey(), JSON.stringify(state.data));
}

function supabaseConfig() {
  return window.DOKKANIO_SUPABASE_CONFIG || null;
}

function currentTheme() {
  return localStorage.getItem("dk-builder-theme") || "dark";
}

function applyTheme() {
  document.documentElement.dataset.theme = currentTheme();
}

function setTheme(theme) {
  localStorage.setItem("dk-builder-theme", theme);
  applyTheme();
  renderSettings();
}

function setUser(user) {
  state.user = user;
  localStorage.setItem("dk-builder-user", JSON.stringify(user));
  $("#shellUserName").textContent = user && user.email ? user.email : "Seller";
  $("#shellUserEmail").textContent = user && user.email ? user.email : "";
  $("#shellAvatar").textContent = user && user.email ? user.email[0].toUpperCase() : "S";
  loadData();
  syncDashboardStore();
  renderDashboard();
  if (user) showView("editor");
}

const PANEL_META = {
  overview: { title: "Overview", subtitle: "Your store at a glance" },
  orders: { title: "Orders", subtitle: "Orders for your store" },
  products: { title: "Products", subtitle: "Your products and imports" },
  tickets: { title: "Tickets", subtitle: "Support tickets" },
  settings: { title: "Settings", subtitle: "Store profile, payments and appearance" }
};

function showPanel(name) {
  state.panel = name;
  $$(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.panel === name));
  $$("[data-panel-page]").forEach((page) => page.classList.toggle("hidden", page.dataset.panelPage !== name));
  const meta = PANEL_META[name] || PANEL_META.overview;
  $("#pageTitle").textContent = meta.title;
  $("#crumbCurrent").textContent = meta.title;
  $("#pageSubtitle").textContent = meta.subtitle;
  $("#shell").classList.remove("drawer-open");
  $("#sideBackdrop").classList.add("hidden");
  renderPanel(name);
}

function renderPanel(name) {
  if (name === "overview") renderOverview();
  if (name === "orders") renderOrders();
  if (name === "products") renderProducts();
  if (name === "tickets") renderTickets();
  if (name === "settings") renderSettings();
}

function renderDashboard() {
  renderPanel(state.panel);
}

function showView(name) {
  $$(".view").forEach((view) => view.classList.toggle("active", view.id === name));
  $$("[data-view]").forEach((button) => button.classList.toggle("active", button.dataset.view === name));
  if (name === "dashboard") showPanel(state.panel);
  if (name === "editor") syncStudio();
}

function renderKpis() {
  const orders = state.data.orders;
  const revenue = orders.filter((o) => o.status === "paid").reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
  const openTickets = state.data.tickets.filter((t) => t.status !== "closed").length;
  const kpis = [
    { label: "Net revenue", value: bdt(revenue) },
    { label: "Orders", value: String(orders.length) },
    { label: "Products", value: String((state.store.products || []).length) },
    { label: "Open tickets", value: String(openTickets) }
  ];
  $("#kpiGrid").innerHTML = kpis.map((kpi) => `<div class="kpi-card"><div class="kpi-label">${kpi.label}</div><div class="kpi-value">${kpi.value}</div></div>`).join("");
}

function renderRevenueChart() {
  const orders = state.data.orders.filter((o) => o.status === "paid");
  const total = orders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
  $("#chartTotal").textContent = bdt(total);
  if (!orders.length) {
    $("#revenueChart").innerHTML = '<p class="muted">No orders yet — your revenue will appear here.</p>';
    return;
  }
  const byDate = {};
  orders.forEach((o) => {
    const day = o.date || "unknown";
    byDate[day] = (byDate[day] || 0) + (Number(o.amount) || 0);
  });
  const entries = Object.entries(byDate).sort((a, b) => a[0].localeCompare(b[0]));
  const max = Math.max(...entries.map(([, value]) => value)) || 1;
  const W = 640;
  const H = 220;
  const PAD = { top: 16, right: 12, bottom: 28, left: 52 };
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const slot = innerW / entries.length;
  const barW = Math.min(48, slot * 0.6);
  let bars = "";
  let labels = "";
  entries.forEach(([day, value], i) => {
    const x = PAD.left + slot * i + (slot - barW) / 2;
    const h = (value / max) * innerH;
    const y = PAD.top + innerH - h;
    bars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(h, 1).toFixed(1)}" rx="4" fill="var(--accent)"/>`;
    labels += `<text x="${(x + barW / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="axis-text">${day}</text>`;
  });
  $("#revenueChart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Revenue chart">${bars}${labels}</svg>`;
}

function renderRecentOrders() {
  const orders = state.data.orders.slice(-5).reverse();
  $("#recentCount").textContent = state.data.orders.length;
  $("#recentOrders").innerHTML = orders.length
    ? `<ul class="channel-list">${orders.map((o) => `<li class="ch-row"><b>${o.customer || o.id}</b><span>${bdt(o.amount)} · ${o.status || ""}</span></li>`).join("")}</ul>`
    : "No orders yet.";
}

function renderOverview() {
  renderKpis();
  renderRevenueChart();
  renderRecentOrders();
}

const orderState = { query: "", status: "all" };

function filteredOrders() {
  const q = orderState.query.trim().toLowerCase();
  return state.data.orders.filter((o) => (orderState.status === "all" || o.status === orderState.status) &&
    (!q || String(o.customer || "").toLowerCase().includes(q) || String(o.id).toLowerCase().includes(q) || String(o.email || "").toLowerCase().includes(q)));
}

function renderOrders() {
  const rows = filteredOrders();
  $("#orderCount").textContent = rows.length;
  $("#ordersBody").innerHTML = rows.length ? rows.map((o) => `
    <tr>
      <td>${o.id}</td>
      <td><span class="cust"><b>${o.customer || ""}</b><span>${o.email || ""}</span></span></td>
      <td><span class="status-pill ${o.status}">${o.status ? o.status[0].toUpperCase() + o.status.slice(1) : ""}</span></td>
      <td>${o.channel || ""}</td>
      <td>${o.date ? orderDate(o.date) : ""}</td>
      <td class="num amount ${o.status === "refunded" ? "refunded" : ""}">${bdt(o.amount)}</td>
    </tr>`).join("") : `<tr class="empty-row"><td colspan="6">No orders yet.</td></tr>`;
}

function renderProducts() {
  const products = state.store.products || [];
  $("#productCount").textContent = products.length;
  $("#productList").innerHTML = products.length
    ? `<ul class="channel-list">${products.map((p) => `<li class="ch-row"><b>${p.title}</b><span>${bdt(p.price)}${p.category ? " · " + p.category : ""}</span></li>`).join("")}</ul>`
    : "No products yet — import your first product.";
}

function renderTickets() {
  const tickets = state.data.tickets;
  $("#ticketCount").textContent = tickets.length;
  $("#ticketList").innerHTML = tickets.length
    ? `<ul class="channel-list">${tickets.map((t) => `<li class="ch-row"><b>${t.subject}</b><span>${t.category} · ${t.status}</span></li>`).join("")}</ul>`
    : "No tickets yet.";
}

function renderSettings() {
  const s = state.data.settings;
  $("#setFullName").value = s.fullName || "";
  $("#setPhone").value = s.phone || "";
  $("#setShop").value = state.store.name || "";
  $("#setCity").value = s.city || "";
  $("#setPaymentMethod").value = s.paymentMethod || "COD";
  $("#prefSound").checked = !!s.sound;
  $("#prefCredit").checked = !!s.autoCredit;
  $$("#themeControl button").forEach((btn) => btn.classList.toggle("active", btn.dataset.themeChoice === currentTheme()));
}

function openAuth(mode = "login") {
  $("#authModal").classList.remove("hidden");
  $("#authTitle").textContent = mode === "signup" ? "Create account" : "Login";
  $("#authSubmit").textContent = mode === "signup" ? "Sign up" : "Login";
  $("#nameField").classList.toggle("hidden", mode !== "signup");
  $("#authSwitch").textContent = mode === "signup" ? "Already have an account? Login" : "Need an account? Sign up";
  $("#authForm").dataset.mode = mode;
}

/* ================= Store editor bridge ================= */

function studioFrame() {
  return document.getElementById("storeEditorFrame");
}

function postToStudio(message) {
  const frame = studioFrame();
  if (!frame || !frame.contentWindow) return;
  try { frame.contentWindow.postMessage(message, "*"); } catch (_) {}
}

function buildCatalogPayload() {
  return (state.store.products || []).map((product) => ({
    id: product.id == null ? "" : product.id,
    title: product.title || "Product",
    price: Number(product.price) || 0,
    category: product.category || product.brand || "",
    description: product.description || "",
    image_url: product.image_url || "",
    stock: product.stock,
    stock_status: product.stock_status
  })).filter((product) => product.title);
}

function sendCatalog() {
  postToStudio({ type: "dokkanio-catalog-data", products: buildCatalogPayload() });
}

function sendContext() {
  const meta = state.store.meta || {};
  postToStudio({
    type: "dokkanio-studio-context",
    firstTime: !state.store.id,
    storeName: state.store.name || "",
    storeCategory: meta.store_category || "auto",
    sectionsOff: meta.sections_off || {},
    heroPhoto: meta.banner_url || "",
    featuredId: meta.featured_product_id || "",
    storeMode: meta.store_mode || "normal",
    productOptions: meta.product_options || {}
  });
}

function sendSlug() {
  postToStudio({ type: "dokkanio-studio-slug", slug: state.store.slug || "" });
}

function syncDashboardStore() {
  const nameEl = document.querySelector(".ws-meta b");
  const metaEl = document.querySelector(".ws-meta span");
  if (nameEl) nameEl.textContent = state.store.name || "Dokkanio";
  if (metaEl) metaEl.textContent = state.store.slug ? `${state.store.slug}.dokkanio.com` : "Scale plan";
}

function syncStudio() {
  sendContext();
  sendCatalog();
  sendSlug();
  syncDashboardStore();
}

async function persistStore() {
  state.store.id = state.store.id || `store-${Math.random().toString(36).slice(2, 10)}`;
  localStorage.setItem("dk-builder-store", JSON.stringify(state.store));
  syncDashboardStore();
  const config = supabaseConfig();
  if (config && state.user && window.supabase) {
    try {
      const client = window.supabase.createClient(config.url, config.publishableKey);
      const { error } = await client.from("builder_stores").upsert({
        user_id: state.user.id,
        theme: state.store.theme,
        template: state.store.template,
        font: state.store.font,
        accent: state.store.accent,
        name: state.store.name
      });
      if (error) console.warn("Supabase save skipped:", error.message);
    } catch (error) {
      console.warn("Supabase save skipped:", error.message);
    }
  }
}

function applySaveConfig(config) {
  const meta = state.store.meta || (state.store.meta = {});
  if (config.storeName != null && String(config.storeName).trim()) state.store.name = String(config.storeName).trim().slice(0, 60);
  if (config.heroHeadline != null) meta.hero_headline = String(config.heroHeadline);
  if (config.heroSub != null) meta.hero_sub = String(config.heroSub);
  if (config.ctaText != null) meta.cta_text = String(config.ctaText);
  if (typeof config.heroPhoto === "string") meta.banner_url = config.heroPhoto.trim();
  if (typeof config.storeCategory === "string") meta.store_category = config.storeCategory.slice(0, 24);
  if (typeof config.sectionsOff === "string") {
    try { meta.sections_off = JSON.parse(config.sectionsOff) || {}; } catch (_) {}
  }
  if (config.dkVars && typeof config.dkVars === "object") meta.dk_theme = { name: String(config.themeName || ""), vars: config.dkVars };
  if (typeof config.featuredId === "string") meta.featured_product_id = config.featuredId.trim();
  if (config.storeMode === "normal" || config.storeMode === "featured") meta.store_mode = config.storeMode;
  if (typeof config.productOptions === "string") {
    try { meta.product_options = JSON.parse(config.productOptions) || {}; } catch (_) {}
  }
}

const RESERVED_SLUGS = ["index", "404", "store", "stores", "dashboard", "admin", "login", "api", "assets", "www", "app", "cdn-cgi"];

function cleanSlug(slug) {
  return String(slug || "").toLowerCase().trim().replace(/[^a-z0-9-]/g, "");
}

function slugProblem(slug) {
  if (slug.length < 3 || slug.length > 40) return "Must be 3-40 letters, numbers or dashes.";
  if (RESERVED_SLUGS.includes(slug)) return "That address is reserved.";
  return "";
}

window.addEventListener("message", (event) => {
  const d = event && event.data;
  if (!d || typeof d.type !== "string") return;
  if (d.type === "dokkanio-studio-hello") {
    sendContext();
  } else if (d.type === "dokkanio-studio-request-catalog") {
    sendCatalog();
  } else if (d.type === "dokkanio-studio-get-slug") {
    sendSlug();
  } else if (d.type === "dokkanio-studio-check-slug" && d.slug != null) {
    const wanted = cleanSlug(d.slug);
    const reason = slugProblem(wanted);
    postToStudio({ type: "dokkanio-studio-slug-status", slug: d.slug, available: !reason, reason });
  } else if (d.type === "dokkanio-studio-set-slug" && d.slug != null) {
    const wanted = cleanSlug(d.slug);
    const reason = slugProblem(wanted);
    if (reason) {
      postToStudio({ type: "dokkanio-studio-slug-set", ok: false, slug: wanted, reason });
    } else {
      state.store.slug = wanted;
      persistStore();
      sendSlug();
      postToStudio({ type: "dokkanio-studio-slug-set", ok: true, slug: wanted, reason: "" });
      renderDashboard();
    }
  } else if (d.type === "dokkanio-studio-save-preview" && d.config) {
    applySaveConfig(d.config);
    persistStore();
    renderDashboard();
  } else if (d.type === "dokkanio-studio-update-product-desc" && d.id != null) {
    const pid = String(d.id);
    const products = state.store.products || [];
    const idx = products.findIndex((product) => String(product.id) === pid);
    if (idx !== -1) {
      products[idx] = Object.assign({}, products[idx], { description: String(d.description == null ? "" : d.description).slice(0, 4000) });
      state.store.products = products;
      persistStore();
      sendCatalog();
      renderDashboard();
    }
    postToStudio({ type: "dokkanio-studio-desc-saved", id: pid, ok: true });
  } else if (d.type === "dokkanio-studio-exit") {
    showView("dashboard");
  } else if (d.type === "dk-catalog-import" && d.title) {
    const title = String(d.title).trim().slice(0, 300);
    const products = state.store.products || (state.store.products = []);
    if (products.some((product) => product.title === title)) {
      postToStudio({ type: "dk-catalog-import-done", ok: true, title, duplicate: true });
      return;
    }
    products.push({
      id: `local-${Math.random().toString(36).slice(2, 10)}`,
      title,
      price: Math.max(0, Number(d.price) || 0),
      image_url: String(d.image_url || ""),
      description: String(d.description || ""),
      category: String(d.category || "").slice(0, 60),
      stock: d.stock,
      stock_status: d.stock_status
    });
    persistStore();
    sendCatalog();
    renderDashboard();
    postToStudio({ type: "dk-catalog-import-done", ok: true, title });
  } else if (d.type === "dk-supplier-catalog-request") {
    postToStudio({ type: "dk-supplier-catalog-data", products: [], message: "The Supplier Catalog is not connected in the builder yet." });
  }
});

/* ================= Auth ================= */

async function handleAuth(event) {
  event.preventDefault();
  const mode = $("#authForm").dataset.mode || "login";
  const email = $("#authEmail").value.trim();
  const password = $("#authPass").value;
  const config = supabaseConfig();
  if (config && window.supabase) {
    const client = window.supabase.createClient(config.url, config.publishableKey);
    const result = mode === "signup"
      ? await client.auth.signUp({ email, password, options: { data: { name: $("#authName").value } } })
      : await client.auth.signInWithPassword({ email, password });
    if (result.error) {
      $("#authNote").textContent = result.error.message;
      return;
    }
    setUser(result.data.user);
    $("#authModal").classList.add("hidden");
    return;
  }
  setUser({ id: `demo-${Math.random().toString(36).slice(2, 10)}`, email });
  $("#authModal").classList.add("hidden");
}

$("#authSwitch").addEventListener("click", () => openAuth($("#authForm").dataset.mode === "signup" ? "login" : "signup"));
$("#demoLogin").addEventListener("click", () => {
  setUser({ id: `demo-${Math.random().toString(36).slice(2, 10)}`, email: "demo@dokkanio.com" });
  $("#authModal").classList.add("hidden");
});
$("#authForm").addEventListener("submit", handleAuth);

/* ================= Dashboard events ================= */

$("#collapseBtn").addEventListener("click", () => $("#shell").classList.toggle("collapsed"));

$("#mobileMenuBtn").addEventListener("click", () => {
  $("#shell").classList.add("drawer-open");
  $("#sideBackdrop").classList.remove("hidden");
});
$("#sideBackdrop").addEventListener("click", () => {
  $("#shell").classList.remove("drawer-open");
  $("#sideBackdrop").classList.add("hidden");
});

$$(".nav-item").forEach((item) => item.addEventListener("click", (event) => {
  event.preventDefault();
  showPanel(item.dataset.panel);
}));

$("#globalSearch").addEventListener("input", (event) => {
  orderState.query = event.target.value;
  renderOrders();
});

$$(".status-filters button").forEach((btn) => btn.addEventListener("click", () => {
  $$(".status-filters button").forEach((b) => b.classList.toggle("active", b === btn));
  orderState.status = btn.dataset.status;
  renderOrders();
}));

$("#exportBtn").addEventListener("click", () => {
  const rows = filteredOrders();
  const csv = ["id,customer,email,status,channel,date,amount", ...rows.map((o) => [o.id, o.customer, o.email, o.status, o.channel, o.date, o.amount].join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "dokkanio-orders.csv";
  a.click();
  URL.revokeObjectURL(a.href);
});

$("#editorBackToDashboard").addEventListener("click", () => showView("dashboard"));
$$("[data-view]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.view)));

$("#productForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const title = $("#productTitle").value.trim();
  if (!title) return;
  const products = state.store.products || (state.store.products = []);
  products.push({
    id: `local-${Math.random().toString(36).slice(2, 10)}`,
    title,
    price: Math.max(0, Number($("#productPrice").value) || 0),
    category: $("#productCategory").value.trim(),
    image_url: $("#productImage").value.trim(),
    description: $("#productDescription").value.trim(),
    stock: null,
    stock_status: null
  });
  event.target.reset();
  persistStore();
  sendCatalog();
  renderProducts();
  renderKpis();
});

$("#ticketForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const subject = $("#ticketSubject").value.trim();
  const message = $("#ticketMessage").value.trim();
  if (!subject || !message) return;
  state.data.tickets.push({
    id: `t-${Math.random().toString(36).slice(2, 10)}`,
    subject,
    category: $("#ticketCategory").value,
    message,
    status: "open",
    date: new Date().toISOString().slice(0, 10)
  });
  saveData();
  event.target.reset();
  renderTickets();
  renderKpis();
});

$("#profileForm").addEventListener("submit", (event) => {
  event.preventDefault();
  state.data.settings.fullName = $("#setFullName").value.trim();
  state.data.settings.phone = $("#setPhone").value.trim();
  state.data.settings.city = $("#setCity").value.trim();
  state.store.name = $("#setShop").value.trim() || state.store.name;
  saveData();
  persistStore();
  syncDashboardStore();
});

$("#prefsForm").addEventListener("submit", (event) => {
  event.preventDefault();
  state.data.settings.paymentMethod = $("#setPaymentMethod").value;
  state.data.settings.sound = $("#prefSound").checked;
  state.data.settings.autoCredit = $("#prefCredit").checked;
  saveData();
});

$$("#themeControl button").forEach((btn) => btn.addEventListener("click", () => setTheme(btn.dataset.themeChoice)));

if (supabaseConfig() && !window.supabase) {
  const script = document.createElement("script");
  script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
  document.head.appendChild(script);
}

applyTheme();
setUser(state.user);
showPanel(state.panel);
if (!state.user) openAuth("login");
