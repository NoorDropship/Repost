const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function liveApi() {
  return window.DokkanioLive || null;
}

function setSyncStatus(text, error = false) {
  const element = $("#syncStatus");
  if (!element) return;
  element.textContent = text || "";
  element.classList.toggle("hidden", !text);
  element.style.color = error ? "var(--error)" : "";
}

function readJson(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return value == null ? fallback : value;
  } catch (_) {
    return fallback;
  }
}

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

/* r125: the order section shows ONLY three statuses — Processing (yellow),
   Delivered (green), Returned (red). Every supplier/raw status maps into one. */
const STATUS_META = {
  pending: { label: "Processing", className: "processing" },
  paid: { label: "Processing", className: "processing" },
  confirmed: { label: "Processing", className: "processing" },
  processing: { label: "Processing", className: "processing" },
  "hub processing (dokkanio)": { label: "Processing", className: "processing" },
  packed: { label: "Processing", className: "processing" },
  shipped: { label: "Processing", className: "processing" },
  delivered: { label: "Delivered", className: "delivered" },
  refunded: { label: "Returned", className: "returned" },
  returned: { label: "Returned", className: "returned" },
  "returned (customer sent back)": { label: "Returned", className: "returned" },
  failed: { label: "Returned", className: "returned" },
  cancelled: { label: "Returned", className: "returned" },
  canceled: { label: "Returned", className: "returned" }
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
  const meta = STATUS_META[key] || STATUS_META[statusGroup(raw)] || { label: "Processing", className: "processing" };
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
  user: readJson("dk-builder-user", null),
  store: freshStore(),
  data: { orders: [], tickets: [], settings: Object.assign({}, defaultSettings) },
  panel: "overview"
};

function storeKey() {
  return `dk-builder-store-${(state.user && state.user.id) || "guest"}`;
}

