const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

/* ================= Dashboard shell data & logic ================= */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ANCHOR = Date.UTC(2026, 9, 8);
const DAY = 86400000;
const PAGE_SIZE = 6;

const DASHBOARD_ORDERS = [
  { id: "HL-48213", customer: "Maren Okafor", email: "maren@fieldnote.studio", status: "paid", channel: "Direct", date: "2026-10-08", amount: 24800 },
  { id: "HL-48212", customer: "Tomás Reyes", email: "tomas@kilnworks.co", status: "pending", channel: "Partner", date: "2026-10-08", amount: 112000 },
  { id: "HL-48211", customer: "Ines Halvorsen", email: "ines@northpier.no", status: "paid", channel: "Organic", date: "2026-10-07", amount: 8900 },
  { id: "HL-48210", customer: "Dev Raman", email: "dev@quietloop.io", status: "refunded", channel: "Paid social", date: "2026-10-07", amount: 31250 },
  { id: "HL-48209", customer: "Aiko Brandt", email: "aiko@lumenhaus.de", status: "paid", channel: "Direct", date: "2026-10-06", amount: 243000 },
  { id: "HL-48208", customer: "Callum Ferris", email: "callum@saltmarsh.co.uk", status: "failed", channel: "Email", date: "2026-10-06", amount: 6400 },
  { id: "HL-48207", customer: "Noor Al-Sayed", email: "noor@cedarline.ae", status: "paid", channel: "Organic", date: "2026-10-05", amount: 57500 },
  { id: "HL-48206", customer: "Pia Lindqvist", email: "pia@arkivet.se", status: "paid", channel: "Partner", date: "2026-10-05", amount: 186000 },
  { id: "HL-48205", customer: "Jonah Whitfield", email: "jonah@brightwater.ca", status: "pending", channel: "Direct", date: "2026-10-04", amount: 42000 },
  { id: "HL-48204", customer: "Sofia Marchetti", email: "sofia@vetro.it", status: "paid", channel: "Email", date: "2026-10-04", amount: 15600 },
  { id: "HL-48203", customer: "Kwame Asante", email: "kwame@goldcoast.dev", status: "paid", channel: "Paid social", date: "2026-10-03", amount: 99000 },
  { id: "HL-48202", customer: "Elodie Garnier", email: "elodie@atelier-gris.fr", status: "refunded", channel: "Direct", date: "2026-10-03", amount: 21000 },
  { id: "HL-48201", customer: "Hugo Ferreira", email: "hugo@marfim.pt", status: "paid", channel: "Organic", date: "2026-10-02", amount: 315000 },
  { id: "HL-48200", customer: "Yara Lindgren", email: "yara@polarlab.fi", status: "paid", channel: "Partner", date: "2026-10-02", amount: 74000 }
];

