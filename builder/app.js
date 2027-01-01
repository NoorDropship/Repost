const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function bdt(value) {
  return "৳" + Number(value || 0).toLocaleString("en-IN");
}

function orderDate(iso) {
  const value = String(iso || "");
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
  }
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return value;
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

const STATUS_META = {
  pending: { label: "Pending", className: "pending" },
  paid: { label: "Paid", className: "paid" },
  confirmed: { label: "Confirmed", className: "paid" },
  processing: { label: "Processing", className: "processing" },
  "hub processing (dokkanio)": { label: "Hub Processing", className: "processing" },
  packed: { label: "Packed", className: "packed" },
  shipped: { label: "Shipped", className: "shipped" },
  delivered: { label: "Delivered", className: "delivered" },
  refunded: { label: "Refunded", className: "refunded" },
  returned: { label: "Returned", className: "returned" },
  "returned (customer sent back)": { label: "Returned", className: "returned" },
  failed: { label: "Failed", className: "failed" },
  cancelled: { label: "Cancelled", className: "failed" },
  canceled: { label: "Cancelled", className: "failed" }
};

const STATUS_GROUPS = {
  "hub processing (dokkanio)": "processing",
  "returned (customer sent back)": "returned",
  cancelled: "failed",
  canceled: "failed"
};