function loadStore() {
  const saved = readJson(storeKey(), null);
  const legacy = readJson("dk-builder-store", null);
  const source = state.user ? (saved || legacy) : null;
  state.store = Object.assign(freshStore(), source || {});
  /* r143: the store name chosen at SIGN UP is the store's real name - never leave the
     generic default in Settings when the account carries the actual name */
  const meta = (state.user && state.user.user_metadata) || {};
  const metaName = String(meta.full_name || meta.name || "").trim();
  if (metaName && (!state.store.name || state.store.name === defaultStore.name)) state.store.name = metaName;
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
  const saved = readJson(dataKey(), null);
  state.data = {
    orders: saved && Array.isArray(saved.orders) ? saved.orders : [],
    tickets: saved && Array.isArray(saved.tickets) ? saved.tickets : [],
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
  /* r130: the studio chrome follows the dashboard theme */
  postToStudio({ type: "dokkanio-theme", theme });
}

function setUser(user) {
  state.user = user;
  localStorage.setItem("dk-builder-user", JSON.stringify(user));
  $("#shellUserName").textContent = user && user.email ? user.email : "Seller";
  $("#shellUserEmail").textContent = user && user.email ? user.email : "";
  $("#shellAvatar").textContent = user && user.email ? user.email[0].toUpperCase() : "S";
  const api = liveApi();
  $("#adminTicketsNav").classList.toggle("hidden", !(api && api.isAdmin(user) && api.isLiveUser(user)));
  loadStore();
  loadData();
  syncDashboardStore();
  renderDashboard();
  if (user) showView("dashboard");
  if (api && api.isLiveUser(user)) loadLiveWorkspace();
  else setSyncStatus("");
}

const PANEL_META = {
  overview: { title: "Overview", subtitle: "Your store at a glance" },
  products: { title: "Catalog", subtitle: "Import from the Mohasagor supplier catalog" },
  storeProducts: { title: "Store Products", subtitle: "The products on your live store" },
  tickets: { title: "Tickets", subtitle: "Support tickets" },
  adminTickets: { title: "Admin tickets", subtitle: "All seller support tickets" },
  settings: { title: "Settings", subtitle: "Store profile, payments and appearance" }
};

function showPanel(name) {
  const api = liveApi();
  if (name === "adminTickets" && !(api && api.isAdmin(state.user) && api.isLiveUser(state.user))) name = "overview";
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
  if (name === "products") {
    renderCatalogCategories();
    /* r125: catalog is right there — load it as soon as the panel opens */
    if (!supplierCatalogUi.loaded) loadSupplierCatalog(true);
    else renderSupplierCatalog();
  }
  if (name === "tickets") renderTickets();
  if (name === "adminTickets") renderAdminTickets();
  if (name === "settings") renderSettings();
}

function renderDashboard() {
  renderPanel(state.panel);
}

function showView(name) {
  $$(".view").forEach((view) => view.classList.toggle("active", view.id === name));
  $$("[data-view]").forEach((button) => button.classList.toggle("active", button.dataset.view === name));
  if (name === "dashboard") showPanel(state.panel);
  /* r132: the Store Products top tab shows the editable My products list on its own page */
  if (name === "storeProducts") {
    renderProducts();
    const meta = PANEL_META.storeProducts;
    if (meta) { $("#pageTitle").textContent = meta.title; $("#crumbCurrent").textContent = meta.title; $("#pageSubtitle").textContent = meta.subtitle; $("#rangeControl").classList.add("hidden"); }
  }
  if (name === "editor") {
    postToStudio({ type: "dokkanio-theme", theme: currentTheme() });
    syncStudio();
  }
}

function sparklinePath(values, w = 100, h = 34) {
  if (!values || !values.length) return "";
  if (values.length === 1) return `M0,${h / 2} L${w},${h / 2}`;
  const max = Math.max(...values);
  const min = Math.min(...values);
  if (max === min) return `M0,${h / 2} L${w},${h / 2}`;
  const range = max - min;
  return values.map((value, index) => {
    const x = (index / (values.length - 1)) * w;
    const y = h - ((value - min) / range) * (h - 4) - 2;
    return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
}

function orderTimestamp(order) {
  const value = order && (order.date || order.created_at);
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

function makePeriodBuckets(range, previous = false) {
  const conf = RANGE_CONF[range];
  const DAY = 86400000;
  const now = new Date();
  let start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  if (conf.unit === "month") {
    start.setUTCDate(1);
    if (previous) start.setUTCMonth(start.getUTCMonth() - conf.count);
  } else {
    if (conf.unit === "week") {
      const day = start.getUTCDay();
      start.setUTCDate(start.getUTCDate() - ((day + 6) % 7));
    }
    const step = conf.unit === "week" ? 7 : 1;
    const offset = (conf.count - 1) * step + (previous ? conf.count * step : 0);
    start.setUTCDate(start.getUTCDate() - offset);
  }
  const buckets = [];
  for (let index = 0; index < conf.count; index += 1) {
    const bucketStart = new Date(start);
    if (conf.unit === "month") bucketStart.setUTCMonth(start.getUTCMonth() + index);
    else bucketStart.setTime(start.getTime() + index * (conf.unit === "week" ? 7 : 1) * DAY);
    const bucketEnd = new Date(bucketStart);
    if (conf.unit === "month") bucketEnd.setUTCMonth(bucketEnd.getUTCMonth() + 1);
    else bucketEnd.setTime(bucketEnd.getTime() + (conf.unit === "week" ? 7 : 1) * DAY);
    const month = MONTHS[bucketStart.getUTCMonth()];
    const label = conf.unit === "month" ? `${month} ${bucketStart.getUTCFullYear()}` : conf.unit === "week" ? `Week of ${month} ${bucketStart.getUTCDate()}` : `${month} ${bucketStart.getUTCDate()}, ${bucketStart.getUTCFullYear()}`;
    const tick = conf.unit === "month" ? month : `${month} ${bucketStart.getUTCDate()}`;
    buckets.push({ start: bucketStart.getTime(), end: bucketEnd.getTime(), label, tick, current: 0, previous: 0 });
  }
  return buckets;
}

function ordersForBuckets(orders, buckets) {
  if (!buckets.length) return [];
  const first = buckets[0];
  const last = buckets[buckets.length - 1];
  return orders.filter((order) => {
    const time = orderTimestamp(order);
    return time != null && time >= first.start && time < last.end;
  });
}

function metricValue(orders, metric) {
  if (metric === "revenue") return orders.filter(isRevenueOrder).reduce((sum, order) => sum + (Number(order.amount) || 0), 0);
  if (metric === "customers") return new Set(orders.map((order) => String(order.customer_phone || order.email || order.customer || order.customer_name || "").trim().toLowerCase()).filter(Boolean)).size;
  if (!orders.length) return 0;
  if (metric === "conversion") return (orders.filter(isRevenueOrder).length / orders.length) * 100;
  if (metric === "churn") return (orders.filter((order) => ["refunded", "returned", "failed"].includes(orderStatus(order).className)).length / orders.length) * 100;
  return 0;
}

function buildMetricSeries(range, metric) {
  const current = makePeriodBuckets(range, false);
  const previous = makePeriodBuckets(range, true);
  return current.map((bucket, index) => ({
    current: metricValue(ordersForBuckets(state.data.orders, [bucket]), metric),
    previous: metricValue(ordersForBuckets(state.data.orders, [previous[index]]), metric)
  }));
}

function kpiDelta(current, previous, metric) {
  if (current === 0 && previous === 0) return { text: "—", className: "neutral" };
  const difference = current - previous;
  if (difference === 0) return { text: "— 0.0%", className: "neutral" };
  const percent = previous === 0 ? 100 : Math.abs((difference / Math.abs(previous)) * 100);
  const positive = metric === "churn" ? difference < 0 : difference > 0;
  return { text: `${difference > 0 ? "▲" : "▼"} ${percent.toFixed(1)}%`, className: positive ? "positive" : "negative" };
}

function renderKpis() {
  const currentBuckets = makePeriodBuckets(rangeState.range, false);
  const previousBuckets = makePeriodBuckets(rangeState.range, true);
  const currentOrders = ordersForBuckets(state.data.orders, currentBuckets);
  const previousOrders = ordersForBuckets(state.data.orders, previousBuckets);
  const definitions = [
    { label: "Net revenue", metric: "revenue" },
    { label: "Active customers", metric: "customers" },
    { label: "Conversion", metric: "conversion" },
    { label: "Churn", metric: "churn" }
  ];
  const kpis = definitions.map((definition) => {
    const current = metricValue(currentOrders, definition.metric);
    const previous = metricValue(previousOrders, definition.metric);
    const series = buildMetricSeries(rangeState.range, definition.metric);
    const value = definition.metric === "revenue" ? bdt(current) : definition.metric === "customers" ? String(current) : `${current.toFixed(2)}%`;
    return Object.assign({}, definition, { value, current, previous, values: series.map((point) => point.current), delta: kpiDelta(current, previous, definition.metric) });
  });
  $("#kpiGrid").innerHTML = kpis.map((kpi) => {
    const hasActivity = kpi.values.some((value) => value !== 0) || kpi.current !== 0 || kpi.previous !== 0;
    const spark = hasActivity ? `<svg class="spark" viewBox="0 0 100 34" preserveAspectRatio="none" role="img" aria-label="${kpi.label} trend"><path d="${sparklinePath(kpi.values)}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>` : "";
    return `<div class="kpi-card">
      <div class="kpi-label">${kpi.label}</div>
      <div class="kpi-value">${kpi.value}</div>
      <div class="kpi-delta ${kpi.delta.className}">${kpi.delta.text}</div>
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
  const current = makePeriodBuckets(range, false);
  const previous = makePeriodBuckets(range, true);
  const addRevenue = (buckets) => {
    state.data.orders.filter(isRevenueOrder).forEach((order) => {
      const time = orderTimestamp(order);
      if (time == null) return;
      const bucket = buckets.find((point) => time >= point.start && time < point.end);
      if (bucket) bucket.current += Number(order.amount) || 0;
    });
  };
  addRevenue(current);
  addRevenue(previous);
  return current.map((bucket, index) => Object.assign(bucket, { previous: previous[index].current }));
}

function renderRevenueChart() {
  const points = buildSeries(rangeState.range);
  const total = points.reduce((sum, p) => sum + p.current, 0);
  $("#chartTotal").textContent = bdt(total);
  $("#revenueTableBody").innerHTML = points.map((p) => `<tr><th scope="row">${escapeHtml(p.label)}</th><td>${bdt(p.current)}</td><td>${bdt(p.previous)}</td></tr>`).join("");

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
      <path class="rev-line" d="${linePath("current")}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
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

function renderOverview() {
  renderKpis();
  renderRevenueChart();
  /* r130: Orders lives directly on the Overview panel now (no separate tab) */
  renderOrders();
  applyChartView();
}

const orderState = { query: "", status: "all" };

function filteredOrders() {
  const q = orderState.query.trim().toLowerCase();
  return state.data.orders.filter((o) => {
    /* r125: filters match the three visible buckets, not raw supplier statuses */
    const bucket = orderStatus(o).className;
    const matchesStatus = orderState.status === "all" || bucket === orderState.status;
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
  const supplier = o.supplier_name || o.supplier || "";
  const supplierStatus = o.supplier_status || "";
  const date = o.date || o.created_at || "";
  const isReturned = ["refunded", "returned"].includes(status.className);
  const supplierLine = supplier ? `<span class="order-supplier">${escapeHtml(supplier)}${supplierStatus ? ` · ${escapeHtml(supplierStatus)}` : ""}</span>` : "";
  return `<tr>
    <td>${escapeHtml(o.id)}</td>
    <td><span class="cust"><b>${escapeHtml(customer)}</b><span>${escapeHtml(email)}</span></span></td>
    <td><span class="status-pill ${status.className}">${escapeHtml(status.label)}</span></td>
    <td>${escapeHtml(channel)}${supplierLine}</td>
    <td>${date ? escapeHtml(orderDate(date)) : ""}</td>
    <td class="num amount ${isReturned ? "refunded" : ""}">${bdt(o.amount)}</td>
  </tr>`;
}

function renderOrders() {
  const body = $("#ordersBody");
  if (!body) return;
  const rows = filteredOrders();
  $("#orderCount").textContent = rows.length;
  body.innerHTML = rows.length ? rows.map(orderRow).join("") : `<tr class="empty-row"><td colspan="6">No orders yet.</td></tr>`;
}

function productSupplier(product) {
  if (product.supplier || product.supplier_name) return product.supplier || product.supplier_name;
  const image = String(product.image_url || "").toLowerCase();
  if (image.includes("banglashoppers")) return "BanglaShoppers";
  if (image.includes("mohasagor")) return "Mohasagor";
  if (image.includes("dropshipping")) return "Dropshipping";
  if (image.includes("azanwholesale")) return "Azan Wholesale";
  return "";
}

/* r130: My products are editable here — name, price, category and profit %
   (profit % recalculates the price from the supplier price when known). */
const productEditUi = { id: null };

function defaultProfitPercent() {
  const input = $("#defaultProfit");
  const value = input ? Number(input.value) : 10;
  return Math.max(0, Math.min(900, Number.isFinite(value) ? value : 10));
}

function priceFromProfit(supplierPrice, profitPct) {
  const base = Math.max(0, Number(supplierPrice) || 0);
  const pct = Math.max(0, Math.min(900, Number(profitPct) || 0));
  return Math.ceil((base * (100 + pct) / 1000) - 0.000000001) * 10;
}

function profitPercentOf(product) {
  const base = Number(product.supplier_price);
  if (!Number.isFinite(base) || base <= 0) return null;
  return Math.round(((Number(product.price) - base) / base) * 100);
}

function renderProducts() {
  const products = state.store.products || [];
  $("#productCount").textContent = products.length;
  if (!products.length) {
    $("#productList").innerHTML = "No products yet — import your first product.";
    return;
  }
  $("#productList").innerHTML = `<ul class="channel-list">${products.map((product, index) => {
    const supplier = productSupplier(product);
    const editing = productEditUi.id === product.id;
    if (editing) {
      const profit = profitPercentOf(product);
      const catOptions = CATALOG_CATEGORIES.filter((cat) => cat !== "All").map((cat) =>
        `<option value="${escapeHtml(cat)}"${product.category === cat ? " selected" : ""}>${escapeHtml(cat)}</option>`).join("");
      return `<li class="ch-row product-editing" data-product-edit="${escapeHtml(product.id)}">
        <form class="product-edit-form" data-product-form="${escapeHtml(product.id)}">
          <label>Name <input name="title" value="${escapeHtml(product.title)}" maxlength="300" required></label>
          <div class="product-edit-row">
            <label>Price (Tk) <input name="price" type="number" min="0" step="1" value="${Number(product.price) || 0}" required></label>
            <label>Profit % <input name="profit" type="number" min="0" max="900" step="1" value="${profit == null ? "" : profit}" placeholder="${profit == null ? "set price" : ""}"></label>
            <label>Category <select name="category">${catOptions}</select></label>
          </div>
          <label>Picture (image URL) <input name="image" type="text" inputmode="url" value="${escapeHtml(product.image_url || "")}" placeholder="https://…/picture.jpg"></label>
          <div class="product-edit-actions">
            <button type="submit" class="primary">Save</button>
            <button type="button" class="btn-secondary" data-product-cancel>Cancel</button>
          </div>
        </form>
      </li>`;
    }
    const profit = profitPercentOf(product);
    /* r142: a small picture so owners can see each product's image at a glance */
    const thumb = product.image_url ? `<img class="prod-thumb" src="${escapeHtml(product.image_url)}" alt="" loading="lazy" decoding="async" width="40" height="40">` : "";
    return `<li class="ch-row"><div class="prod-row-main">${thumb}<div><b>${escapeHtml(product.title)}</b>${supplier ? `<span class="product-supplier">${escapeHtml(supplier)}</span>` : ""}</div></div>
      <span>${bdt(product.price)}${product.category ? ` · ${escapeHtml(product.category)}` : ""}${profit != null ? ` · ${profit}% profit` : ""}
      <button type="button" class="btn-secondary product-edit-btn" data-product-edit-btn="${escapeHtml(product.id)}">Edit</button></span></li>`;
  }).join("")}</ul>`;
}

async function saveProductEdit(form) {
  const id = form.dataset.productForm;
  const products = state.store.products || [];
  const product = products.find((item) => String(item.id) === String(id));
  if (!product) { productEditUi.id = null; renderProducts(); return; }
  const title = String(form.elements.title.value || "").trim();
  if (!title) return;
  const supplierPrice = Number(product.supplier_price);
  const profitRaw = form.elements.profit.value.trim();
  let price = Math.max(0, Number(form.elements.price.value) || 0);
  if (profitRaw !== "" && Number.isFinite(supplierPrice) && supplierPrice > 0) {
    price = priceFromProfit(supplierPrice, Number(profitRaw));
  }
  product.title = title.slice(0, 300);
  product.price = price;
  product.category = String(form.elements.category.value || "").slice(0, 60);
  /* r142: picture editing — a valid http(s) URL replaces the product image (shown on
     the store + used by picture effects); empty keeps the current image */
  const imgRaw = String(form.elements.image.value || "").trim();
  if (/^https?:\/\//.test(imgRaw)) product.image_url = imgRaw;
  const api = liveApi();
  if (api && api.isLiveUser(state.user) && state.store.id && product.id != null && !String(product.id).startsWith("local-")) {
    try {
      const saved = await api.updateProduct(state.user, state.store, product);
      if (saved) Object.assign(product, saved);
    } catch (error) {
      setSyncStatus(`Could not save product: ${error.message || "unknown error"}`);
    }
  }
  productEditUi.id = null;
  persistStore();
  sendCatalog();
  renderProducts();
  renderKpis();
}

/* r125: the Mohasagor catalog lives DIRECTLY in the dashboard Products panel —
   no clicking into the editor required. Search + paginated Load more + Import. */
/* r130: 20 per page so the grid loads fast; Load more fetches the next 20 */
const supplierCatalogUi = { loaded: false, loading: false, products: [], total: null, offset: 0, limit: 20, query: "", category: "", error: "", queryTimer: null };

/* r126: broad Mohasagor category chips — the same buckets the supplier sync writes.
   "All" clears the filter; picking a chip filters by category prefix in live.js. */
const CATALOG_CATEGORIES = ["All", "Men", "Women", "Electronics", "Home & Kitchen", "Health & Beauty", "Mom & Baby", "Kids & Toys", "Bags & Shoes", "Jewelry", "Accessories", "Winter", "Food", "Perfumes", "Pet Supplies", "Cat Food", "Other"];

function renderCatalogCategories() {
  const bar = $("#catalogCats");
  if (!bar) return;
  const current = supplierCatalogUi.category || "All";
  bar.innerHTML = CATALOG_CATEGORIES.map((cat) =>
    `<option value="${escapeHtml(cat)}"${current === cat ? " selected" : ""}>${escapeHtml(cat)}</option>`).join("");
}

async function loadSupplierCatalog(reset) {
  const listEl = $("#supplierCatalog");
  if (!listEl) return;
  const api = liveApi();
  if (!api || !api.isLiveUser(state.user)) {
    supplierCatalogUi.loaded = false;
    listEl.innerHTML = "Sign in to browse the live Mohasagor catalog.";
    $("#catalogCount").textContent = "";
    $("#catalogMore").classList.add("hidden");
    return;
  }
  if (supplierCatalogUi.loading) return;
  if (reset) {
    supplierCatalogUi.offset = 0;
    supplierCatalogUi.products = [];
    supplierCatalogUi.total = null;
  }
  supplierCatalogUi.loading = true;
  if (!supplierCatalogUi.products.length) listEl.innerHTML = "Loading catalog…";
  try {
    const result = await api.fetchSupplierCatalog({ offset: supplierCatalogUi.offset, limit: supplierCatalogUi.limit, query: supplierCatalogUi.query, category: supplierCatalogUi.category || "" });
    const fresh = result.products || [];
    supplierCatalogUi.products = reset ? fresh : supplierCatalogUi.products.concat(fresh);
    if (typeof result.total === "number") supplierCatalogUi.total = result.total;
    supplierCatalogUi.offset += fresh.length;
    supplierCatalogUi.loaded = true;
    supplierCatalogUi.error = "";
  } catch (error) {
    supplierCatalogUi.error = error.message || "Could not load the catalog";
  }
  supplierCatalogUi.loading = false;
  renderSupplierCatalog();
}

function renderSupplierCatalog() {
  const listEl = $("#supplierCatalog");
  if (!listEl) return;
  const items = supplierCatalogUi.products;
  $("#catalogCount").textContent = supplierCatalogUi.total != null ? `${items.length} / ${supplierCatalogUi.total}` : String(items.length);
  if (supplierCatalogUi.error && !items.length) {
    listEl.innerHTML = escapeHtml(supplierCatalogUi.error);
  } else if (!items.length) {
    listEl.innerHTML = supplierCatalogUi.loading ? "Loading catalog…" : "No products found.";
  } else {
    listEl.innerHTML = items.map((product, index) => `
      <figure class="catalog-item">
        <div class="catalog-thumb">${product.image_url ? `<img src="${escapeHtml(product.image_url)}" alt="" loading="lazy" decoding="async" width="200" height="200">` : ""}</div>
        <figcaption class="catalog-title" title="${escapeHtml(product.title)}">${escapeHtml(product.title)}</figcaption>
        ${product.category ? `<span class="catalog-cat-label">${escapeHtml(String(product.category).split("|")[0])}</span>` : ""}
        <span class="catalog-price">${bdt(product.price)}</span>
        <button type="button" class="primary catalog-import" data-catalog-index="${index}">Import</button>
      </figure>`).join("");
  }
  const more = $("#catalogMore");
  const hasMore = supplierCatalogUi.total != null
    ? items.length < supplierCatalogUi.total
    : items.length > 0 && items.length % supplierCatalogUi.limit === 0;
  more.classList.toggle("hidden", !hasMore || supplierCatalogUi.loading);
}

const ticketUi = { activeId: null, adminActiveId: null, adminTickets: [], adminLoaded: false, adminLoading: false, adminError: "" };

function normalizeTicket(ticket) {
  let messages = ticket.messages;
  if (typeof messages === "string") {
    try { messages = JSON.parse(messages); } catch (_) { messages = []; }
  }
  if (!Array.isArray(messages)) messages = ticket.message ? [{ sender: "You", text: ticket.message, time: ticket.date || "" }] : [];
  return Object.assign({}, ticket, {
    id: String(ticket.id || ticket.ticket_id || `TK-${Math.random().toString(36).slice(2, 10)}`),
    uuid: ticket.uuid || "",
    subject: ticket.subject || "Support request",
    category: ticket.category || "General",
    status: ticket.status || "Open",
    escalated: !!ticket.escalated,
    messages,
    date: ticket.date || (ticket.created_at ? String(ticket.created_at).slice(0, 10) : "")
  });
}

function ticketStatusClass(ticket) {
  const status = String(ticket.status || "Open").toLowerCase();
  if (status === "resolved") return "paid";
  if (status === "in progress" || ticket.escalated) return "processing";
  return "pending";
}

function ticketListHtml(tickets, activeId, admin) {
  if (!tickets.length) return `<div class="ticket-empty">${admin ? "No support tickets yet." : "No tickets yet. Create your first ticket."}</div>`;
  return tickets.map((ticket) => `<button type="button" class="ticket-list-item ${ticket.id === activeId ? "active" : ""}" data-ticket-id="${escapeHtml(ticket.id)}" data-ticket-admin="${admin ? "true" : "false"}">
    <span class="ticket-list-meta"><span>${escapeHtml(ticket.id)}</span><span class="status-pill ${ticketStatusClass(ticket)}">${escapeHtml(ticket.status)}</span></span>
    <b>${escapeHtml(ticket.subject)}</b>
    <span class="ticket-list-meta"><span>${escapeHtml(ticket.category)}</span><span>${escapeHtml(ticket.date)}</span></span>
  </button>`).join("");
}

function ticketThreadHtml(ticket, admin) {
  if (!ticket) return `<div class="ticket-empty">Select a ticket to read the conversation.</div>`;
  const statusOptions = ["Open", "In Progress", "Resolved"];
  const actions = admin
    ? `<select data-ticket-status="${escapeHtml(ticket.id)}" aria-label="Ticket status">${statusOptions.map((status) => `<option ${ticket.status === status ? "selected" : ""}>${status}</option>`).join("")}</select>`
    : `${ticket.escalated ? "" : `<button type="button" data-ticket-action="escalate" data-ticket-id="${escapeHtml(ticket.id)}">Send to agent</button>`}<button type="button" data-ticket-action="resolve" data-ticket-id="${escapeHtml(ticket.id)}">${ticket.status === "Resolved" ? "Reopen" : "Mark resolved"}</button>`;
  const messages = ticket.messages.length ? ticket.messages.map((message) => {
    const sender = String(message.sender || "You");
    const kind = sender === "System" ? "system" : sender === "You" ? "own" : "support";
    return `<div class="ticket-message ${kind}"><b>${escapeHtml(sender)}${message.time ? ` · ${escapeHtml(message.time)}` : ""}</b>${escapeHtml(message.text)}</div>`;
  }).join("") : `<div class="ticket-empty">No messages yet.</div>`;
  return `<div class="ticket-thread-head"><div><h3>${escapeHtml(ticket.subject)}</h3><span class="muted">${escapeHtml(ticket.id)} · ${escapeHtml(ticket.category)}</span></div><div class="ticket-thread-actions">${actions}</div></div><div class="ticket-messages">${messages}</div>`;
}

function renderTickets() {
  const tickets = state.data.tickets.map(normalizeTicket);
  state.data.tickets = tickets;
  if (!tickets.some((ticket) => ticket.id === ticketUi.activeId)) ticketUi.activeId = tickets.length ? tickets[0].id : null;
  const active = tickets.find((ticket) => ticket.id === ticketUi.activeId) || null;
  $("#ticketCount").textContent = tickets.length;
  $("#ticketList").innerHTML = ticketListHtml(tickets, ticketUi.activeId, false);
  $("#ticketThread").innerHTML = ticketThreadHtml(active, false);
  $("#ticketReplyForm").classList.toggle("hidden", !active);
}

function renderAdminTickets() {
  const api = liveApi();
  const allowed = !!(api && api.isAdmin(state.user) && api.isLiveUser(state.user));
  $("#adminTicketsNav").classList.toggle("hidden", !allowed);
  if (!allowed) return;
  if (!ticketUi.adminLoaded && !ticketUi.adminLoading && !ticketUi.adminError) loadAdminTickets();
  const tickets = ticketUi.adminTickets.map(normalizeTicket);
  if (!tickets.some((ticket) => ticket.id === ticketUi.adminActiveId)) ticketUi.adminActiveId = tickets.length ? tickets[0].id : null;
  const active = tickets.find((ticket) => ticket.id === ticketUi.adminActiveId) || null;
  $("#adminTicketCount").textContent = tickets.length;
  $("#adminTicketList").innerHTML = ticketUi.adminLoading ? `<div class="ticket-empty">Loading all tickets…</div>` : ticketUi.adminError ? `<div class="ticket-empty">${escapeHtml(ticketUi.adminError)}</div>` : ticketListHtml(tickets, ticketUi.adminActiveId, true);
  $("#adminTicketThread").innerHTML = ticketThreadHtml(active, true);
  $("#adminTicketReplyForm").classList.toggle("hidden", !active);
}

async function loadAdminTickets() {
  const api = liveApi();
  if (!api || !api.isAdmin(state.user) || !api.isLiveUser(state.user) || ticketUi.adminLoading) return;
  ticketUi.adminLoading = true;
  ticketUi.adminError = "";
  renderAdminTickets();
  try {
    const tickets = await api.listTickets(state.user, true);
    ticketUi.adminTickets = tickets;
    ticketUi.adminLoaded = true;
  } catch (error) {
    ticketUi.adminError = error.message || "Admin ticket access is unavailable";
  } finally {
    ticketUi.adminLoading = false;
    renderAdminTickets();
  }
}

function replaceTicket(ticket, admin) {
  const collection = admin ? ticketUi.adminTickets : state.data.tickets;
  const index = collection.findIndex((item) => String(item.id) === String(ticket.id));
  if (index !== -1) collection[index] = Object.assign({}, collection[index], ticket);
  else collection.unshift(ticket);
  if (!admin) saveData();
  if (admin) renderAdminTickets();
  else renderTickets();
}

function updateTicket(ticket, admin = false) {
  const api = liveApi();
  if (api && api.isLiveUser(state.user) && ticket.uuid) {
    api.updateTicket(ticket).then((saved) => replaceTicket(saved, admin)).catch((error) => setSyncStatus(`Ticket updated locally; remote sync failed: ${error.message}`, true));
  }
  replaceTicket(ticket, admin);
}

function replyToTicket(ticket, text, admin = false) {
  if (!ticket || !text.trim()) return;
  ticket.messages.push({ sender: admin ? "Support" : "You", text: text.trim(), time: new Date().toISOString() });
  if (ticket.status === "Resolved") ticket.status = "In Progress";
  updateTicket(ticket, admin);
}

function escalateTicket(ticket) {
  if (!ticket || ticket.escalated) return;
  ticket.escalated = true;
  ticket.status = "In Progress";
  ticket.messages.push({ sender: "System", text: "Sent to a human agent — the Dokkanio team will reply here.", time: new Date().toISOString() });
  updateTicket(ticket, false);
}

function toggleTicketResolved(ticket) {
  if (!ticket) return;
  ticket.status = ticket.status === "Resolved" ? "Open" : "Resolved";
  updateTicket(ticket, false);
}

function renderSettings() {
  const s = state.data.settings;
  $("#setFullName").value = s.fullName || "";
  $("#setPhone").value = s.phone || "";
  $("#setShop").value = state.store.name || "";
  $("#setCity").value = s.city || "";
  $("#prefSound").checked = !!s.sound;
  $("#prefCredit").checked = !!s.autoCredit;
  $$("#themeControl button").forEach((btn) => btn.classList.toggle("active", btn.dataset.themeChoice === currentTheme()));
}

function openAuth(mode = "login") {
  $("#authModal").classList.remove("hidden");
  $("#authTitle").textContent = mode === "signup" ? "Create account" : "Login";
  $("#authSubmit").textContent = mode === "signup" ? "Sign up" : "Login";
  /* r143: store name + bKash are asked on SIGN UP only - login needs just email + password */
  $("#nameField").classList.toggle("hidden", mode !== "signup");
  $("#bkashField").classList.toggle("hidden", mode !== "signup");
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
    stock_status: product.stock_status,
    supplier: productSupplier(product)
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
    productOptions: meta.product_options || {},
    dkTheme: meta.dk_theme || null /* r127d: so the editor restores the saved template + its real engine on load */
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

let workspaceSerial = 0;

function mergeTickets(localTickets, remoteTickets) {
  const remoteIds = new Set(remoteTickets.map((ticket) => String(ticket.id)));
  return [...remoteTickets, ...localTickets.filter((ticket) => !remoteIds.has(String(ticket.id)))];
}

async function loadLiveWorkspace() {
  const api = liveApi();
  const user = state.user;
  if (!api || !api.isLiveUser(user)) return;
  const serial = ++workspaceSerial;
  setSyncStatus("Loading your store…");
  try {
    const result = await api.loadWorkspace(user);
    if (serial !== workspaceSerial || !state.user || state.user.id !== user.id) return;
    const localStore = state.store;
    state.store = Object.assign(freshStore(), localStore, result.store, {
      meta: localStore.meta || {},
      products: result.products || localStore.products || []
    });
    if (result.orders) state.data.orders = result.orders;
    if (result.tickets) state.data.tickets = mergeTickets(state.data.tickets, result.tickets);
    if (result.settings) state.data.settings = Object.assign({}, defaultSettings, result.settings);
    saveData();
    localStorage.setItem(storeKey(), JSON.stringify(state.store));
    syncDashboardStore();
    renderDashboard();
    sendCatalog();
    setSyncStatus(result.warnings.length ? result.warnings.join(" · ") : "", result.warnings.length > 0);
  } catch (error) {
    if (serial === workspaceSerial) setSyncStatus(`Could not load your Supabase store: ${error.message}`, true);
  }
}

async function persistStore() {
  const api = liveApi();
  const live = !!(api && api.isLiveUser(state.user));
  if (!live) state.store.id = state.store.id || `store-${Math.random().toString(36).slice(2, 10)}`;
  localStorage.setItem(storeKey(), JSON.stringify(state.store));
  localStorage.removeItem("dk-builder-store");
  syncDashboardStore();
  if (!live) return;
  if (!state.store.id) {
    loadLiveWorkspace();
    return;
  }
  try {
    await api.saveStore(state.user, Object.assign({}, state.store, { phone: state.data.settings.phone }));
  } catch (error) {
    setSyncStatus(`Store changes are saved in this browser; Supabase sync failed: ${error.message}`, true);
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

async function slugAvailability(slug) {
  let reason = slugProblem(slug);
  const api = liveApi();
  if (!reason && api && api.isLiveUser(state.user)) {
    try {
      if (await api.isSlugTaken(slug, state.store.id)) reason = "That address is already taken.";
    } catch (error) {
      reason = `Could not check this address: ${error.message}`;
    }
  }
  return reason;
}

async function requestSupplierCatalog(message) {
  const api = liveApi();
  const requestId = message.requestId || "";
  if (!api || !api.isLiveUser(state.user)) {
    postToStudio({ type: "dk-supplier-catalog-data", products: [], requestId, error: "Sign in with live Supabase authentication to load the supplier catalog." });
    return;
  }
  try {
    const result = await api.fetchSupplierCatalog(message);
    postToStudio(Object.assign({ type: "dk-supplier-catalog-data", requestId }, result));
  } catch (error) {
    postToStudio({ type: "dk-supplier-catalog-data", products: [], requestId, error: error.message || "Could not load the Supplier Catalog." });
  }
}

/* r125: shared import core — used by BOTH the studio iframe and the dashboard catalog */
async function importProductCore(message) {
  const title = String(message.title || "").trim().slice(0, 300);
  if (!title) return { ok: false, error: "Product title is required" };
  if (productSupplier(message) !== "Mohasagor") return { ok: false, error: "Only Mohasagor products can be imported" };
  const products = state.store.products || (state.store.products = []);
  const normalized = title.toLowerCase().replace(/\s+/g, " ").trim();
  if (products.some((product) => String(product.title || "").toLowerCase().replace(/\s+/g, " ").trim() === normalized)) {
    return { ok: true, duplicate: true };
  }
  const stockStatus = String(message.stock_status || "").toLowerCase();
  if (/out[ _-]*of[ _-]*stock|unavailable|archived|inactive/.test(stockStatus) || (message.stock !== undefined && message.stock !== null && Number(message.stock) <= 0)) {
    return { ok: false, error: "This product is out of stock" };
  }
  const api = liveApi();
  const live = !!(api && api.isLiveUser(state.user));
  if (live && state.store.id) {
    try {
      const duplicate = await api.getClient().from("products").select("id").eq("store_id", state.store.id).eq("title", title).maybeSingle();
      if (!duplicate.error && duplicate.data) {
        return { ok: true, duplicate: true };
      }
    } catch (_) {}
  }
  let description = String(message.description || "");
  if (live && message.id && !description) {
    try {
      const row = await api.getClient().from("products").select("description").eq("id", message.id).maybeSingle();
      if (!row.error && row.data) description = String(row.data.description || "");
    } catch (_) {}
  }
  /* r130: default profit % comes from the My products control (fallback 10) */
  const markup = Math.max(0, Math.min(900, Number(message.markup == null ? defaultProfitPercent() : message.markup) || 0));
  const supplierPrice = Math.max(0, Number(message.price) || 0);
  const product = {
    id: `local-${Math.random().toString(36).slice(2, 10)}`,
    title,
    price: Math.ceil((supplierPrice * (100 + markup) / 1000) - 0.000000001) * 10,
    image_url: String(message.image_url || ""),
    description,
    category: String(message.category || "").slice(0, 60),
    supplier_price: supplierPrice,
    stock: message.stock,
    stock_status: message.stock_status,
    supplier: productSupplier(message)
  };
  if (live) {
    try {
      const saved = await api.saveProduct(state.user, state.store, product);
      Object.assign(product, saved);
    } catch (error) {
      return { ok: false, error: error.message || "Import failed" };
    }
  }
  products.push(product);
  persistStore();
  sendCatalog();
  renderProducts();
  renderKpis();
  return { ok: true };
}

async function importCatalogProduct(message) {
  const title = String(message.title || "").trim().slice(0, 300);
  const result = await importProductCore(message);
  if (result.ok) postToStudio(Object.assign({ type: "dk-catalog-import-done", ok: true, title }, result.duplicate ? { duplicate: true } : {}));
  else postToStudio({ type: "dk-catalog-import-done", ok: false, title, error: result.error });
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
    slugAvailability(wanted).then((reason) => {
      postToStudio({ type: "dokkanio-studio-slug-status", slug: d.slug, available: !reason, reason });
    }).catch((error) => postToStudio({ type: "dokkanio-studio-slug-status", slug: d.slug, available: false, reason: error.message }));
  } else if (d.type === "dokkanio-studio-set-slug" && d.slug != null) {
    const wanted = cleanSlug(d.slug);
    slugAvailability(wanted).then(async (reason) => {
      if (reason) {
        postToStudio({ type: "dokkanio-studio-slug-set", ok: false, slug: wanted, reason });
        return;
      }
      state.store.slug = wanted;
      await persistStore();
      sendSlug();
      postToStudio({ type: "dokkanio-studio-slug-set", ok: true, slug: wanted, reason: "" });
      renderDashboard();
    }).catch((error) => postToStudio({ type: "dokkanio-studio-slug-set", ok: false, slug: wanted, reason: error.message }));
  } else if (d.type === "dokkanio-studio-save-preview" && d.config) {
    applySaveConfig(d.config);
    persistStore();
    renderDashboard();
  } else if (d.type === "dokkanio-studio-update-product-desc" && d.id != null) {
    const pid = String(d.id);
    const products = state.store.products || [];
    const idx = products.findIndex((product) => String(product.id) === pid);
    if (idx !== -1) {
      const description = String(d.description == null ? "" : d.description).slice(0, 4000);
      products[idx] = Object.assign({}, products[idx], { description });
      state.store.products = products;
      const api = liveApi();
      if (api && api.isLiveUser(state.user) && !String(pid).startsWith("local-")) {
        api.getClient().from("products").update({ description }).eq("id", pid).eq("store_id", state.store.id).then(({ error }) => {
          if (error) setSyncStatus(`Description saved locally; Supabase sync failed: ${error.message}`, true);
        }).catch((error) => setSyncStatus(`Description saved locally; Supabase sync failed: ${error.message}`, true));
      }
      persistStore();
      sendCatalog();
      renderDashboard();
    }
    postToStudio({ type: "dokkanio-studio-desc-saved", id: pid, ok: true });
  } else if (d.type === "dokkanio-studio-exit") {
    showView("dashboard");
  } else if (d.type === "dk-catalog-import" && d.title) {
    importCatalogProduct(d);
  } else if (d.type === "dk-supplier-catalog-request") {
    requestSupplierCatalog(d);
  }
});

/* ================= Auth ================= */

let supabaseScriptPromise = null;

function ensureSupabaseScript() {
  if (!supabaseConfig()) return Promise.resolve(null);
  if (window.supabase) return Promise.resolve(window.supabase);
  if (supabaseScriptPromise) return supabaseScriptPromise;
  supabaseScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
    script.onload = () => resolve(window.supabase);
    script.onerror = () => {
      supabaseScriptPromise = null;
      reject(new Error("Could not load Supabase authentication"));
    };
    document.head.appendChild(script);
  });
  return supabaseScriptPromise;
}

async function handleAuth(event) {
  event.preventDefault();
  const mode = $("#authForm").dataset.mode || "login";
  const email = $("#authEmail").value.trim();
  const password = $("#authPass").value;
  /* r130: every account must have a bKash number (orders are COD, payouts are bKash).
     r143: store name + bKash are collected on SIGN UP only; login skips both. */
  const storeName = String($("#authName").value || "").trim();
  const bkash = String($("#authBkash").value || "").replace(/[\s-]/g, "");
  if (mode === "signup") {
    if (!storeName) {
      $("#authNote").textContent = "Please enter your store name \u2014 it becomes your store's name everywhere.";
      return;
    }
    if (!/^01\d{9}$/.test(bkash)) {
      $("#authNote").textContent = "Please enter a valid bKash number (11 digits, starts with 01).";
      return;
    }
  }
  if (supabaseConfig()) {
    try {
      await ensureSupabaseScript();
      const api = liveApi();
      const client = api && api.getClient();
      if (!client) throw new Error("Supabase authentication is not configured");
      const result = mode === "signup"
        ? await client.auth.signUp({ email, password, options: { data: { name: storeName, full_name: storeName, bkash } } })
        : await client.auth.signInWithPassword({ email, password });
      if (result.error) {
        $("#authNote").textContent = result.error.message;
        return;
      }
      if (!result.data.user) {
        $("#authNote").textContent = "Check your email to confirm your account, then log in.";
        return;
      }
      setUser(result.data.user);
      $("#authModal").classList.add("hidden");
      $("#authNote").textContent = "";
    } catch (error) {
      $("#authNote").textContent = error.message || "Authentication failed";
    }
    return;
  }
  /* r143: demo signup also carries the real store name + bKash into the store + settings */
  setUser({ id: `demo-${Math.random().toString(36).slice(2, 10)}`, email, bkash, user_metadata: { name: storeName || "My Store", bkash } });
  if (bkash) { state.data.settings.phone = bkash; saveData(); renderSettings(); }
  $("#authModal").classList.add("hidden");
  $("#authNote").textContent = "";
}

$("#authSwitch").addEventListener("click", () => openAuth($("#authForm").dataset.mode === "signup" ? "login" : "signup"));
$("#demoLogin").addEventListener("click", () => {
  if (supabaseConfig()) {
    $("#authNote").textContent = "This site is in live mode. Use your Supabase account instead of demo mode.";
    return;
  }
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

/* r130: My products editing */
$("#productList").addEventListener("click", (event) => {
  const editBtn = event.target.closest("[data-product-edit-btn]");
  if (editBtn) { productEditUi.id = editBtn.dataset.productEditBtn; renderProducts(); return; }
  if (event.target.closest("[data-product-cancel]")) { productEditUi.id = null; renderProducts(); }
});
$("#productList").addEventListener("submit", (event) => {
  const form = event.target.closest("[data-product-form]");
  if (!form) return;
  event.preventDefault();
  saveProductEdit(form);
});
$("#defaultProfit").addEventListener("change", (event) => {
  const value = Math.max(0, Math.min(900, Number(event.target.value) || 10));
  event.target.value = value;
});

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

/* r134: #editorBackToDashboard button removed — the top bar’s Dashboard button navigates */
$$("[data-view]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.view)));

/* r125: dashboard catalog interactions — search, load more, one-click import */
$("#catalogSearch").addEventListener("input", (event) => {
  supplierCatalogUi.query = event.target.value;
  clearTimeout(supplierCatalogUi.queryTimer);
  supplierCatalogUi.queryTimer = setTimeout(() => loadSupplierCatalog(true), 300);
});

$("#catalogMore").addEventListener("click", () => loadSupplierCatalog(false));

/* r135: categories are a dropdown — pick a bucket, the catalog refilters from page one */
$("#catalogCats").addEventListener("change", (event) => {
  const cat = event.target.value;
  supplierCatalogUi.category = cat === "All" ? "" : cat;
  loadSupplierCatalog(true);
});

$("#supplierCatalog").addEventListener("click", async (event) => {
  const btn = event.target.closest(".catalog-import");
  if (!btn || btn.disabled) return;
  const product = supplierCatalogUi.products[Number(btn.dataset.catalogIndex)];
  if (!product) return;
  btn.disabled = true;
  btn.textContent = "Importing…";
  const result = await importProductCore(Object.assign({}, product, { supplier: "Mohasagor", markup: 10 }));
  if (result.ok) {
    btn.textContent = result.duplicate ? "Already imported" : "Imported ✓";
    setSyncStatus(result.duplicate ? "Already in your products." : "Product imported into your store.");
  } else {
    btn.disabled = false;
    btn.textContent = "Import";
    setSyncStatus(result.error || "Import failed", true);
  }
});

$("#ticketForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const subject = $("#ticketSubject").value.trim();
  const message = $("#ticketMessage").value.trim();
  if (!subject || !message) return;
  const ticket = normalizeTicket({
    id: `TK-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7)}`,
    subject,
    category: $("#ticketCategory").value,
    status: "Open",
    date: new Date().toISOString().slice(0, 10),
    created_at: new Date().toISOString(),
    messages: [{ sender: "You", text: message, time: new Date().toISOString() }]
  });
  const api = liveApi();
  if (api && api.isLiveUser(state.user)) {
    try {
      const saved = await api.createTicket(state.user, state.store, ticket);
      Object.assign(ticket, saved);
    } catch (error) {
      setSyncStatus(`Ticket saved in this browser; Supabase sync failed: ${error.message}`, true);
    }
  }
  state.data.tickets.unshift(ticket);
  ticketUi.activeId = ticket.id;
  saveData();
  event.target.reset();
  renderTickets();
  renderKpis();
});

$("#openSupplierCatalog").addEventListener("click", () => {
  showView("editor");
  setTimeout(() => {
    const frame = studioFrame();
    try {
      if (frame && frame.contentWindow && typeof frame.contentWindow.dkOpenSupplierCatalog === "function") frame.contentWindow.dkOpenSupplierCatalog();
    } catch (_) {}
  }, 400);
});

$("#ticketList").addEventListener("click", (event) => {
  const button = event.target.closest && event.target.closest("[data-ticket-id]");
  if (!button) return;
  ticketUi.activeId = button.dataset.ticketId;
  renderTickets();
});

$("#ticketThread").addEventListener("click", (event) => {
  const button = event.target.closest && event.target.closest("[data-ticket-action]");
  if (!button) return;
  const ticket = state.data.tickets.map(normalizeTicket).find((item) => String(item.id) === String(button.dataset.ticketId));
  if (!ticket) return;
  if (button.dataset.ticketAction === "escalate") escalateTicket(ticket);
  if (button.dataset.ticketAction === "resolve") toggleTicketResolved(ticket);
});

$("#ticketReplyForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const ticket = state.data.tickets.map(normalizeTicket).find((item) => String(item.id) === String(ticketUi.activeId));
  const input = $("#ticketReplyInput");
  if (!ticket || !input.value.trim()) return;
  replyToTicket(ticket, input.value, false);
  input.value = "";
});

$("#adminTicketList").addEventListener("click", (event) => {
  const button = event.target.closest && event.target.closest("[data-ticket-id]");
  if (!button) return;
  ticketUi.adminActiveId = button.dataset.ticketId;
  renderAdminTickets();
});

$("#adminTicketThread").addEventListener("change", (event) => {
  const select = event.target.closest && event.target.closest("[data-ticket-status]");
  if (!select) return;
  const ticket = ticketUi.adminTickets.map(normalizeTicket).find((item) => String(item.id) === String(select.dataset.ticketStatus));
  if (!ticket) return;
  ticket.status = select.value;
  updateTicket(ticket, true);
});

$("#adminTicketReplyForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const ticket = ticketUi.adminTickets.map(normalizeTicket).find((item) => String(item.id) === String(ticketUi.adminActiveId));
  const input = $("#adminTicketReplyInput");
  if (!ticket || !input.value.trim()) return;
  replyToTicket(ticket, input.value, true);
  input.value = "";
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
  state.data.settings.sound = $("#prefSound").checked;
  state.data.settings.autoCredit = $("#prefCredit").checked;
  saveData();
});

$$("#themeControl button").forEach((btn) => btn.addEventListener("click", () => setTheme(btn.dataset.themeChoice)));

async function init() {
  applyTheme();
  if (supabaseConfig()) {
    try {
      await ensureSupabaseScript();
      const api = liveApi();
      if (!api || !api.getClient()) throw new Error("Supabase authentication is not configured");
      const result = await api.getSession();
      if (result.error) throw result.error;
      const user = result.data.session && result.data.session.user;
      if (user) {
        setUser(user);
        showPanel(state.panel);
      } else {
        setUser(null);
        showPanel("overview");
        openAuth("login");
      }
    } catch (error) {
      setUser(null);
      showPanel("overview");
      openAuth("login");
      $("#authNote").textContent = error.message || "Could not initialize Supabase authentication";
    }
    return;
  }
  setUser(state.user);
  showPanel(state.panel);
  if (!state.user) openAuth("login");
}

init();
