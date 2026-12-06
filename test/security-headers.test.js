import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSecurityHeaders } from '../server/securityHeaders.js';

test('showcase framing allows only verified exact Studio origins; private routes deny even with spoofed headers', () => {
  const fixture = ['https://allowed.example'];
  const middleware = createSecurityHeaders(fixture);
  const headers = path => {
    const result = {};
    middleware({ path, headers: { origin: fixture[0], referer: fixture[0] } }, { set(key, value) {
      if (typeof key === 'string') result[key] = value; else Object.assign(result, key);
    } }, () => {});
    return result;
  };
  for (const path of ['/factsheet.html', '/teasers/about.html']) {
    const h = headers(path);
    assert.match(h['Content-Security-Policy'], /frame-ancestors 'self' https:\/\/allowed\.example$/);
    assert.match(h['Content-Security-Policy'], /default-src 'none'/);
    assert.match(h['Content-Security-Policy'], /connect-src 'self'/);
    assert.equal(h['X-Frame-Options'], undefined);
  }
  for (const path of ['/', '/index.html', '/api/studio/ai/settings', '/factsheet.html/extra', '/teasers/other.html']) {
    assert.equal(headers(path)['X-Frame-Options'], 'DENY');
    assert.match(headers(path)['Content-Security-Policy'], /frame-ancestors 'none'/);
  }
  assert.equal(headers('/api/ai/callback')['X-Frame-Options'], 'SAMEORIGIN');
  assert.equal(headers('/')['X-Content-Type-Options'], 'nosniff');
});

test('preview registry rejects wildcards, credentials, paths, duplicates and non-HTTPS origins', () => {
  for (const origins of [[], ['*'], ['https://*.example'], ['http://example.test'], ['https://user:pass@example.test'], ['https://example.test/path'], ['https://example.test', 'https://example.test']]) {
    assert.throws(() => createSecurityHeaders(origins));
  }
  const registry = JSON.parse(readFileSync(new URL('../server/studio-preview-origins.json', import.meta.url)));
  assert.doesNotThrow(() => createSecurityHeaders(registry.origins));
  assert.ok(registry.origins.includes('https://ourblock.xiangenhu.info'));
});