const RANGE_SHAPE = {
  "7d": { count: 7, seed: 7, base: 18400, unit: "day" },
  "30d": { count: 30, seed: 30, base: 17600, unit: "day" },
  "90d": { count: 13, seed: 90, base: 121000, unit: "week" },
  "12m": { count: 12, seed: 12, base: 486000, unit: "month" }
};
const RANGE_LONG = { "7d": "Last 7 days", "30d": "Last 30 days", "90d": "Last 90 days", "12m": "Last 12 months" };

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleSeries(range) {
  const { count, seed, base, unit } = RANGE_SHAPE[range];
  const rand = mulberry32(seed);
  const points = [];
  let level = base * 0.86;
  let prevLevel = base * 0.8;
  for (let i = 0; i < count; i += 1) {
    const progress = i / Math.max(1, count - 1);
    const weekly = unit === "day" ? Math.sin(((i + 2) / 7) * Math.PI * 2) * 0.07 : 0;
    level = level * (1 + (rand() - 0.42) * 0.09) + base * 0.012;
    prevLevel = prevLevel * (1 + (rand() - 0.47) * 0.08) + base * 0.006;
    const current = Math.round(level * (1 + weekly) * (0.94 + progress * 0.12));
    const previous = Math.round(prevLevel * (1 + weekly * 0.8));
    let label;
    let tick;
    if (unit === "month") {
      const m = (9 - (count - 1 - i) + 24) % 12;
      const y = 2026 - (9 - (count - 1 - i) < 0 ? 1 : 0);
      label = `${MONTHS[m]} ${y}`;
      tick = MONTHS[m];
    } else {
      const step = unit === "week" ? 7 : 1;
      const d = new Date(ANCHOR - (count - 1 - i) * step * DAY);
      const day = d.getUTCDate();
      const month = MONTHS[d.getUTCMonth()];
      const year = d.getUTCFullYear();
      label = unit === "week" ? `Week of ${month} ${day}` : `${month} ${day}, ${year}`;
      tick = `${month} ${day}`;
    }
    points.push({ label, tick, current, previous });
  }
  const revenue = points.reduce((s, p) => s + p.current, 0);
  const revenuePrev = points.reduce((s, p) => s + p.previous, 0);
  const scale = revenue / 520000;
  const spark = (k, drift) => {
    const r = mulberry32(seed * 31 + k);
    let v = 50;
    return Array.from({ length: 14 }, () => (v = Math.max(8, v + (r() - 0.5 + drift) * 14)));
  };
  return {
    points,
    kpis: [
      { id: "revenue", label: "Net revenue", value: revenue, previous: revenuePrev, format: "currency", spark: points.slice(-14).map((p) => p.current) },
      { id: "customers", label: "Active customers", value: Math.round(2380 * Math.sqrt(scale)), previous: Math.round(2210 * Math.sqrt(scale)), format: "number", spark: spark(1, 0.12) },
      { id: "conversion", label: "Conversion", value: 3.84 + (seed % 5) * 0.07, previous: 3.62, format: "percent", spark: spark(2, 0.06) },
      { id: "churn", label: "Churn", value: 1.92 - (seed % 3) * 0.08, previous: 2.31, format: "percent", lowerIsBetter: true, spark: spark(3, -0.1) }
    ],
    channels: [
      { label: "Direct", value: Math.round(revenue * 0.34) },
      { label: "Organic search", value: Math.round(revenue * 0.27) },
      { label: "Partner", value: Math.round(revenue * 0.19) },
      { label: "Email", value: Math.round(revenue * 0.12) },
      { label: "Paid social", value: Math.round(revenue * 0.08) }
    ]
  };
}

const money0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const money2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const compact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
const numFmt = new Intl.NumberFormat("en-US");

function kpiFormat(value, format) {
  if (format === "currency") return money0.format(value);
  if (format === "percent") return `${value.toFixed(2)}%`;
  return numFmt.format(value);
}

function orderDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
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

function renderKpis(kpis) {
  $("#kpiGrid").innerHTML = kpis.map((kpi) => {
    const delta = kpi.previous ? ((kpi.value - kpi.previous) / kpi.previous) * 100 : 0;
    const up = delta >= 0;
    const isGood = kpi.lowerIsBetter ? !up : up;
    return `<div class="kpi-card">
      <div class="kpi-label">${kpi.label}</div>
      <div class="kpi-value">${kpiFormat(kpi.value, kpi.format)}</div>
      <div class="kpi-delta ${isGood ? "up" : "down"}">${up ? "▲" : "▼"} ${Math.abs(delta).toFixed(1)}%</div>
      <svg class="spark" viewBox="0 0 100 34" preserveAspectRatio="none"><path d="${sparklinePath(kpi.spark)}" fill="none" stroke="var(--accent)" stroke-width="1.5"/></svg>
    </div>`;
  }).join("");
}

function renderChart(points) {
  const W = 640;
  const H = 220;
  const PAD = { top: 16, right: 12, bottom: 28, left: 52 };
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const maxV = Math.max(...points.map((p) => Math.max(p.current, p.previous))) * 1.1 || 1;
  const x = (i) => PAD.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v) => PAD.top + innerH - (v / maxV) * innerH;
  const linePath = (key) => points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(" ");
  const areaPath = `${linePath("current")} L${x(points.length - 1).toFixed(1)},${(PAD.top + innerH).toFixed(1)} L${x(0).toFixed(1)},${(PAD.top + innerH).toFixed(1)} Z`;
  let grid = "";
  for (let t = 0; t <= 4; t += 1) {
    const v = (maxV / 4) * t;
    const yy = y(v);
    grid += `<line x1="${PAD.left}" x2="${W - PAD.right}" y1="${yy}" y2="${yy}" stroke="var(--line)" ${t === 0 ? "" : 'stroke-dasharray="2 4"'}/>`;
    grid += `<text x="${PAD.left - 8}" y="${yy}" dy="0.32em" text-anchor="end" class="axis-text">${compact.format(v)}</text>`;
  }
  const labelEvery = Math.max(1, Math.ceil(points.length / 6));
  let labels = "";
  points.forEach((p, i) => {
    const show = i === points.length - 1 || (i % labelEvery === 0 && points.length - 1 - i >= labelEvery * 0.7);
    if (!show) return;
    labels += `<text x="${x(i)}" y="${H - 8}" text-anchor="${i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}" class="axis-text">${p.tick}</text>`;
  });
  $("#revenueChart").innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Revenue chart">
      <defs><linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.25"/>
        <stop offset="100%" stop-color="var(--accent)" stop-opacity="0"/>
      </linearGradient></defs>
      ${grid}
      ${labels}
      <path d="${linePath("previous")}" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 4" stroke-linecap="round"/>
      <path d="${areaPath}" fill="url(#revGrad)"/>
      <path d="${linePath("current")}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
}

