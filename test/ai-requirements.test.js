import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appRequirements, validateRequirements, resolveRequirement } from '../server/aiRequirements.js';
import { callLLM } from '../server/llm/gateway.js';
import express from 'express';
import { requirementsResponse } from '../server/aiRequirements.js';

test('manifest distinguishes image understanding from generation and leaves non-AI participation available', () => {
  const { manifest, contentHash } = appRequirements();
  assert.match(contentHash, /^[a-f0-9]{64}$/);
  assert.deepEqual(manifest.capabilities.map(c => c.operation), ['text.generate', 'image.understand', 'audio.synthesize']);
  assert.ok(manifest.capabilities.every(c => c.required === false));
  manifest.capabilities.length = 0;
  assert.equal(appRequirements().manifest.capabilities.length, 3, 'public response cannot modify cached authority');
});

test('public requirements endpoint exposes only declarations and the exact immutable content hash', async () => {
  const app = express();
  app.get('/api/ai/requirements', requirementsResponse);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/ai/requirements`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const data = await response.json();
    assert.deepEqual(data, appRequirements());
    assert.doesNotMatch(JSON.stringify(data), /apiKey|api_key|secret|password|access_token|refresh_token/);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('every actual text and photo feature resolves its declared operation, tier and output ceiling', () => {
  for (const [feature, maxTokens] of [['classify', 300], ['compose', 220], ['compose-style', 360], ['resolution-story', 200], ['help', 400], ['i18n', 4000], ['health', 5]]) {
    assert.equal(resolveRequirement({ feature, maxTokens }).operation, 'text.generate');
  }
  const vision = resolveRequirement({ feature: 'compose', image: { mediaType: 'image/jpeg' }, maxTokens: 220 });
  assert.equal(vision.operation, 'image.understand');
  assert.equal(vision.taskTier, 'medium');
});

test('unknown/unimplemented operations, incompatible features, missing declarations and oversized requests fail before network', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = () => { calls++; throw Error('network must not be used'); };
  try {
    for (const request of [{ feature: 'invented', maxTokens: 1 }, { feature: 'help', image: { mediaType: 'image/png' }, maxTokens: 1 }, { feature: 'classify', maxTokens: 4001 }, { feature: 'compose', image: { mediaType: 'video/mp4' }, maxTokens: 10 }]) {
      await assert.rejects(callLLM(request), { code: 'AI_REQUIREMENTS' });
    }
    assert.equal(calls, 0);
  } finally { globalThis.fetch = original; }
  const bad = appRequirements().manifest;
  bad.capabilities[1].operation = 'image.generate';
  assert.throws(() => validateRequirements(bad));
  for (const path of ['root', 'capability', 'constraints']) {
    const secret = appRequirements().manifest;
    (path === 'root' ? secret : path === 'capability' ? secret.capabilities[0] : secret.capabilities[0].constraints).apiKey = 'synthetic-secret';
    assert.throws(() => validateRequirements(secret), 'credential-bearing fields must never be published');
  }
  const missing = appRequirements().manifest;
  missing.capabilities = missing.capabilities.filter(c => c.id !== 'vision');
  assert.throws(() => resolveRequirement({ feature: 'compose', image: { mediaType: 'image/jpeg' }, maxTokens: 100 }, missing));
});
