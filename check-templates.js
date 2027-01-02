#!/usr/bin/env node
/* r127d runtime check: load the editor in headless Chromium, click each template card,
   verify the REAL engines actually render, save screenshots.
   v5: DOM-level clicks via evaluate (Playwright actionability starved under 8 live
   software-GL thumbnail engines), liveness probes, thumbnails-tab screenshot.
   Shader verification: readPixels on a context without preserveDrawingBuffer returns
   zeros after compositing, so we brighten the canvas with a CSS filter (screenshot-only,
   engine untouched) and diff two screenshots to prove animation.
   Rail: standalone editor has no store data, so we inject test products before clicking. */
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

const log = (m) => console.log('[' + new Date().toISOString().slice(11, 19) + '] ' + m);

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text().slice(0, 240)); });

  const alive = async (label) => {
    try {
      await Promise.race([
        page.evaluate(() => 'pong'),
        new Promise((_, rej) => setTimeout(() => rej(new Error('main-thread unresponsive')), 8000)),
      ]);
      log('LIVENESS ' + label + ': ok');
      return true;
    } catch (e) { log('LIVENESS ' + label + ': ' + e.message); return false; }
  };

  await page.goto(BASE + '/builder/editor.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(2500);
  await alive('after load');
  /* standalone editor has no store data — give the engines real images to use */
  await page.evaluate((prods) => { window.DK_REAL_PRODUCTS = prods; }, RAIL_PRODUCTS);
  const webgl2 = await page.evaluate(() => { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); });
  log('WEBGL2 available: ' + webgl2);

  await page.evaluate(() => { const t = document.querySelector('#etabBar .etab[data-etab="templates"]'); if (t) t.click(); });
  await page.waitForTimeout(2500);
  /* r139: the Templates area sits below the Effects area in the panel — scroll the
     cards into view (a lazy IntersectionObserver mounts the mini engines only when visible) */
  await page.evaluate(() => { const g = document.getElementById('dkTplGrid'); if (g && g.scrollIntoView) g.scrollIntoView({ block: 'start' }); });
  await page.waitForTimeout(2500);
  await alive('after templates tab');
  const thumbs = await page.evaluate(() => Array.from(document.querySelectorAll('.tpl-art [data-dk-engine]')).map(e => e.getAttribute('data-dk-engine')));
  log('THUMBNAIL ENGINES MOUNTED: ' + (thumbs.join(',') || 'none'));
  try { await page.screenshot({ path: path.join(SHOTS, 'thumbnails.png'), timeout: 20000, fullPage: false }); log('thumbnails screenshot saved'); }
  catch (e) { log('thumbnails screenshot failed: ' + e.message.slice(0, 80)); }
  /* r144 diagnostics: full-page desktop shot of the whole editor with the Templates tab open */
  try { await page.screenshot({ path: path.join(SHOTS, 'templates-tab.png'), timeout: 30000, fullPage: true }); log('templates-tab full screenshot saved'); }
  catch (e) { log('templates-tab screenshot failed: ' + e.message.slice(0, 80)); }
  /* free the CPU: 8 simultaneous software-GL engines starve the main thread and make
     every later check unreliable. The mounts were verified; now stop them via the
     public destroy() API. */
  const killed = await page.evaluate(() => {
    let n = 0;
    document.querySelectorAll('.tpl-art').forEach(a => { try { window.dkTemplates.destroy(a); n++; } catch (e) {} });
    return n;
  });
  log('thumbnail engines destroyed: ' + killed);
  await page.waitForTimeout(800);
  await alive('after freeing thumbnails');

  const results = {};
  for (const id of ['shader-hero', 'rail-gallery']) {
    results[id] = {};
    try {
      await page.evaluate((tplId) => {
        const card = document.querySelector('.tpl-card[data-tpl="' + tplId + '"]');
        if (!card) throw new Error('card not found: ' + tplId);
        card.click();
      }, id);
      log('clicked ' + id);
      await page.waitForTimeout(3500);
      await alive('after click ' + id);
      results[id] = await page.evaluate((tplId) => {
        const canvas = document.getElementById('storeCanvas');
        const hero = canvas && canvas.querySelector('.hero');
        const layer = hero && hero.querySelector('[data-dk-engine="' + tplId + '"]');
        const out = { heroExists: !!hero, heroW: hero && hero.clientWidth, heroH: hero && hero.clientHeight, layerExists: !!layer };
        if (tplId === 'shader-hero' && layer) {
          const glc = layer.querySelector('canvas');
          out.canvasAttr = glc && [glc.width, glc.height];
        }
        if (tplId === 'rail-gallery' && layer) {
          const imgs = Array.from(layer.querySelectorAll('img'));
          out.railImgs = imgs.length;
          out.railImgsLoaded = imgs.filter(i => i.complete && i.naturalWidth > 0).length;
          out.railSlots = layer.querySelectorAll('[data-rail-stage] button').length;
          const stage = layer.querySelector('[data-rail-stage]');
          out.railStageH = stage && stage.style.height;
        }
        return out;
      }, id);
      log(id.toUpperCase() + ': ' + JSON.stringify(results[id]));

      const heroEl = await page.$('#storeCanvas .hero');
      if (id === 'shader-hero') {
        /* brighten via CSS filter (screenshot-only) and diff two shots = animation proof */
        await page.evaluate(() => {
          const glc = document.querySelector('#storeCanvas .hero [data-dk-engine="shader-hero"] canvas');
          if (glc) glc.style.filter = 'brightness(7) saturate(2.5)';
        });
        await page.waitForTimeout(600);
        if (heroEl) await heroEl.screenshot({ path: path.join(SHOTS, 'shader-hero.png'), timeout: 20000 });
        await page.waitForTimeout(2500);
        if (heroEl) await heroEl.screenshot({ path: path.join(SHOTS, 'shader-hero-2.png'), timeout: 20000 });
        const a = fs.readFileSync(path.join(SHOTS, 'shader-hero.png'));
        const b = fs.readFileSync(path.join(SHOTS, 'shader-hero-2.png'));
        results['shader-hero'].animated = !a.equals(b);
        log('SHADER animated: ' + results['shader-hero'].animated);
      } else if (heroEl) {
        await heroEl.screenshot({ path: path.join(SHOTS, 'rail-gallery.png'), timeout: 20000 });
      }
      log(id + ' screenshot saved');
    } catch (e) { results[id].fatal = String(e.message).slice(0, 200); log(id.toUpperCase() + ' FATAL: ' + results[id].fatal); }
  }

  /* r144 diagnostics: mobile viewports — dashboard (catalog + top switcher) and editor */
  try {
    const mob = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const mobErrors = [];
    mob.on('pageerror', e => mobErrors.push('PAGEERROR: ' + e.message));
    await mob.goto(BASE + '/builder/index.html', { waitUntil: 'load', timeout: 60000 });
    await mob.waitForTimeout(3000);
    await mob.evaluate(() => { const t = document.querySelector('[data-view="catalog"], #navCatalog, .nav-btn[data-nav="catalog"]'); if (t) t.click(); });
    await mob.waitForTimeout(1500);
    await mob.screenshot({ path: path.join(SHOTS, 'mobile-dashboard.png'), timeout: 30000, fullPage: true });
    log('mobile-dashboard screenshot saved');
    await mob.goto(BASE + '/builder/editor.html', { waitUntil: 'load', timeout: 60000 });
    await mob.waitForTimeout(2500);
    await mob.evaluate(() => { const t = document.querySelector('#etabBar .etab[data-etab="templates"]'); if (t) t.click(); });
    await mob.waitForTimeout(1500);
    await mob.evaluate(() => { const g = document.getElementById('dkTplGrid'); if (g && g.scrollIntoView) g.scrollIntoView({ block: 'start' }); });
    await mob.waitForTimeout(1500);
    await mob.screenshot({ path: path.join(SHOTS, 'mobile-editor-templates.png'), timeout: 30000, fullPage: true });
    log('mobile-editor-templates screenshot saved');
    await mob.close();
    log('mobile pageerrors: ' + (mobErrors.join(' | ') || 'none'));
  } catch (e) { log('mobile diagnostics failed: ' + e.message.slice(0, 120)); }

  console.log('JSERRORS:', errors.length ? errors.slice(0, 10).join(' | ') : 'none');
  console.log('CHECK-SUMMARY ' + JSON.stringify({ webgl2, thumbs: thumbs.length, results, errorCount: errors.length }));
  await browser.close();
})().catch(e => { console.error('FATAL', e && e.message); process.exit(1); });