function renderChannels(channels) {
  const total = channels.reduce((s, c) => s + c.value, 0);
  const max = Math.max(...channels.map((c) => c.value));
  $("#channelTotal").textContent = money0.format(total);
  $("#channelList").innerHTML = channels.map((c, i) => {
    const share = Math.round((c.value / total) * 100);
    return `<li>
      <div class="ch-row"><b>${c.label}</b><span>${money0.format(c.value)} · ${share}%</span></div>
      <div class="channel-track"><div class="channel-fill" style="width:${(c.value / max) * 100}%;opacity:${1 - i * 0.14}"></div></div>
    </li>`;
  }).join("");
}

const shellState = { range: "30d", query: "", status: "all", sort: { key: "date", dir: "desc" }, page: 0 };

function filteredOrders() {
  const q = shellState.query.trim().toLowerCase();
  const dir = shellState.sort.dir === "asc" ? 1 : -1;
  const { key } = shellState.sort;
  return DASHBOARD_ORDERS
    .filter((o) => (shellState.status === "all" || o.status === shellState.status) &&
      (!q || o.customer.toLowerCase().includes(q) || o.id.toLowerCase().includes(q) || o.email.toLowerCase().includes(q)))
    .sort((a, b) => {
      const av = a[key];
      const bv = b[key];
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
      return String(av).localeCompare(String(bv)) * dir || a.id.localeCompare(b.id) * -1;
    });
}

function renderOrders() {
  const rows = filteredOrders();
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(shellState.page, pages - 1);
  shellState.page = current;
  const visible = rows.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);
  $("#orderCount").textContent = rows.length;
  $("#ordersBody").innerHTML = visible.length ? visible.map((o) => `
    <tr>
      <td>${o.id}</td>
      <td><span class="cust"><b>${o.customer}</b><span>${o.email}</span></span></td>
      <td><span class="status-pill ${o.status}">${o.status[0].toUpperCase() + o.status.slice(1)}</span></td>
      <td>${o.channel}</td>
      <td>${orderDate(o.date)}</td>
      <td class="num amount ${o.status === "refunded" ? "refunded" : ""}">${money2.format(o.amount / 100)}</td>
    </tr>`).join("") : `<tr class="empty-row"><td colspan="6">No orders match. Try another search or clear the filters.</td></tr>`;
  $("#pageInfo").textContent = rows.length === 0 ? "0 results" : `${current * PAGE_SIZE + 1}–${Math.min(rows.length, (current + 1) * PAGE_SIZE)} of ${rows.length}`;
  $("#pageNums").textContent = `Page ${current + 1}/${pages}`;
  $("#prevPage").disabled = current === 0;
  $("#nextPage").disabled = current >= pages - 1;
  $$(".sort-btn").forEach((btn) => btn.classList.toggle("sorted", btn.dataset.sort === shellState.sort.key));
}

function renderDashboard() {
  const series = sampleSeries(shellState.range);
  renderKpis(series.kpis);
  renderChart(series.points);
  renderChannels(series.channels);
  $("#chartTotal").textContent = money0.format(series.kpis[0].value);
  renderOrders();
}

$$(".range-control button").forEach((btn) => btn.addEventListener("click", () => {
  $$(".range-control button").forEach((b) => b.classList.toggle("active", b === btn));
  shellState.range = btn.dataset.range;
  shellState.page = 0;
  $("#pageSubtitle").textContent = `${RANGE_LONG[shellState.range]} · compared with the previous period`;
  renderDashboard();
}));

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
  $$(".nav-item").forEach((i) => i.classList.toggle("active", i === item));
  const label = item.querySelector("span").textContent;
  $("#pageTitle").textContent = label;
  $("#crumbCurrent").textContent = label;
  $("#shell").classList.remove("drawer-open");
  $("#sideBackdrop").classList.add("hidden");
}));

