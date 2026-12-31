const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const demoOrders = [
  { id: 'HL-48213', customer: 'Maren Okafor', status: 'paid', amount: 24800 },
  { id: 'HL-48212', customer: 'Tomás Reyes', status: 'pending', amount: 112000 },
  { id: 'HL-48211', customer: 'Ines Halvorsen', status: 'paid', amount: 18900 },
  { id: 'HL-48210', customer: 'Noah Williams', status: 'paid', amount: 43200 }
];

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

const fonts = [
  { id: 'Inter', name: 'Inter', family: 'Inter' },
  { id: 'Playfair Display', name: 'Playfair Display', family: 'Playfair Display' },
  { id: 'Hind Siliguri', name: 'Hind Siliguri', family: 'Hind Siliguri' }
];

const state = {
  user: JSON.parse(localStorage.getItem('dk-builder-user') || 'null'),
  store: JSON.parse(localStorage.getItem('dk-builder-store') || 'null') || {
    theme: 'midnight',
    template: 'landing',
    font: 'Inter',
    accent: '#6758df',
    name: 'My Dokkanio Store'
  }
};

function supabaseConfig() {
  return window.DOKKANIO_SUPABASE_CONFIG || null;
}

function setUser(user) {
  state.user = user;
  localStorage.setItem('dk-builder-user', JSON.stringify(user));
  $('#authBtn').textContent = user ? user.email : 'Login / Signup';
}

function showView(name) {
  $$('.view').forEach((view) => view.classList.toggle('active', view.id === name));
  $$('[data-view]').forEach((button) => button.classList.toggle('active', button.dataset.view === name));
  if (name === 'themes') renderThemes();
  if (name === 'editor') renderEditor();
}

function openAuth(mode = 'login') {
  $('#authModal').classList.remove('hidden');
  $('#authTitle').textContent = mode === 'signup' ? 'Create account' : 'Login';
  $('#authSubmit').textContent = mode === 'signup' ? 'Sign up' : 'Login';
  $('#nameField').classList.toggle('hidden', mode !== 'signup');
  $('#authSwitch').textContent = mode === 'signup' ? 'Already have an account? Login' : 'Need an account? Sign up';
  $('#authForm').dataset.mode = mode;
}

function renderKpis() {
  const revenue = demoOrders.filter((order) => order.status === 'paid').reduce((sum, order) => sum + order.amount, 0);
  const kpis = [
    ['Revenue', `$${(revenue / 100).toLocaleString()}`],
    ['Orders', String(demoOrders.length)],
    ['Customers', '1,248'],
    ['Stores', '3']
  ];
  $('#kpis').innerHTML = kpis.map(([label, value]) => `<div class="kpi"><span>${label}</span><strong>${value}</strong></div>`).join('');
  $('#revenueChart').innerHTML = [42, 68, 55, 90, 76, 100].map((height) => `<i style="height:${height}%"></i>`).join('');
}

function renderOrders(filter = '') {
  const rows = demoOrders.filter((order) => `${order.id} ${order.customer}`.toLowerCase().includes(filter.toLowerCase()));
  $('#ordersBody').innerHTML = rows.map((order) => `<tr><td>${order.id}</td><td>${order.customer}</td><td><span class="status ${order.status}">${order.status}</span></td><td>$${(order.amount / 100).toFixed(2)}</td></tr>`).join('');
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

function renderEditor() {
  $('#themeSelect').innerHTML = themes.map((theme) => `<option value="${theme.id}">${theme.name}</option>`).join('');
  $('#templateSelect').innerHTML = templates.map((template) => `<option value="${template.id}">${template.name}</option>`).join('');
  $('#fontSelect').innerHTML = fonts.map((font) => `<option value="${font.id}">${font.name}</option>`).join('');
  $('#themeSelect').value = state.store.theme;
  $('#templateSelect').value = state.store.template;
  $('#fontSelect').value = state.store.font;
  $('#accentColor').value = state.store.accent;
  $('#storeName').value = state.store.name;
  updatePreview();
}

function updatePreview() {
  const theme = themes.find((item) => item.id === state.store.theme) || themes[0];
  const preview = $('#storePreview');
  preview.style.background = `linear-gradient(145deg, ${theme.colors[0]}, ${theme.colors[1]})`;
  preview.style.fontFamily = state.store.font;
  preview.style.setProperty('--accent', state.store.accent);
  preview.innerHTML = `<h2>${state.store.name}</h2><p>Launch your online store with Dokkanio.</p><span class="btn">Shop now</span>`;
}

async function saveStore() {
  state.store = {
    theme: $('#themeSelect').value,
    template: $('#templateSelect').value,
    font: $('#fontSelect').value,
    accent: $('#accentColor').value,
    name: $('#storeName').value
  };
  localStorage.setItem('dk-builder-store', JSON.stringify(state.store));
  const config = supabaseConfig();
  if (config && state.user) {
    try {
      const { createClient } = window.supabase;
      const client = createClient(config.url, config.publishableKey);
      const { error } = await client.from('builder_stores').upsert({ user_id: state.user.id, ...state.store });
      $('#saveNote').textContent = error ? `Saved locally: ${error.message}` : 'Saved to Supabase.';
    } catch (error) {
      $('#saveNote').textContent = `Saved locally: ${error.message}`;
    }
  } else {
    $('#saveNote').textContent = 'Saved locally in demo mode.';
  }
}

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
$('#orderFilter').addEventListener('input', (event) => renderOrders(event.target.value));
$('#newStoreBtn').addEventListener('click', () => showView('editor'));
$('#saveStoreBtn').addEventListener('click', saveStore);
$('#backupInfoBtn').addEventListener('click', () => $('#backupInfo').classList.toggle('hidden'));
['themeSelect', 'templateSelect', 'fontSelect', 'accentColor', 'storeName'].forEach((id) => {
  $(`#${id}`).addEventListener('input', () => {
    state.store.theme = $('#themeSelect').value;
    state.store.template = $('#templateSelect').value;
    state.store.font = $('#fontSelect').value;
    state.store.accent = $('#accentColor').value;
    state.store.name = $('#storeName').value;
    updatePreview();
  });
});
$$('[data-view]').forEach((button) => button.addEventListener('click', () => showView(button.dataset.view)));
$$('.side-link').forEach((button) => button.addEventListener('click', () => {
  $$('.side-link').forEach((link) => link.classList.toggle('active', link === button));
  $('#panelTitle').textContent = button.dataset.panel[0].toUpperCase() + button.dataset.panel.slice(1);
}));

if (supabaseConfig() && !window.supabase) {
  const script = document.createElement('script');
  script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
  document.head.appendChild(script);
}

setUser(state.user);
renderKpis();
renderOrders();
renderEditor();
