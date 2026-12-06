import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import healthRouter, { liveness } from '../server/routes/health.js';

test('public liveness and shallow diagnostics never call external services; deep checks require auth', async () => {
  const app = express();
  app.get(['/health', '/healthz'], liveness);
  app.use('/api/health', healthRouter);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = (url, options) => {
    calls.push(String(url));
    assert.ok(String(url).startsWith(base + '/'), 'no external diagnostic calls');
    return originalFetch(url, options);
  };
  try {
    for (const url of ['/health', '/health?deep=1', '/healthz', '/healthz?deep=1', '/api/health']) {
      const res = await fetch(base + url);
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type'), /application\/json/);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.equal((await res.json()).ok, true);
    }
    for (const query of ['?deep=1', '?deep=0', '?deep=', '?deep=true']) {
      const res = await fetch(base + '/api/health' + query);
      assert.equal(res.status, 401);
      assert.deepEqual(await res.json(), { error: 'Sign in to do that.' });
    }
    assert.equal(calls.length, 9);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise(resolve => server.close(resolve));
  }
});
