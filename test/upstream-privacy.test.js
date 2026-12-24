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

test('Activity LRS errors retain status without upstream content; activity actors stay scoped to the session', async () => {
  const originalFetch = globalThis.fetch, originalLrs = { ...config.lrs }, originalSend = xapi.sendStatement;
  const keys=['USE_SYSTEM_LRS','SKO_CLIENT_ID','SKO_CLIENT_SECRET'];const oldEnv=Object.fromEntries(keys.map(key=>[key,process.env[key]]));Object.assign(process.env,{USE_SYSTEM_LRS:'true',SKO_CLIENT_ID:'ourblock',SKO_CLIENT_SECRET:'synthetic-studio-secret'});
  Object.assign(config.lrs, { endpoint: 'https://lrs.example/xapi', username: 'synthetic-user', password: 'synthetic-password' });
  try {
    let calls=0;globalThis.fetch = async (url,options) => { calls++;assert.match(String(url),/^https:\/\/oauth\.skoonline\.org\/genai\/services\/activity\/ourblock\/statements\?statementId=/);assert.equal(options.method,'PUT');return { ok:false,status:403,text(){throw Error('private LRS response must not be consumed');} }; };
    await assert.rejects(xapi.sendStatement({}), /LRS request failed \(403\)/);assert.equal(calls,1);
    let statement;
    xapi.sendStatement = async value => { statement = value; return ['fixture-receipt']; };
    await events.viewedPost({ id: 42, name: 'Private Name Fixture', email: 'private@example.test' }, { id: 17, title: 'Public observation' });
    // Signed-in activity uses the server-resolved identity (studio-lrs.test.cjs).
    // This is the activity stream, not automatic BUG diagnostics.
    assert.deepEqual(statement.actor, {objectType:'Agent',name:'Private Name Fixture',mbox:'mailto:private@example.test'});
    const {actor,...activity}=statement;
    assert.doesNotMatch(JSON.stringify(activity), /Private Name Fixture|private@example.test|synthetic-password/);
    await events.viewedPost({id:43}, {id:17,title:'Public observation',name:'Other Person',email:'other@example.test'});
    assert.equal(statement.actor.account.name,'43');
    assert.doesNotMatch(JSON.stringify(statement), /Other Person|other@example.test|synthetic-password/);
  } finally { Object.assign(config.lrs, originalLrs); globalThis.fetch = originalFetch; xapi.sendStatement = originalSend; for(const key of keys){if(oldEnv[key]===undefined)delete process.env[key];else process.env[key]=oldEnv[key];} }
});