$("#globalSearch").addEventListener("input", (event) => {
  shellState.query = event.target.value;
  shellState.page = 0;
  renderOrders();
});

$$(".status-filters button").forEach((btn) => btn.addEventListener("click", () => {
  $$(".status-filters button").forEach((b) => b.classList.toggle("active", b === btn));
  shellState.status = btn.dataset.status;
  shellState.page = 0;
  renderOrders();
}));

$$(".sort-btn").forEach((btn) => btn.addEventListener("click", () => {
  const key = btn.dataset.sort;
  shellState.sort = { key, dir: shellState.sort.key === key && shellState.sort.dir === "desc" ? "asc" : "desc" };
  renderOrders();
}));

$("#prevPage").addEventListener("click", () => { shellState.page -= 1; renderOrders(); });
$("#nextPage").addEventListener("click", () => { shellState.page += 1; renderOrders(); });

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

/* ================= Store editor, themes & auth (unchanged) ================= */

const themes = [
  { id: 'midnight', name: 'Midnight', description: 'Dark premium storefront', colors: ['#111827', '#1f2937'], font: 'Inter' },
  { id: 'sunset', name: 'Sunset', description: 'Warm boutique look', colors: ['#7c2d12', '#ea580c'], font: 'Playfair Display' },
  { id: 'ocean', name: 'Ocean', description: 'Clean coastal store', colors: ['#0f766e', '#0891b2'], font: 'Inter' }
];

const templates = [
  { id: 'landing', name: 'Landing', description: 'Hero + products + FAQ' },
  { id: 'catalog', name: 'Catalog', description: 'Grid-first shopping' },
  { id: 'editorial', name: 'Editorial', description: 'Story-led layout' }
];

const defaultStore = {
  theme: 'midnight',
  template: 'landing',
  font: 'Inter',
  accent: '#6758df',
  name: 'My Dokkanio Store',
  slug: '',
  meta: {},
  products: []
};

const state = {
  user: JSON.parse(localStorage.getItem('dk-builder-user') || 'null'),
  store: Object.assign({}, defaultStore, JSON.parse(localStorage.getItem('dk-builder-store') || 'null') || {})
};

function supabaseConfig() {
  return window.DOKKANIO_SUPABASE_CONFIG || null;
}

function setUser(user) {
  state.user = user;
  localStorage.setItem('dk-builder-user', JSON.stringify(user));
  $('#authBtn').textContent = user ? user.email : 'Login / Signup';
  $('#shellUserName').textContent = user && user.email ? user.email : 'Seller';
  $('#shellAvatar').textContent = user && user.email ? user.email[0].toUpperCase() : 'S';
  syncDashboardStore();
  if (user) showView('editor');
}

function showView(name) {
  $$('.view').forEach((view) => view.classList.toggle('active', view.id === name));
  $$('[data-view]').forEach((button) => button.classList.toggle('active', button.dataset.view === name));
  if (name === 'dashboard') renderDashboard();
  if (name === 'themes') renderThemes();
  if (name === 'editor') syncStudio();
}

function openAuth(mode = 'login') {
  $('#authModal').classList.remove('hidden');
  $('#authTitle').textContent = mode === 'signup' ? 'Create account' : 'Login';
  $('#authSubmit').textContent = mode === 'signup' ? 'Sign up' : 'Login';
  $('#nameField').classList.toggle('hidden', mode !== 'signup');
  $('#authSwitch').textContent = mode === 'signup' ? 'Already have an account? Login' : 'Need an account? Sign up';
  $('#authForm').dataset.mode = mode;
}

function renderThemes() {
  $('#themeGrid').innerHTML = themes.map((theme) => `<article class="theme-card"><h3>${theme.name}</h3><p>${theme.description}</p><button data-theme="${theme.id}">Use theme</button></article>`).join('') + templates.map((template) => `<article class="theme-card"><h3>${template.name}</h3><p>${template.description}</p><button data-template="${template.id}">Use template</button></article>`).join('');
  $$('[data-theme]').forEach((button) => button.addEventListener('click', () => {
    state.store.theme = button.dataset.theme;
    showView('editor');
  }));
  $$('[data-template]').forEach((button) => button.addEventListener('click', () => {
    state.store.template = button.dataset.template;
    showView('editor');
  }));
}

function studioFrame() {
  return document.getElementById('storeEditorFrame');
}

function postToStudio(message) {
  const frame = studioFrame();
  if (!frame || !frame.contentWindow) return;
  try { frame.contentWindow.postMessage(message, '*'); } catch (_) {}
}

