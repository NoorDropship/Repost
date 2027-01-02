/* r143: signup asks for store name + bKash (login asks NEITHER); the store name and
   bKash chosen at signup land in the store record and show as the REAL details in
   Settings — never the generic "My Dokkanio Store" default. */
const fs = require('fs');
let failed = 0, passed = 0;
function assert(cond, msg) { if (!cond) { failed++; console.log('  FAIL: ' + (msg || 'assertion')); } else passed++; }
function t(name, fn) { console.log(name); fn(); }

const app = fs.readFileSync('app.js', 'utf8');
const livejs = fs.readFileSync('live.js', 'utf8');
const index = fs.readFileSync('index.html', 'utf8');
const storefront = fs.readFileSync('../storefront/index.html', 'utf8');

console.log('r143: signup-only fields');
t('bKash + store name fields are togglable and start hidden (login is the default mode)', () => {
  assert(index.includes('<label id="nameField" class="hidden">Store name <input id="authName"'));
  assert(index.includes('<label id="bkashField" class="hidden">bKash number <input id="authBkash"'));
  assert(!/id="authBkash"[^>]*required/.test(index), 'bKash must not be a hard required attr (login would block)');
});
t('the same auth markup ships on dokkanio.com/storefront', () => {
  assert(storefront.includes('<label id="bkashField" class="hidden">bKash number <input id="authBkash"'));
});
t('openAuth shows store name + bKash ONLY on signup', () => {
  assert(app.includes('$("#nameField").classList.toggle("hidden", mode !== "signup");'));
  assert(app.includes('$("#bkashField").classList.toggle("hidden", mode !== "signup");'));
});
t('validation runs on signup only: store name required + bKash format', () => {
  assert(app.includes('if (mode === "signup") {'));
  assert(app.includes('if (!storeName) {'));
  assert(app.includes('Please enter a valid bKash number (11 digits, starts with 01).'));
});
t('signup passes the real store name + bKash into the account metadata', () => {
  assert(app.includes("options: { data: { name: storeName, full_name: storeName, bkash } }"));
  assert(!app.includes('data: { name: $("#authName").value, bkash }'), 'old inline signup metadata still present');
});
t('demo signup carries the real store name + bKash too', () => {
  assert(app.includes('user_metadata: { name: storeName || "My Store", bkash }'));
  assert(app.includes('state.data.settings.phone = bkash; saveData(); renderSettings();'));
});
t('login still sends only email + password', () => {
  assert(app.includes('await client.auth.signInWithPassword({ email, password })'));
});

console.log('r143: real details in Settings (never random)');
t('store name chosen at signup wins over the generic default', () => {
  assert(app.includes('const metaName = String(meta.full_name || meta.name || "").trim();'));
  assert(app.includes('if (metaName && (!state.store.name || state.store.name === defaultStore.name)) state.store.name = metaName;'));
});
t('new live stores are created with the signup store name AND bKash number', () => {
  assert(livejs.includes('store_name: name,'));
  assert(livejs.includes('bkash_number: (user.user_metadata && user.user_metadata.bkash) || "",'));
});
t('existing stores are backfilled with the account\'s real name + bKash', () => {
  assert(livejs.includes("if (metaName && (!storeRow.store_name || storeRow.store_name === \"My Dokkanio Store\")) patch.store_name = metaName;"));
  assert(livejs.includes('if (metaBkash && !storeRow.bkash_number) patch.bkash_number = metaBkash;'));
  assert(livejs.includes('r143: an opened account shows ITS real details in Settings'));
});
t('Settings reads the real values (store name from the store, phone from bKash)', () => {
  assert(app.includes('$("#setShop").value = state.store.name || "";'));
  assert(livejs.includes('phone: storeRow.bkash_number || storeRow.nagad_number || "",'));
});
t('store-name editing in Settings still saves', () => {
  assert(app.includes('state.store.name = $("#setShop").value.trim() || state.store.name;'));
});

console.log('');
console.log('r143: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
