import { test } from 'node:test';
import assert from 'node:assert/strict';
import config from '../server/config.js';
import { callLLM } from '../server/llm/gateway.js';
import { createStudioService } from '../server/studioCore.js';
import xapi from '../server/xapi/client.js';
import events from '../server/xapi/events.js';
import express from 'express';
import ttsRoutes from '../server/routes/tts.js';
import store from '../server/store/gcs.js';

test('all native provider failures omit raw response bodies and transport error text', async () => {
  const originalFetch = globalThis.fetch, original = structuredClone(config.llm);
  try {
    for (const vendor of ['openai', 'anthropic', 'gemini']) {
      config.llm.vendor = vendor;
      config.llm.vendors[vendor].apiKey = 'synthetic-key';
      globalThis.fetch = async () => ({ ok: false, status: 401, text() { throw Error('raw upstream body must never be consumed'); } });
      await assert.rejects(callLLM({ feature: 'help', maxTokens: 10, user: 'Synthetic' }), error => error.code === 'AI_UPSTREAM' && /HTTP 401/.test(error.message));
      globalThis.fetch = async () => { throw Error('private-url?key=synthetic-sensitive'); };
      await assert.rejects(callLLM({ feature: 'help', maxTokens: 10, user: 'Synthetic' }), error => error.code === 'AI_UPSTREAM' && !/private-url|synthetic-sensitive/.test(error.message));
    }
  } finally { Object.assign(config.llm, original); globalThis.fetch = originalFetch; }
});

test('Studio proxy errors do not parse or expose credential-bearing upstream JSON', async () => {
  const service = createStudioService({ storage: {}, config: { sko: { enabled: true, origin: 'https://oauth.skoonline.org', clientId: 'fixture', clientSecret: 'synthetic-secret' } },
    fetchImpl: async () => ({ ok: false, status: 503, json() { throw Error('upstream error JSON must not be consumed'); } }) });
  await assert.rejects(service.proxy('/v1/connections'), error => error.code === 'AI_PROXY' && error.status === 503 && !/synthetic-secret/.test(error.message));
});

test('speech HTTP responses omit provider error bodies and transport secrets', async () => {
  const originalFetch = globalThis.fetch, originalKey = config.llm.vendors.openai.apiKey, originalRead = store.getBuffer;
  config.llm.vendors.openai.apiKey = 'synthetic-key';
  store.getBuffer = async () => null;
  const app = express(); app.use(express.json()); app.use('/api', ttsRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let transportFailure = false;
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith(base + '/')) return originalFetch(url, options);
    if (transportFailure) throw Error('synthetic-sensitive-provider-secret');
    return { ok: false, status: 401, text() { throw Error('must not read private upstream response'); } };
  };
  try {
    for (const status of [502, 500]) {
      const response = await fetch(base + '/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'Synthetic help answer', lang: 'en' }) });
      assert.equal(response.status, status);
      const body = await response.text();
      assert.match(body, /temporarily unavailable/);
      assert.doesNotMatch(body, /detail|synthetic-sensitive|synthetic-key|upstream response/);
      transportFailure = true;
    }
  } finally {
    globalThis.fetch = originalFetch; config.llm.vendors.openai.apiKey = originalKey; store.getBuffer = originalRead;
    await new Promise(resolve => server.close(resolve));
  }
});

// Writes use Studio Activity. The legacy config.lrs credentials are read-only.
function mockStudioActivity(t, transport) {
  const originalEnv = process.env;
  t.after(() => { process.env = originalEnv; });
  t.mock.method(globalThis, 'fetch', transport);
  process.env = { USE_SYSTEM_LRS: 'true', SKO_CLIENT_ID: 'fixture', SKO_CLIENT_SECRET: 'synthetic-password' };
}

test('Studio Activity exposes only the LRS status and discards the response unread', async t => {
  const read = t.mock.fn(async () => 'sensitive upstream content');
  const cancel = t.mock.fn(async () => {});
  mockStudioActivity(t, async () => ({ status: 403, text: read, json: read, body: { cancel } }));
  await assert.rejects(xapi.sendStatement({}), { message: 'LRS request failed (403)' });
  assert.equal(read.mock.callCount(), 0);
  assert.equal(cancel.mock.callCount(), 1);
});

test('only the signed-in Studio actor carries identity and paused delivery sends nothing', async t => {
  const statements = [];
  mockStudioActivity(t, async (url, options) => {
    statements.push({ url, statement: JSON.parse(options.body) });
    return { status: 204 };
  });
  const user = { id: 42, name: 'Private Name Fixture', email: 'private@example.test' };
  const post = { id: 17, title: 'Public observation' };
  await events.viewedPost(user, post);
  await events.viewedPost({ ...user, email: 'private-invalid-email' }, post);
  await events.viewedPost({ ...user, id: undefined }, post);
  process.env.USE_SYSTEM_LRS = 'false';
  await events.viewedPost(user, post);
  assert.equal(statements.length, 3);
  for (const { url, statement } of statements) {
    assert.equal(url, 'https://oauth.skoonline.org/genai/services/activity/ourblock/statements?statementId=' + statement.id);
    assert.doesNotMatch(JSON.stringify(statement), /synthetic-password/);
  }
  const { actor, ...rest } = statements[0].statement;
  assert.deepEqual(actor, { objectType: 'Agent', name: user.name, mbox: 'mailto:' + user.email });
  assert.equal(statements[1].statement.actor.account.name, '42');
  assert.equal(statements[2].statement.actor.account.name, 'anonymous');
  assert.doesNotMatch(JSON.stringify([rest, ...statements.slice(1)]), /Private Name Fixture|private@example\.test|private-invalid-email/);
});