function buildCatalogPayload() {
  return (state.store.products || []).map((product) => ({
    id: product.id == null ? '' : product.id,
    title: product.title || 'Product',
    price: Number(product.price) || 0,
    category: product.category || product.brand || '',
    description: product.description || '',
    image_url: product.image_url || '',
    stock: product.stock,
    stock_status: product.stock_status
  })).filter((product) => product.title);
}

function sendCatalog() {
  postToStudio({ type: 'dokkanio-catalog-data', products: buildCatalogPayload() });
}

function sendContext() {
  const meta = state.store.meta || {};
  postToStudio({
    type: 'dokkanio-studio-context',
    firstTime: !state.store.id,
    storeName: state.store.name || '',
    storeCategory: meta.store_category || 'auto',
    sectionsOff: meta.sections_off || {},
    heroPhoto: meta.banner_url || '',
    featuredId: meta.featured_product_id || '',
    storeMode: meta.store_mode || 'normal',
    productOptions: meta.product_options || {}
  });
}

function sendSlug() {
  postToStudio({ type: 'dokkanio-studio-slug', slug: state.store.slug || '' });
}

function syncDashboardStore() {
  const nameEl = document.querySelector('.ws-meta b');
  const metaEl = document.querySelector('.ws-meta span');
  if (nameEl) nameEl.textContent = state.store.name || 'Dokkanio';
  if (metaEl) metaEl.textContent = state.store.slug ? `${state.store.slug}.dokkanio.com` : 'Scale plan';
}

function syncStudio() {
  sendContext();
  sendCatalog();
  sendSlug();
  syncDashboardStore();
}

async function persistStore() {
  state.store.id = state.store.id || `store-${Math.random().toString(36).slice(2, 10)}`;
  localStorage.setItem('dk-builder-store', JSON.stringify(state.store));
  syncDashboardStore();
  const config = supabaseConfig();
  if (config && state.user && window.supabase) {
    try {
      const client = window.supabase.createClient(config.url, config.publishableKey);
      const { error } = await client.from('builder_stores').upsert({
        user_id: state.user.id,
        theme: state.store.theme,
        template: state.store.template,
        font: state.store.font,
        accent: state.store.accent,
        name: state.store.name
      });
      if (error) console.warn('Supabase save skipped:', error.message);
    } catch (error) {
      console.warn('Supabase save skipped:', error.message);
    }
  }
}

function applySaveConfig(config) {
  const meta = state.store.meta || (state.store.meta = {});
  if (config.storeName != null && String(config.storeName).trim()) state.store.name = String(config.storeName).trim().slice(0, 60);
  if (config.heroHeadline != null) meta.hero_headline = String(config.heroHeadline);
  if (config.heroSub != null) meta.hero_sub = String(config.heroSub);
  if (config.ctaText != null) meta.cta_text = String(config.ctaText);
  if (typeof config.heroPhoto === 'string') meta.banner_url = config.heroPhoto.trim();
  if (typeof config.storeCategory === 'string') meta.store_category = config.storeCategory.slice(0, 24);
  if (typeof config.sectionsOff === 'string') {
    try { meta.sections_off = JSON.parse(config.sectionsOff) || {}; } catch (_) {}
  }
  if (config.dkVars && typeof config.dkVars === 'object') meta.dk_theme = { name: String(config.themeName || ''), vars: config.dkVars };
  if (typeof config.featuredId === 'string') meta.featured_product_id = config.featuredId.trim();
  if (config.storeMode === 'normal' || config.storeMode === 'featured') meta.store_mode = config.storeMode;
  if (typeof config.productOptions === 'string') {
    try { meta.product_options = JSON.parse(config.productOptions) || {}; } catch (_) {}
  }
}

const RESERVED_SLUGS = ['index', '404', 'store', 'stores', 'dashboard', 'admin', 'login', 'api', 'assets', 'www', 'app', 'cdn-cgi'];

function cleanSlug(slug) {
  return String(slug || '').toLowerCase().trim().replace(/[^a-z0-9-]/g, '');
}

function slugProblem(slug) {
  if (slug.length < 3 || slug.length > 40) return 'Must be 3-40 letters, numbers or dashes.';
  if (RESERVED_SLUGS.includes(slug)) return 'That address is reserved.';
  return '';
}

