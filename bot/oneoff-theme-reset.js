#!/usr/bin/env node
/* oneoff-theme-reset.js — ONE-TIME repair for the r165-era editor demo accident.
 * The store editor's demo session saved the default "Obsidian Noir" dark theme
 * into the affected store's DK_META (dk_theme), which makes the live storefront
 * render dark. This script removes ONLY that saved theme (sets dk_theme to null
 * inside the DK_META comment) for the affected store, and only when the saved
 * theme is exactly the demo-session default. Nothing else in custom_css, the
 * store row, products, or any other store is touched. Run once from CI; it is
 * idempotent (a second run is a no-op). */
require('dotenv').config();
const { makeClient } = require('./lib/supabase');

const SLUG = process.env.TARGET_STORE_SLUG || 'dropshippingcombd';
const DEMO_THEME_NAME = 'Obsidian Noir';

(async () => {
  const sb = makeClient();
  const { data: rows, error } = await sb.from('stores').select('id, slug, custom_css').eq('slug', SLUG);
  if (error) { console.error('[reset] read failed:', error.message); process.exit(1); }
  if (!rows || rows.length !== 1) { console.error('[reset] store not found:', SLUG); process.exit(1); }
  const row = rows[0];
  const css = row.custom_css || '';
  const m = css.match(/"dk_theme":\{.*?\}\}/);
  if (!m) { console.log('[reset] no dk_theme saved for', SLUG, '- nothing to do'); return; }
  let saved = null;
  try { saved = JSON.parse(m[0].slice('"dk_theme":'.length)).name; } catch (_) {}
  if (saved !== DEMO_THEME_NAME) {
    console.log('[reset] saved theme is "' + saved + '" (not the demo default) - leaving it alone');
    return;
  }
  console.log('[reset] removing demo-saved theme "' + DEMO_THEME_NAME + '" from', SLUG);
  const updated = css.replace(m[0], '"dk_theme":null');
  const { error: upErr } = await sb.from('stores').update({ custom_css: updated }).eq('id', row.id);
  if (upErr) { console.error('[reset] update failed:', upErr.message); process.exit(1); }
  const { data: check, error: ckErr } = await sb.from('stores').select('custom_css').eq('id', row.id).single();
  if (ckErr || !check) { console.error('[reset] verify read failed:', ckErr && ckErr.message); process.exit(1); }
  const okNow = check.custom_css.includes('"dk_theme":null') && !/"dk_theme":\{/.test(check.custom_css);
  console.log('[reset] verified:', okNow ? 'dk_theme is now null - storefront renders the default light theme' : 'STILL PRESENT - investigate');
  if (!okNow) process.exit(1);
  console.log('[reset] DONE - nothing else was modified');
})().catch(e => { console.error('[reset] fatal:', e.message); process.exit(1); });
