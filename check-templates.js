#!/usr/bin/env node
/* r127d runtime check: load the editor in headless Chromium, click each template card,
   verify the REAL engines actually render (WebGL pixels / rail images), save screenshots.
   NOTE: we wrap canvas.getContext via addInitScript to add preserveDrawingBuffer —
   without it readPixels returns all-zeros after compositing (classic WebGL artifact),
   which made the first run report avgBrightness 0 for a perfectly rendering shader.
   The engine code itself stays verbatim. */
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
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      if (type === 'webgl2') options = Object.assign({}, options, { preserveDrawingBuffer: true });
      return orig.call(this, type, options);
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text().slice(0, 240)); });

  await page.goto(BASE + '/builder/editor.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(2500);
  /* standalone editor has no store data — give the rail engine real images to hang */
  await page.evaluate((prods) => { window.DK_REAL_PRODUCTS = prods; }, RAIL_PRODUCTS);
  const webgl2 = await page.evaluate(() => { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); });
  console.log('WEBGL2 available:', webgl2);

  await page.click('#etabBar .etab[data-etab="templates"]');
  await page.waitForTimeout(1000);
  const cards = await page.evaluate(() => Array.from(document.querySelectorAll('.tpl-card')).map(c => c.getAttribute('data-tpl')));
  console.log('CARDS:', cards.join(','));

  const results = {};
  for (const id of ['shader-hero', 'rail-gallery']) {
    const sel = '.tpl-card[data-tpl="' + id + '"]';
    try {
      await page.click(sel, { timeout: 10000 });
    } catch (e) {
      console.log('CLICK-FALLBACK ' + id + ': ' + e.message.slice(0, 160));
      await page.screenshot({ path: path.join(SHOTS, 'clickfail-' + id + '.png'), fullPage: true });
      await page.click(sel, { timeout: 10000, force: true });
    }
    await page.waitForTimeout(4000);
    results[id] = await page.evaluate(async (tplId) => {
      const canvas = document.getElementById('storeCanvas');
      const hero = canvas && canvas.querySelector('.hero');
      const layer = hero && hero.querySelector('[data-dk-engine="' + tplId + '"]');
      const out = { heroExists: !!hero, heroW: hero && hero.clientWidth, heroH: hero && hero.clientHeight, layerExists: !!layer };
      if (tplId === 'shader-hero' && layer) {
        const glc = layer.querySelector('canvas');
        out.canvasAttr = glc && [glc.width, glc.height];
        if (glc) {
          try {
            const gl = glc.getContext('webgl2');
            if (gl) {
              const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
              const grab = () => {
                const buf = new Uint8Array(w * h * 4);
                gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
                const uniq = new Set();
                let sum = 0;
                for (let i = 0; i < buf.length; i += 4) { sum += buf[i] + buf[i + 1] + buf[i + 2]; if (uniq.size < 5000) uniq.add(buf[i] + ',' + buf[i + 1] + ',' + buf[i + 2]); }
                return { avg: sum / (buf.length / 12), uniq: uniq.size, buf };
              };
              const a = grab();
              await new Promise(r => setTimeout(r, 1200));
              const b = grab();
              let differ = false;
              for (let i = 0; i < a.buf.length; i += 397) { if (a.buf[i] !== b.buf[i] || a.buf[i + 1] !== b.buf[i + 1] || a.buf[i + 2] !== b.buf[i + 2]) { differ = true; break; } }
              out.pixels = { w, h, avgBrightness: +a.avg.toFixed(2), uniqueColors: a.uniq, animated: differ };
            }
          } catch (e) { out.pixels = 'READFAIL: ' + e.message; }
        }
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
    console.log(id.toUpperCase() + ':', JSON.stringify(results[id]));
    const hero = await page.$('#storeCanvas .hero');
    if (hero) await hero.screenshot({ path: path.join(SHOTS, id + '.png') });
  }
  await page.screenshot({ path: path.join(SHOTS, 'full.png') });
  console.log('JSERRORS:', errors.length ? errors.slice(0, 10).join(' | ') : 'none');
  console.log('CHECK-SUMMARY ' + JSON.stringify({ webgl2, cards: cards.length, results, errorCount: errors.length }));
  await browser.close();
})().catch(e => { console.error('FATAL', e && e.message); process.exit(1); });
