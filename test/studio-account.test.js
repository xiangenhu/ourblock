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
  assert.match(res.body.appModels.message, /personal text and speech defaults/);
});
test('common capability panel loads live backend metadata without reading credentials', async () => {
  let options, reads = [], destroyed = 0;
  const api = {get:async path=>{
    reads.push(path);
    if(path==='/api/studio/config')return {enabled:true,origin:'https://oauth.skoonline.org'};
    if(path==='/api/auth/settings')return {account:{name:'Owner',email:'owner@example.org',role:'resident',isAdmin:true}};
    return {configured:true,linked:false,providers:[]};
  },post:async()=>({}),put:async()=>({})};
  const host = {isConnected:true};
  const binding=bindAccountLauncher(host,{api,win:{},load:async()=>({
    openGenAISetup(){},
    mountAccountLauncher(h,opts){assert.equal(h,host);options=opts;return {destroy(){destroyed++;}};}
  })});
  await flush();assert.deepEqual(reads,['/api/studio/config']);
  assert.equal(options.capacityOnly,true);assert.equal(typeof options.appModels.load,'function');assert.equal(typeof options.genai.saveCapacities,'function');assert.equal(typeof options.smtp.load,'function');assert.deepEqual(options.genai.capabilities,['text','speech']);
  assert.equal(options.launcher,false);
  assert.match((await options.account.load()).message,/Owner.*owner@example.org.*Admin/);
  assert.deepEqual(await options.genai.load(),{configured:true,linked:false,providers:[]});
  binding.destroy();binding.destroy();assert.equal(destroyed,1);
});
test('legacy session connects through allowlisted Google login before AI setup',async()=>{
  let options, destination;
  const binding=bindAccountLauncher({isConnected:true},{win:{location:{assign:url=>destination=url}},
    api:{get:async()=>({enabled:true,origin:'https://oauth.skoonline.org'}),post:async()=>({loginUrl:'/api/auth/google/start'})},
    load:async()=>({mountAccountLauncher(h,opts){options=opts;return {destroy(){}};},openGenAISetup(){throw Error('must not launch AI setup before modern login');}})
  });
  await flush();await options.genai.connect();assert.equal(destination,'/api/auth/google/start');binding.destroy();
});
test('new session uses central secure setup handoff and real selection/disconnect endpoints',async()=>{
  let options, opened;const calls=[],handoff={action:'https://oauth.skoonline.org/genai/services/sso/consume',ticket:'test-ticket'};
  const api={get:async()=>({enabled:true,origin:'https://oauth.skoonline.org'}),post:async(path,body)=>{calls.push({path,body});return {handoff};},put:async(path,body)=>{calls.push({path,body});return {ok:true};}};
  const binding=bindAccountLauncher({isConnected:true},{api,win:{},load:async()=>({
    mountAccountLauncher(h,opts){options=opts;return {destroy(){}};},openGenAISetup:async args=>opened=args
  })});
  const container={synthetic:true},signal=new AbortController().signal,onReady=()=>{};await flush();await options.genai.connect({container,signal,onReady});assert.equal(opened.handoff,handoff);assert.equal(opened.container,container);assert.equal(opened.signal,signal);assert.equal(opened.onReady,onReady);
  assert.equal(opened.gatewayOrigin,'https://oauth.skoonline.org');
  const document={schemaVersion:'2.0.0',capacities:{text:{},speech:{}}};
  await options.genai.saveCapacities(document,{capabilities:['speech']});assert.equal(calls.at(-1).path,'/api/studio/ai/capacities/intent/speech');assert.equal(calls.at(-1).body,document);
  await options.genai.saveCapacities(document,{capabilities:[]});assert.equal(calls.at(-1).path,'/api/studio/ai/capacities/intent/none');
  await options.genai.saveCapacities(document);assert.equal(calls.at(-1).path,'/api/studio/ai/capacities');calls.splice(1);
  await options.genai.select('chosen','text');await options.genai.disconnect();
  assert.deepEqual(calls.map(c=>c.path),['/api/studio/ai/link','/api/studio/ai/selection','/api/studio/ai/disconnect']);
  assert.deepEqual(calls[1].body,{connection:'chosen',capability:'text'});binding.destroy();
});
test('leaving workspace cancels late SDK load and late sign-in navigation',async()=>{
  let resolve,mounts=0;
  const pending=bindAccountLauncher({isConnected:true},{api:{get:async()=>({enabled:true})},win:{},load:()=>new Promise(r=>resolve=r)});
  pending.destroy();resolve({mountAccountLauncher(){mounts++;},openGenAISetup(){}});await flush();assert.equal(mounts,0);
  let options,finish,navigations=0;
  const binding=bindAccountLauncher({isConnected:true},{win:{location:{assign(){navigations++;}}},
    api:{get:async()=>({enabled:true,origin:'https://oauth.skoonline.org'}),post:()=>new Promise(r=>finish=r)},
    load:async()=>({mountAccountLauncher(h,o){options=o;return {destroy(){}};},openGenAISetup(){}})
  });
  await flush();const connecting=options.genai.connect();binding.destroy();finish({loginUrl:'/api/auth/google/start'});await connecting;
  assert.equal(navigations,0);
});
test('SDK failure reports unavailable without creating another Profile launcher',async()=>{
  let ready='pending';
  const host={isConnected:true,replaceChildren(){throw Error('No duplicate launcher may be rendered');}};
  const binding=bindAccountLauncher(host,{api:{get:async()=>({enabled:false})},win:{},onReady:value=>{ready=value;},load:async()=>{throw Error('offline');}});
  await flush();assert.equal(ready,null);binding.destroy();
});
