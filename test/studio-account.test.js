import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAccountSettings } from '../server/accountSettings.js';
import { bindAccountLauncher } from '../public/js/studio-account.js';
const flush = () => new Promise(resolve => setImmediate(resolve));
function response() {
  return { statusCode: 200, status(n) { this.statusCode = n; return this; }, set(name, value) { this.header = [name, value]; return this; }, json(body) { this.body = body; return this; } };
}
test('anonymous settings requests are rejected before profile or model reads', async () => {
  let reads = 0;
  const handler = createAccountSettings({ getUser: async () => { reads++; }, modelStatus: () => { reads++; }, isAdmin: () => false });
  const res = response(); await handler({}, res, error => { throw error; });
  assert.equal(res.statusCode, 401); assert.equal(reads, 0);
});
test('deleted users fail closed and errors propagate rather than leaking model credentials', async () => {
  const res = response();
  await createAccountSettings({ getUser: async () => null })({ userId: 10 }, res, error => { throw error; });
  assert.equal(res.statusCode, 401);
  let failure;
  await createAccountSettings({ getUser: async () => { throw Error('storage unavailable'); } })({userId:10}, response(), error => { failure = error; });
  assert.equal(failure.message, 'storage unavailable');
});
test('signed-in account panel exposes only own profile and non-secret model metadata', async () => {
  let requested;
  const handler = createAccountSettings({
    getUser: async id => { requested = id; return { id, name: 'Owner', email: 'owner@example.org', role: 'resident', passwordHash: 'sensitive', gatewayToken: 'private' }; },
    isAdmin: email => email === 'owner@example.org',
    modelStatus: () => ({ configured: true, vendor: 'openai', model: 'chosen-model', apiKey: 'never-expose' })
  });
  const res = response(); await handler({userId:10}, res, error => { throw error; });
  assert.equal(requested, 10); assert.equal(res.body.account.isAdmin, true);
  assert.equal(res.body.appModels.current, 'openai:chosen-model');
  assert.equal(res.body.appModels.models[0].locked, true);
  assert.equal(res.header[1], 'private, no-store');
  assert.doesNotMatch(JSON.stringify(res.body), /sensitive|private|never-expose|apiKey|passwordHash/);
});
test('missing app AI configuration is reported truthfully without selectable models', async () => {
  const res = response();
  await createAccountSettings({ getUser: async () => ({id:1,email:'a@b.org'}), isAdmin: () => false, modelStatus: () => ({configured:false}) })({userId:1},res,error=>{throw error;});
  assert.deepEqual(res.body.appModels.models, []); assert.equal(res.body.appModels.current, null);
  assert.match(res.body.appModels.message, /Personal AI connections are not configured/);
});
test('common launcher loads authenticated account and real model metadata only when used', async () => {
  let options, reads = 0, destroyed = 0;
  const host = {isConnected:true};
  const binding = bindAccountLauncher(host, { request: async () => {
    reads++; return {account:{name:'Owner',email:'owner@example.org',role:'resident',isAdmin:true},appModels:{models:[],current:null},personalAI:{configured:false,linked:false,providers:[]}};
  }, load: async () => ({ mountAccountLauncher(h, opts) { assert.equal(h, host); options = opts; return {destroy(){destroyed++;}}; } }) });
  await flush(); assert.equal(reads, 0); assert.equal(options.showOverallSetup, false);
  assert.equal(options.capacityOnly, true);
  assert.equal(options.appModels, undefined);
  assert.equal(options.genai.connect, undefined);
  assert.match((await options.account.load()).message, /Owner.*owner@example.org.*Admin/);
  assert.deepEqual(await options.genai.load(), {configured:false,linked:false,providers:[]});
  binding.destroy(); binding.destroy(); assert.equal(destroyed, 1);
});
test('leaving the workspace cancels a pending SDK import', async () => {
  let resolve, mounts = 0;
  const binding = bindAccountLauncher({isConnected:true}, {load:()=>new Promise(r=>resolve=r)});
  binding.destroy(); resolve({mountAccountLauncher(){mounts++;}}); await flush();
  assert.equal(mounts, 0);
});
test('SDK failure leaves an explicit retry control; retry mounts the real shared dialog', async () => {
  let attempts = 0, mounted = 0, retry;
  const host = {isConnected:true, ownerDocument:{createElement(){return {}; }}, replaceChildren(node){retry=node;}};
  const binding = bindAccountLauncher(host,{request:async()=>({}),load:async()=>{
    if (++attempts === 1) throw Error('offline');
    return {mountAccountLauncher(){mounted++;return {destroy(){}};}};
  }});
  await flush(); assert.equal(retry.textContent, 'Profile & AI — Retry');
  retry.onclick(); await flush(); assert.equal(mounted,1); binding.destroy();
});