function normalizeStatus(value) {
  return String(value || "pending").toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

function statusGroup(value) {
  const key = normalizeStatus(value);
  return STATUS_GROUPS[key] || key;
}

function orderStatus(order) {
  const raw = String(order.fulfillment_status || order.status || "pending");
  const key = normalizeStatus(raw);
  const meta = STATUS_META[key] || STATUS_META[statusGroup(raw)] || { label: raw, className: "unknown" };
  return { key: statusGroup(raw), label: meta.label, className: meta.className };
}

function orderStatusKeys(order) {
  const statuses = [order.status, order.fulfillment_status].filter(Boolean);
  return (statuses.length ? statuses : ["pending"]).map(statusGroup);
}

function isRevenueOrder(order) {
  return orderStatusKeys(order).some((key) => ["paid", "confirmed", "shipped", "delivered"].includes(key));
}

function freshStore() {
  return Object.assign({}, defaultStore, { meta: {}, products: [] });
}

const state = {
  user: JSON.parse(localStorage.getItem("dk-builder-user") || "null"),
  store: freshStore(),
  data: { orders: [], tickets: [], settings: Object.assign({}, defaultSettings) },
  panel: "overview"
};

function storeKey() {
  return `dk-builder-store-${(state.user && state.user.id) || "guest"}`;
}

function loadStore() {
  const saved = JSON.parse(localStorage.getItem(storeKey()) || "null");
  const legacy = JSON.parse(localStorage.getItem("dk-builder-store") || "null");
  const source = state.user ? (saved || legacy) : null;
  state.store = Object.assign(freshStore(), source || {});
  if (state.user && !saved && source) {
    localStorage.setItem(storeKey(), JSON.stringify(state.store));
  }
  if (state.user) localStorage.removeItem("dk-builder-store");
}

const rangeState = { range: "30d" };
let chartView = "chart";
const RANGE_LONG = { "7d": "Last 7 days", "30d": "Last 30 days", "90d": "Last 90 days", "12m": "Last 12 months" };
const RANGE_CONF = {
  "7d": { count: 7, unit: "day" },
  "30d": { count: 30, unit: "day" },
  "90d": { count: 13, unit: "week" },
  "12m": { count: 12, unit: "month" }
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
  loadStore();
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
  $("#pageSubtitle").textContent = name === "overview" ? `${RANGE_LONG[rangeState.range]} · compared with the previous period` : meta.subtitle;
  $("#rangeControl").classList.toggle("hidden", name !== "overview");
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

function sparklinePath(values, w = 100, h = 34) {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  return values.map((v, i) => {
    const x = (i / (values.length - 1)) * w;
    const y = h - ((v - min) / range) * (h - 4) - 2;
    return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
}

function renderKpis() {
  const revenueSeries = buildSeries(rangeState.range).map((point) => point.current);
  const revenue = state.data.orders.filter(isRevenueOrder).reduce((sum, order) => sum + (Number(order.amount) || 0), 0);
  const kpis = [
    { label: "Net revenue", value: bdt(revenue), values: revenueSeries },
    { label: "Active customers", value: "0", values: Array(14).fill(0) },
    { label: "Conversion", value: "0.00%", values: Array(14).fill(0) },
    { label: "Churn", value: "0.00%", values: Array(14).fill(0) }
  ];
  $("#kpiGrid").innerHTML = kpis.map((kpi) => {
    const hasActivity = kpi.values.some((value) => value !== 0);
    const hasTrend = kpi.values.some((value, index) => value !== kpi.values[0]);
    const spark = hasTrend ? `<svg class="spark" viewBox="0 0 100 34" preserveAspectRatio="none"><path d="${sparklinePath(kpi.values)}" fill="none" stroke="var(--accent)" stroke-width="1.5"/></svg>` : "";
    return `<div class="kpi-card">
      <div class="kpi-label">${kpi.label}</div>
      <div class="kpi-value">${kpi.value}</div>
      <div class="kpi-delta${hasActivity ? "" : " neutral"}">${hasActivity ? "▲" : "—"} 0.0%</div>
      ${spark}
    </div>`;
  }).join("");
}

function compactNumber(value, maximumFractionDigits = 0) {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits }).format(value);
}

function niceAxisMax(value) {
  if (value <= 0) return 4;
  const roughStep = value / 4;
  const power = 10 ** Math.floor(Math.log10(roughStep));
  const fraction = roughStep / power;
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return niceFraction * power * 4;
}

function buildSeries(range) {
  const conf = RANGE_CONF[range];
  const now = Date.now();
  const DAY = 86400000;
  const buckets = [];
  for (let i = 0; i < conf.count; i += 1) {
    let start;
    if (conf.unit === "month") {
      const d = new Date(now);
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() - (conf.count - 1 - i));
      start = d.getTime();
    } else {
      const current = new Date(now);
      current.setUTCHours(0, 0, 0, 0);
      if (conf.unit === "week") {
        const day = current.getUTCDay();
        current.setUTCDate(current.getUTCDate() - ((day + 6) % 7));
      }
      const step = conf.unit === "week" ? 7 : 1;
      start = current.getTime() - (conf.count - 1 - i) * step * DAY;
    }
    const d = new Date(start);
    const month = MONTHS[d.getUTCMonth()];
    const label = conf.unit === "month" ? `${month} ${d.getUTCFullYear()}` : conf.unit === "week" ? `Week of ${month} ${d.getUTCDate()}` : `${month} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
    const tick = conf.unit === "month" ? month : `${month} ${d.getUTCDate()}`;
    buckets.push({ start, label, tick, current: 0, previous: 0 });
  }
  state.data.orders.filter(isRevenueOrder).forEach((o) => {
    const t = new Date(o.date || o.created_at).getTime();
    if (Number.isNaN(t)) return;
    for (let i = buckets.length - 1; i >= 0; i -= 1) {
      if (t >= buckets[i].start) {
        buckets[i].current += Number(o.amount) || 0;
        break;
      }
    }
  });
  return buckets;
}

function renderRevenueChart() {
  const points = buildSeries(rangeState.range);
  const total = points.reduce((sum, p) => sum + p.current, 0);
  $("#chartTotal").textContent = bdt(total);
  $("#revenueTableBody").innerHTML = points.map((p) => `<tr><th scope="row">${p.label}</th><td>${bdt(p.current)}</td><td>${bdt(p.previous)}</td></tr>`).join("");

  const W = 640;
  const H = 240;
  const PAD = { top: 16, right: 12, bottom: 28, left: 52 };
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const maxV = niceAxisMax(Math.max(...points.map((p) => Math.max(p.current, p.previous))));
  const hasCurrent = points.some((p) => p.current !== 0);
  const hasPrevious = points.some((p) => p.previous !== 0);
  const x = (i) => PAD.left + (points.length === 1 ? innerW / 2 : (i * innerW) / (points.length - 1));
  const y = (v) => PAD.top + innerH - (v / maxV) * innerH;
  const linePath = (key) => points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(" ");
  const areaPath = `${linePath("current")} L${x(points.length - 1).toFixed(1)},${(PAD.top + innerH).toFixed(1)} L${x(0).toFixed(1)},${(PAD.top + innerH).toFixed(1)} Z`;
  let grid = "";
  for (let t = 0; t <= 4; t += 1) {
    const v = (maxV / 4) * t;
    const yy = y(v);
    grid += `<line x1="${PAD.left}" x2="${W - PAD.right}" y1="${yy}" y2="${yy}" stroke="var(--line)" ${t === 0 ? "" : 'stroke-dasharray="2 4"'}/>`;
    grid += `<text x="${PAD.left - 8}" y="${yy}" dy="0.32em" text-anchor="end" class="axis-text">${compactNumber(v, maxV < 4 ? 1 : 0)}</text>`;
  }
  const labelEvery = Math.max(1, Math.ceil(points.length / 6));
  let labels = "";
  points.forEach((p, i) => {
    const last = points.length - 1;
    const show = i === last || (i % labelEvery === 0 && last - i >= labelEvery * 0.7);
    if (!show) return;
    labels += `<text x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="${i === 0 ? "start" : i === last ? "end" : "middle"}" class="axis-text">${p.tick}</text>`;
  });
  $("#revenueChart").innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Revenue chart" id="revenueSvg">
      <defs><linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.25"/>
        <stop offset="100%" stop-color="var(--accent)" stop-opacity="0"/>
      </linearGradient></defs>
      ${grid}
      ${labels}
      ${hasPrevious ? `<path d="${linePath("previous")}" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 4" stroke-linecap="round"/>` : ""}
      ${hasCurrent ? `<path d="${areaPath}" fill="url(#revGrad)"/>` : ""}
      <path d="${linePath("current")}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <g id="chartHover" class="hidden">
        <line id="hoverLine" y1="${PAD.top}" y2="${PAD.top + innerH}" stroke="var(--line-strong)"/>
        <circle id="hoverPrev" r="3.5" fill="var(--card)" stroke="var(--muted)" stroke-width="1.5"/>
        <circle id="hoverCur" r="4.5" fill="var(--accent)" stroke="var(--card)" stroke-width="2"/>
      </g>
    </svg>`;
  const svg = $("#revenueSvg");
  const tooltip = $("#chartTooltip");
  const hover = $("#chartHover");
  svg.addEventListener("mousemove", (event) => {
    const rect = svg.getBoundingClientRect();
    const scale = W / rect.width;
    const px = (event.clientX - rect.left) * scale;
    let idx = Math.round(((px - PAD.left) / innerW) * (points.length - 1));
    idx = Math.max(0, Math.min(points.length - 1, idx));
    const p = points[idx];
    hover.classList.remove("hidden");
    $("#hoverLine").setAttribute("x1", x(idx));
    $("#hoverLine").setAttribute("x2", x(idx));
    $("#hoverPrev").setAttribute("cx", x(idx));
    $("#hoverPrev").setAttribute("cy", y(p.previous));
    $("#hoverCur").setAttribute("cx", x(idx));
    $("#hoverCur").setAttribute("cy", y(p.current));
    tooltip.classList.remove("hidden");
    tooltip.innerHTML = `<b>${p.label}</b><br>${bdt(p.current)} · prior ${bdt(p.previous)}`;
    tooltip.style.left = `${x(idx) / scale + 12}px`;
  });
  svg.addEventListener("mouseleave", () => {
    hover.classList.add("hidden");
    tooltip.classList.add("hidden");
  });
}

function applyChartView() {
  $("#revenueChart").classList.toggle("hidden", chartView !== "chart");
  $("#revenueTable").classList.toggle("hidden", chartView !== "table");
  $$("#chartView button").forEach((b) => b.classList.toggle("active", b.dataset.chartView === chartView));
}

function renderRecentOrders() {
  const orders = state.data.orders.slice(-6).reverse();
  $("#recentCount").textContent = state.data.orders.length;
  $("#recentOrdersBody").innerHTML = orders.length ? orders.map(orderRow).join("") : `<tr class="empty-row"><td colspan="6">No orders yet.</td></tr>`;
}

function renderOverview() {
  renderKpis();
  renderRevenueChart();
  renderRecentOrders();
  applyChartView();
}

const orderState = { query: "", status: "all" };

function filteredOrders() {
  const q = orderState.query.trim().toLowerCase();
  return state.data.orders.filter((o) => {
    const matchesStatus = orderState.status === "all" || orderStatusKeys(o).includes(orderState.status);
    const customer = o.customer || o.customer_name || "";
    const email = o.email || o.customer_phone || "";
    return matchesStatus && (!q || String(customer).toLowerCase().includes(q) || String(o.id || "").toLowerCase().includes(q) || String(email).toLowerCase().includes(q));
  });
}

function orderRow(o) {
  const status = orderStatus(o);
  const customer = o.customer || o.customer_name || "";
  const email = o.email || o.customer_phone || "";
  const channel = o.channel || o.payment_method || "";
  const date = o.date || o.created_at || "";
  const isReturned = ["refunded", "returned"].includes(status.className);
  return `<tr>
    <td>${o.id}</td>
    <td><span class="cust"><b>${customer}</b><span>${email}</span></span></td>
    <td><span class="status-pill ${status.className}">${status.label}</span></td>
    <td>${channel}</td>
    <td>${date ? orderDate(date) : ""}</td>
    <td class="num amount ${isReturned ? "refunded" : ""}">${bdt(o.amount)}</td>
  </tr>`;
}

function renderOrders() {
  const rows = filteredOrders();
  $("#orderCount").textContent = rows.length;
  $("#ordersBody").innerHTML = rows.length ? rows.map(orderRow).join("") : `<tr class="empty-row"><td colspan="6">No orders yet.</td></tr>`;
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
  localStorage.setItem(storeKey(), JSON.stringify(state.store));
  localStorage.removeItem("dk-builder-store");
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

$$("#rangeControl button").forEach((btn) => btn.addEventListener("click", () => {
  $$("#rangeControl button").forEach((b) => b.classList.toggle("active", b === btn));
  rangeState.range = btn.dataset.range;
  $("#pageSubtitle").textContent = `${RANGE_LONG[rangeState.range]} · compared with the previous period`;
  renderOverview();
}));

$$("#chartView button").forEach((btn) => btn.addEventListener("click", () => {
  chartView = btn.dataset.chartView;
  applyChartView();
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
