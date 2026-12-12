/**
 * lib/browser.js — one Playwright browser shared by all supplier sessions.
 * Each supplier gets its own persistent profile folder (bot/.sessions/<id>)
 * so your login survives restarts: log in once with `npm run login:<supplier>`,
 * and after that the bot reuses the session without asking again.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;

function sessionDir(supplierId) {
  const dir = path.join(ROOT, '..', '.sessions', supplierId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function shotsDir() {
  const dir = path.join(ROOT, '..', 'shots');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function launch(supplierId, { headless = true } = {}) {
  return chromium.launchPersistentContext(sessionDir(supplierId), {
    headless,
    viewport: { width: 1280, height: 900 },
    locale: 'en-US',
    timezoneId: 'Asia/Dhaka'
  });
}

async function shot(page, name) {
  try {
    const file = path.join(shotsDir(), `${Date.now()}-${name}.png`);
    await page.screenshot({ path: file, fullPage: false });
    return file;
  } catch (_) { return null; }
}

module.exports = { launch, shot, sessionDir };
