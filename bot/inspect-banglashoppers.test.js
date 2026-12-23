const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { validateProductUrl, shouldBlockRequest, challengeFromText } = require('./inspect-banglashoppers');

test('accepts only HTTPS BanglaShoppers product URLs', () => {
  assert.equal(validateProductUrl('https://www.banglashoppers.com/product/test'), 'https://www.banglashoppers.com/product/test');
  assert.throws(() => validateProductUrl('http://www.banglashoppers.com/product/test'));
  assert.throws(() => validateProductUrl('https://example.com/product/test'));
  assert.throws(() => validateProductUrl(''));
});

test('blocks non-GET requests and checkout form payloads', () => {
  assert.equal(shouldBlockRequest({ method: 'GET', url: 'https://www.banglashoppers.com/product/test' }), false);
  assert.equal(shouldBlockRequest({ method: 'POST', url: 'https://www.banglashoppers.com/cart' }), true);
  assert.equal(shouldBlockRequest({ method: 'POST', url: 'https://www.banglashoppers.com/api', postData: 'agreeTerms=true' }), true);
  assert.equal(shouldBlockRequest({ method: 'GET', url: 'https://www.banglashoppers.com/checkout/submit' }), true);
});

test('detects challenges without matching ordinary product text', () => {
  assert.equal(challengeFromText('Just a moment...'), 'Cloudflare or human-verification page');
  assert.equal(challengeFromText('Add to Cart', 'https://www.banglashoppers.com/product/test'), null);
  assert.equal(challengeFromText('', 'https://www.banglashoppers.com/__cf_chl'), 'Cloudflare challenge URL');
});

test('inspection script contains no browser actions that could submit an order', () => {
  const source = fs.readFileSync(path.join(__dirname, 'inspect-banglashoppers.js'), 'utf8');
  assert.doesNotMatch(source, /\.(click|fill|press|selectOption|check|uncheck)\s*\(/);
});