window.addEventListener('message', (event) => {
  const d = event && event.data;
  if (!d || typeof d.type !== 'string') return;
  if (d.type === 'dokkanio-studio-hello') {
    sendContext();
  } else if (d.type === 'dokkanio-studio-request-catalog') {
    sendCatalog();
  } else if (d.type === 'dokkanio-studio-get-slug') {
    sendSlug();
  } else if (d.type === 'dokkanio-studio-check-slug' && d.slug != null) {
    const wanted = cleanSlug(d.slug);
    const reason = slugProblem(wanted);
    postToStudio({ type: 'dokkanio-studio-slug-status', slug: d.slug, available: !reason, reason });
  } else if (d.type === 'dokkanio-studio-set-slug' && d.slug != null) {
    const wanted = cleanSlug(d.slug);
    const reason = slugProblem(wanted);
    if (reason) {
      postToStudio({ type: 'dokkanio-studio-slug-set', ok: false, slug: wanted, reason });
    } else {
      state.store.slug = wanted;
      persistStore();
      sendSlug();
      postToStudio({ type: 'dokkanio-studio-slug-set', ok: true, slug: wanted, reason: '' });
    }
  } else if (d.type === 'dokkanio-studio-save-preview' && d.config) {
    applySaveConfig(d.config);
    persistStore();
  } else if (d.type === 'dokkanio-studio-update-product-desc' && d.id != null) {
    const pid = String(d.id);
    const products = state.store.products || [];
    const idx = products.findIndex((product) => String(product.id) === pid);
    if (idx !== -1) {
      products[idx] = Object.assign({}, products[idx], { description: String(d.description == null ? '' : d.description).slice(0, 4000) });
      state.store.products = products;
      persistStore();
      sendCatalog();
    }
    postToStudio({ type: 'dokkanio-studio-desc-saved', id: pid, ok: true });
  } else if (d.type === 'dokkanio-studio-exit') {
    showView('dashboard');
  } else if (d.type === 'dk-catalog-import' && d.title) {
    const title = String(d.title).trim().slice(0, 300);
    const products = state.store.products || (state.store.products = []);
    if (products.some((product) => product.title === title)) {
      postToStudio({ type: 'dk-catalog-import-done', ok: true, title, duplicate: true });
      return;
    }
    products.push({
      id: `local-${Math.random().toString(36).slice(2, 10)}`,
      title,
      price: Math.max(0, Number(d.price) || 0),
      image_url: String(d.image_url || ''),
      description: String(d.description || ''),
      category: String(d.category || '').slice(0, 60),
      stock: d.stock,
      stock_status: d.stock_status
    });
    persistStore();
    sendCatalog();
    postToStudio({ type: 'dk-catalog-import-done', ok: true, title });
  } else if (d.type === 'dk-supplier-catalog-request') {
    postToStudio({ type: 'dk-supplier-catalog-data', products: [], message: 'The Supplier Catalog is not connected in the builder yet.' });
  }
});

async function handleAuth(event) {
  event.preventDefault();
  const mode = $('#authForm').dataset.mode || 'login';
  const email = $('#authEmail').value.trim();
  const password = $('#authPass').value;
  const config = supabaseConfig();
  if (config && window.supabase) {
    const client = window.supabase.createClient(config.url, config.publishableKey);
    const result = mode === 'signup'
      ? await client.auth.signUp({ email, password, options: { data: { name: $('#authName').value } } })
      : await client.auth.signInWithPassword({ email, password });
    if (result.error) {
      $('#authNote').textContent = result.error.message;
      return;
    }
    setUser(result.data.user);
    $('#authModal').classList.add('hidden');
    return;
  }
  setUser({ id: 'demo-user', email });
  $('#authModal').classList.add('hidden');
}

$('#authBtn').addEventListener('click', () => openAuth('login'));
$('#authSwitch').addEventListener('click', () => openAuth($('#authForm').dataset.mode === 'signup' ? 'login' : 'signup'));
$('#demoLogin').addEventListener('click', () => {
  setUser({ id: 'demo-user', email: 'demo@dokkanio.com' });
  $('#authModal').classList.add('hidden');
});
$('#authForm').addEventListener('submit', handleAuth);
$('#newStoreBtn').addEventListener('click', () => showView('editor'));
$('#editorBackToDashboard').addEventListener('click', () => showView('dashboard'));
$$('[data-view]').forEach((button) => button.addEventListener('click', () => showView(button.dataset.view)));

if (supabaseConfig() && !window.supabase) {
  const script = document.createElement('script');
  script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
  document.head.appendChild(script);
}

setUser(state.user);
renderDashboard();
