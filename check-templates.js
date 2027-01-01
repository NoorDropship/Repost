#!/usr/bin/env node
/* r127d runtime check: load the editor in headless Chromium, click each template card,
   verify the REAL engines actually render (WebGL pixels / rail images), save screenshots. */
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://127.0.0.1:8077';
const SHOTS = path.join(__dirname, 'template-check-shots');
fs.mkdirSync(SHOTS, { recursive: true });

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text().slice(0, 240)); });

  await page.goto(BASE + '/builder/editor.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(2500);
  const webgl2 = await page.evaluate(() => { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); });
  console.log('WEBGL2 available:', webgl2);

  await page.click('#etabBar .etab[data-etab="templates"]');
  await page.waitForTimeout(1000);
  const cards = await page.evaluate(() => Array.from(document.querySelectorAll('.tpl-card')).map(c => c.getAttribute('data-tpl')));
  console.log('CARDS:', cards.join(','));

  const results = {};
  for (const id of ['shader-hero', 'rail-gallery']) {
    await page.click('.tpl-card[data-tpl="' + id + '"]');
    await page.waitForTimeout(3000);
    results[id] = await page.evaluate((tplId) => {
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
              const buf = new Uint8Array(w * h * 4);
              gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
              const uniq = new Set();
              let sum = 0;
              for (let i = 0; i < buf.length; i += 4) { sum += buf[i] + buf[i + 1] + buf[i + 2]; if (uniq.size < 5000) uniq.add(buf[i] + ',' + buf[i + 1] + ',' + buf[i + 2]); }
              out.pixels = { w, h, avgBrightness: +(sum / (buf.length / 12)).toFixed(2), uniqueColors: uniq.size };
            }
          } catch (e) { out.pixels = 'READFAIL: ' + e.message; }
        }
      }
      if (tplId === 'rail-gallery' && layer) {
        const imgs = Array.from(layer.querySelectorAll('img'));
        out.railImgs = imgs.length;
        out.railImgsLoaded = imgs.filter(i => i.complete && i.naturalWidth > 0).length;
        out.railSlots = layer.querySelectorAll('[data-rail-stage] button').length;
        out.railStageH = layer.querySelector('[data-rail-stage]') && layer.querySelector('[data-rail-stage]').style.height;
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
