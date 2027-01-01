#!/usr/bin/env node
/* r127d runtime check: load the editor in headless Chromium, click each template card,
   verify the REAL engines actually render, save screenshots.
   Verification strategy (engine code stays 100% verbatim):
   - readPixels on a WebGL context without preserveDrawingBuffer returns zeros after
     compositing, and forcing that flag saturates SwiftShader — so instead we brighten
     the canvas with a CSS filter (screenshot-only) and compare two screenshots 1.2s
     apart: different pixels = the real engine is animating; visible stars/clouds = real GLSL.
   - rail-gallery needs product images; standalone editor has no store data, so we inject
     test products before clicking (real stores always have products). */
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://127.0.0.1:8077';
const SHOTS = path.join(__dirname, 'template-check-shots');
fs.mkdirSync(SHOTS, { recursive: true });

const RAIL_COLORS = ['#c0392b', '#2c6e49', '#1f4e9c', '#b8860b', '#5b2c6f'];
const RAIL_PRODUCTS = RAIL_COLORS.map((color, i) => {
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' width='200' height='310'>" +
    "<rect width='200' height='310' fill='" + color + "'/>" +
    "<text x='100' y='160' font-size='28' fill='white' text-anchor='middle'>P" + (i + 1) + "</text></svg>";
  return { id: 'test-' + (i + 1), title: 'Test Product ' + (i + 1), price: 1000 + i, image_url: 'data:image/svg+xml,' + encodeURIComponent(svg) };
});

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text().slice(0, 240)); });

  const clickCard = async (id) => {
    const sel = '.tpl-card[data-tpl="' + id + '"]';
    try {
      await page.click(sel, { timeout: 8000 });
      return 'normal';
    } catch (e) {
      await page.click(sel, { timeout: 8000, force: true });
      return 'force';
    }
  };

  await page.goto(BASE + '/builder/editor.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(2500);
  /* standalone editor has no store data — give the rail engine real images to hang */
  await page.evaluate((prods) => { window.DK_REAL_PRODUCTS = prods; }, RAIL_PRODUCTS);
  const webgl2 = await page.evaluate(() => { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); });
  console.log('WEBGL2 available:', webgl2);

  await page.click('#etabBar .etab[data-etab="templates"]', { timeout: 15000 });
  await page.waitForTimeout(1000);
  const cards = await page.evaluate(() => Array.from(document.querySelectorAll('.tpl-card')).map(c => c.getAttribute('data-tpl')));
  console.log('CARDS:', cards.join(','));

  const results = {};

  /* ---- shader-hero ---- */
  results['shader-hero'] = {};
  try {
    results['shader-hero'].clickMode = await clickCard('shader-hero');
    await page.waitForTimeout(3000);
    results['shader-hero'] = Object.assign(results['shader-hero'], await page.evaluate(() => {
      const canvas = document.getElementById('storeCanvas');
      const hero = canvas && canvas.querySelector('.hero');
      const layer = hero && hero.querySelector('[data-dk-engine="shader-hero"]');
      const glc = layer && layer.querySelector('canvas');
      return { heroExists: !!hero, heroW: hero && hero.clientWidth, heroH: hero && hero.clientHeight, layerExists: !!layer, canvasAttr: glc && [glc.width, glc.height] };
    }));
    /* brighten via CSS filter (screenshot-only) and grab two shots to prove animation */
    await page.evaluate(() => {
      const glc = document.querySelector('#storeCanvas .hero [data-dk-engine="shader-hero"] canvas');
      if (glc) glc.style.filter = 'brightness(7) saturate(2.5)';
    });
    await page.waitForTimeout(600);
    const heroEl = await page.$('#storeCanvas .hero');
    if (heroEl) await heroEl.screenshot({ path: path.join(SHOTS, 'shader-hero.png'), timeout: 15000 });
    await page.waitForTimeout(1200);
    if (heroEl) await heroEl.screenshot({ path: path.join(SHOTS, 'shader-hero-2.png'), timeout: 15000 });
    const a = fs.readFileSync(path.join(SHOTS, 'shader-hero.png'));
    const b = fs.readFileSync(path.join(SHOTS, 'shader-hero-2.png'));
    results['shader-hero'].animated = !a.equals(b);
  } catch (e) { results['shader-hero'].fatal = String(e.message).slice(0, 160); }

  /* ---- rail-gallery ---- */
  results['rail-gallery'] = {};
  try {
    results['rail-gallery'].clickMode = await clickCard('rail-gallery');
    await page.waitForTimeout(3000);
    results['rail-gallery'] = Object.assign(results['rail-gallery'], await page.evaluate(() => {
      const canvas = document.getElementById('storeCanvas');
      const hero = canvas && canvas.querySelector('.hero');
      const layer = hero && hero.querySelector('[data-dk-engine="rail-gallery"]');
      const out = { heroExists: !!hero, heroW: hero && hero.clientWidth, heroH: hero && hero.clientHeight, layerExists: !!layer };
      if (layer) {
        const imgs = Array.from(layer.querySelectorAll('img'));
        out.railImgs = imgs.length;
        out.railImgsLoaded = imgs.filter(i => i.complete && i.naturalWidth > 0).length;
        out.railSlots = layer.querySelectorAll('[data-rail-stage] button').length;
        const stage = layer.querySelector('[data-rail-stage]');
        out.railStageH = stage && stage.style.height;
      }
      return out;
    }));
    const heroEl = await page.$('#storeCanvas .hero');
    if (heroEl) await heroEl.screenshot({ path: path.join(SHOTS, 'rail-gallery.png'), timeout: 15000 });
  } catch (e) { results['rail-gallery'].fatal = String(e.message).slice(0, 160); }

  try { await page.screenshot({ path: path.join(SHOTS, 'full.png'), timeout: 15000 }); } catch (e) { console.log('fullshot skip: ' + e.message.slice(0, 80)); }
  console.log('JSERRORS:', errors.length ? errors.slice(0, 10).join(' | ') : 'none');
  console.log('CHECK-SUMMARY ' + JSON.stringify({ webgl2, cards: cards.length, results, errorCount: errors.length }));
  await browser.close();
})().catch(e => { console.error('FATAL', e && e.message); process.exit(1); });
