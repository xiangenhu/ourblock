import {test} from 'node:test';import assert from 'node:assert/strict';import {createStudioService} from '../server/studioCore.js';
function fixture(){const data=new Map(),calls=[],key=p=>p.join('/');let onCapacityPut=null;let guestVision=false,active=true,smtpMismatch=false,mediaUncertain=false,opState='uncertain';let document={schemaVersion:'2.0.0',revision:1,connections:[{id:'legacy-image',capability:'image',model:'unchanged-image'}],capacities:{image:{connectionIds:['legacy-image'],defaultConnectionId:'legacy-image',fallbackConnectionIds:[],fallbackMode:'manual'},text:{primary:'text-current'},speech:{primary:'voice-current'}}};const user={id:10,email:'owner@example.invalid',role:'resident'};
 const storage={async getJson(p){return structuredClone(data.get(key(p))||null);},async putJson(p,v){data.set(key(p),structuredClone(v));},async createJson(p,v){if(data.has(key(p)))throw Error('exists');data.set(key(p),structuredClone(v));},async updateJson(p,fn){const v=fn(structuredClone(data.get(key(p))||null));assert.ok(!v?.then,'Storage mutation must be synchronous');data.set(key(p),structuredClone(v));return structuredClone(v);}};
 const config={appUrl:'https://ourblock.xiangenhu.info',sko:{enabled:true,origin:'https://oauth.skoonline.org',clientId:'ourblock',clientSecret:'synthetic-app-secret',encryptionKey:'12'.repeat(32),smtpEnabled:true}};
 const service=createStudioService({config,storage,resolveSession:async session=>active&&session==='original-session'?user:null,fetchImpl:async(url,options)=>{const body=options.body?JSON.parse(options.body):null;calls.push({url,body,options});const path=new URL(url).pathname;
  if(path.endsWith('/v1/connections'))return Response.json({connections:[{id:'text-current',model:'private-text',capability:'text'},{id:'voice-current',model:'private-voice',capability:'speech',settings:{format:'mp3'}}],defaults:{text:'text-stale',speech:'voice-current'},routing:{text:{primary:'text-current'},speech:{primary:'voice-current'}},capacityConfiguration:document});
  if(path.endsWith('/v2/capacities')){if(onCapacityPut)await onCapacityPut();document=body;return Response.json({ok:true});}
  if(path.endsWith('/v1/chat/completions'))return Response.json({content:Array.isArray(body.messages[1].content)?'Personal image understanding':'Personal text',usage:{inputTokens:3,outputTokens:2}});
  if(path.endsWith('/services/guest/status'))return Response.json({available:true,maxTokens:500,capabilities:{text:{available:true},speech:{available:true}},imageUnderstanding:{available:guestVision,reason:guestVision?null:'guest_vision_accounting_unsupported'},allowance:{limit:200000,used:0,remaining:200000,resets:false}});
  if(path.endsWith('/services/guest/execute'))return Response.json(body.capability==='speech'?{output:{audio:Buffer.from('guest-speech').toString('base64'),format:'mp3'},model:'guest-voice'}:{content:'Central guest text',model:'guest-text'});
  if(path.endsWith('/v1/execute')){assert.equal(options.headers.Authorization,'Bearer private-access');assert.match(body.requestId,/^\d{4}-\d{2}_[A-Za-z0-9-]{36}$/);assert.ok([...data.values()].some(v=>v.requestId===body.requestId&&v.state==='pending'),'Request intent must precede dispatch');if(mediaUncertain)throw Error('synthetic interrupted response');return Response.json({state:'completed',output:{audio:Buffer.from('private-voice').toString('base64'),format:'mp3'},model:'private-voice'});}
  if(path.includes('/v1/operations/'))return Response.json({state:opState});
  if(path.endsWith('/services/smtp/send'))return Response.json({success:true,requestId:smtpMismatch?'wrong-receipt':body.requestId});
  if(path.endsWith('/services/sso/start'))return Response.json({action:config.sko.origin+'/genai/services/sso/consume',ticket:'t'.repeat(43),bootstrap:{url:config.sko.origin+'/genai/connect?embed=1',channel:'c'.repeat(43)}});
  if(path.endsWith('/oauth/token'))return Response.json({access_token:'private-access',refresh_token:'private-refresh',expires_in:900});
  throw Error('Unexpected mock path '+path);
 }});
 return {data,calls,storage,service,user,onCapacityPut:fn=>{onCapacityPut=fn;},setGuestVision:v=>{guestVision=v;},setActive:v=>{active=v;},setMismatch:v=>{smtpMismatch=v;},setMediaUncertain:v=>{mediaUncertain=v;},setOperationState:v=>{opState=v;},actor:{kind:'personal',id:'10',session:'original-session'}};
}
const tokens={access_token:'private-access',refresh_token:'private-refresh',expires_in:900};
test('full v2 text/speech save and readback preserve actual routing, personal vision input and owner authority',async()=>{const f=fixture();await f.service.saveGrant('10',tokens);const profile=await f.service.settings('10');assert.equal(profile.selectedProviderId,'text-current');assert.equal(profile.providers[1].capability,'speech');assert.ok(f.calls.at(-1).url.endsWith('?configuration_version=2'));const saved={...profile.capacityConfiguration,capacities:{...profile.capacityConfiguration.capacities,text:{primary:'text-current',fallbacks:[]},speech:{primary:'voice-current',fallbacks:[]}}};await f.service.capacities('10',saved);assert.deepEqual((await f.service.settings('10')).capacityConfiguration,saved);
 const image={mediaType:'image/png',base64:Buffer.from('synthetic-image').toString('base64')};const answer=await f.service.aiContext.run(f.actor,()=>f.service.personalCompletion({system:'Synthetic',user:'Describe',image,maxTokens:360}));assert.equal(answer.text,'Personal image understanding');const call=f.calls.at(-1);assert.equal(call.body.connection,'text-current');assert.deepEqual(call.body.messages[1].content,[{type:'text',text:'Describe'},{type:'image_url',image_url:{url:'data:image/png;base64,'+image.base64}}]);assert.doesNotMatch(JSON.stringify(profile),/private-access|private-refresh|synthetic-app-secret/);
 f.setActive(false);const before=f.calls.length;await assert.rejects(f.service.aiContext.run(f.actor,()=>f.service.personalCompletion({user:'private'})),{code:'STUDIO_REQUIRED'});assert.equal(f.calls.length,before);
});
test('guest text and speech use central allowance; guest images and private grants never receive an app-key fallback',async()=>{const f=fixture(),actor={kind:'guest',guestId:'synthetic-browser-device-0001'};const text=await f.service.aiContext.run(actor,()=>f.service.personalCompletion({user:'Public help',maxTokens:2000}));assert.equal(text.text,'Central guest text');assert.equal(f.calls.at(-1).body.maxTokens,500);assert.equal(f.calls.at(-1).body.guestId,actor.guestId);const before=f.calls.filter(c=>c.url.endsWith('/services/guest/execute')).length;await assert.rejects(f.service.aiContext.run(actor,()=>f.service.personalCompletion({user:'Photo',image:{mediaType:'image/png',base64:'YWJj'},maxTokens:360})),{code:'GUEST_VISION_UNAVAILABLE'});assert.equal(f.calls.filter(c=>c.url.endsWith('/services/guest/execute')).length,before);f.setGuestVision(true);const image={mediaType:'image/png',base64:'YWJj'};const vision=await f.service.aiContext.run(actor,()=>f.service.personalCompletion({user:'Photo',image,maxTokens:360}));assert.equal(vision.text,'Central guest text');assert.equal(f.calls.at(-1).body.capability,'text');assert.deepEqual(f.calls.at(-1).body.messages[1].content,[{type:'text',text:'Photo'},{type:'image_url',image_url:{url:'data:image/png;base64,YWJj'}}]);const audio=await f.service.aiContext.run(actor,()=>f.service.speech('Public words'));assert.equal(audio.audio.toString(),'guest-speech');assert.equal(f.calls.at(-1).body.capability,'speech');assert.ok(!f.calls.some(c=>c.url.includes('/v1/chat/completions')));});
test('personal speech persists intent and uncertain outcomes require own operation inspection before a new attempt',async()=>{const f=fixture();await f.service.saveGrant('10',tokens);const result=await f.service.aiContext.run(f.actor,()=>f.service.speech('Synthetic words'));assert.equal(result.audio.toString(),'private-voice');assert.equal(f.calls.at(-1).body.connection,'voice-current');f.setMediaUncertain(true);await assert.rejects(f.service.aiContext.run(f.actor,()=>f.service.speech('Different synthetic words')),{code:'AI_UNCERTAIN'});const call=f.calls.filter(c=>c.url.endsWith('/v1/execute')).at(-1),executions=f.calls.filter(c=>c.url.endsWith('/v1/execute')).length;await assert.rejects(f.service.aiContext.run(f.actor,()=>f.service.speech('Different synthetic words')),{code:'AI_UNCERTAIN'});assert.equal(f.calls.filter(c=>c.url.endsWith('/v1/execute')).length,executions);await assert.rejects(f.service.inspectOperation('another-owner',call.body.requestId));f.setOperationState('failed');assert.equal((await f.service.inspectOperation('10',call.body.requestId)).state,'failed');f.setMediaUncertain(false);assert.equal((await f.service.aiContext.run(f.actor,()=>f.service.speech('Different synthetic words'))).audio.toString(),'private-voice');});
test('SMTP is self-only, receipt-matched, encrypted and idempotent across successful and uncertain retries',async()=>{const f=fixture();await f.service.saveReceipt('original-session','10','synthetic-receipt',300);assert.equal(f.service.smtpStatus(f.user).deliveryVerified,false);assert.equal(f.calls.length,0);const requestId='smtp-synthetic-stable-request-001';await f.service.smtpTest(f.user,'original-session',requestId);const mail=f.calls.at(-1);assert.equal(mail.url,'https://oauth.skoonline.org/genai/services/smtp/send');assert.equal(mail.body.to,f.user.email);assert.equal(mail.options.headers.Authorization,'Basic '+Buffer.from('ourblock:synthetic-app-secret').toString('base64'));assert.equal((await f.service.smtpTest(f.user,'original-session',requestId)).duplicate,true);assert.equal(f.calls.filter(c=>c.url.endsWith('/smtp/send')).length,1);const secondId='smtp-synthetic-stable-request-003';await assert.rejects(f.service.smtpTest(f.user,'original-session',secondId),e=>e.status===429);await f.storage.putJson(['sko','smtp-limit',f.service.hash('10')+'.json'],{next:0});await f.service.smtpTest(f.user,'original-session',secondId);assert.equal(f.calls.filter(c=>c.url.endsWith('/smtp/send')).length,2);await assert.rejects(f.service.smtpTest({...f.user,id:11},'original-session','smtp-synthetic-stable-request-002'));assert.ok(!JSON.stringify([...f.data.values()].filter(v=>v.sealed)).includes(f.user.email));
 const g=fixture();await g.service.saveReceipt('original-session','10','synthetic-receipt',300);g.setMismatch(true);await assert.rejects(g.service.smtpTest(g.user,'original-session',requestId),/matching receipt/);g.setMismatch(false);await assert.rejects(g.service.smtpTest(g.user,'original-session',requestId),{code:'SMTP_UNCERTAIN'});assert.equal(g.calls.filter(c=>c.url.endsWith('/smtp/send')).length,1);
});
test('disconnecting during first or existing embedded setup cannot resurrect private grants',async()=>{for(const prior of [false,true]){const f=fixture();if(prior)await f.service.saveGrant('10',tokens);await f.service.saveReceipt('original-session','10','synthetic-receipt',300);const nonce='n'.repeat(43);await f.service.handoff(f.user,'original-session',nonce);const start=f.calls.at(-1);assert.deepEqual(start.body.intended_uses,['text','speech']);await f.service.disconnect('10');await assert.rejects(f.service.completeAI(start.body.state,nonce,'synthetic-code',async()=>f.user),/authorization changed/);assert.equal((await f.service.settings('10')).linked,false);}});

import {test as capacityTest} from 'node:test';
import capacityAssert from 'node:assert/strict';
import {preserveExtraCapacities} from '../server/capacity-preservation.mjs';

function legacyCapacityFixture() {
 const current={schemaVersion:'2.0.0',revision:7,scope:{kind:'application',appId:'synthetic-owned-app'},connections:[{id:'old-text',capability:'text',model:'old'},{id:'new-text',capability:'text',model:'new'},{id:'legacy-image',capability:'image',model:'retained'},{id:'unused-image',capability:'image',model:'retained-unused'}],capacities:{text:{connectionIds:['old-text','new-text'],defaultConnectionId:'old-text',fallbackConnectionIds:['new-text'],fallbackMode:'manual'},image:{connectionIds:['legacy-image'],defaultConnectionId:'legacy-image',fallbackConnectionIds:[],fallbackMode:'manual'}}};
 const proposed=structuredClone(current);proposed.capacities.text.defaultConnectionId='new-text';proposed.capacities.text.fallbackConnectionIds=['old-text'];proposed.connections.reverse();
 return {current,proposed};
}
capacityTest('full SDK v2 save edits declared text while retaining unchanged legacy image capacity and inventory',()=>{
 const {current,proposed}=legacyCapacityFixture();const snapshot=structuredClone(current);
 capacityAssert.equal(preserveExtraCapacities(proposed,current,["text","speech"]),proposed);
 capacityAssert.deepEqual(current,snapshot);capacityAssert.deepEqual(proposed.capacities.image,current.capacities.image);
 capacityAssert.equal(proposed.capacities.text.defaultConnectionId,'new-text');
});
capacityTest('undeclared capacity edits, additions and removals are rejected against fresh authority',()=>{
 for(const mutation of ['edit','remove','add']){const {current,proposed}=legacyCapacityFixture();
 if(mutation==='edit')proposed.capacities.image.defaultConnectionId=null;
 if(mutation==='remove')delete proposed.capacities.image;
 if(mutation==='add')proposed.capacities.video=null;
 capacityAssert.throws(()=>preserveExtraCapacities(proposed,current,["text","speech"]),error=>error.status===403);}
});
capacityTest('legacy connection inventory cannot be edited, removed, relabeled or expanded',()=>{
 for(const mutation of ['edit','remove','relabel','add']){const {current,proposed}=legacyCapacityFixture();
 const connection=proposed.connections.find(c=>c.id==='unused-image');
 if(mutation==='edit')connection.model='changed';
 if(mutation==='remove')proposed.connections=proposed.connections.filter(c=>c!==connection);
 if(mutation==='relabel')connection.capability='text';
 if(mutation==='add')proposed.connections.push({id:'new-image',capability:'image',model:'injected'});
 capacityAssert.throws(()=>preserveExtraCapacities(proposed,current,["text","speech"]),error=>error.status===403);}
});
capacityTest('stale revision, another application and unavailable fresh configuration fail closed',()=>{
 const {current,proposed}=legacyCapacityFixture();
 capacityAssert.throws(()=>preserveExtraCapacities({...proposed,revision:6},current,["text","speech"]),error=>error.status===409);
 capacityAssert.throws(()=>preserveExtraCapacities({...proposed,scope:{kind:'application',appId:'other-app'}},current,["text","speech"]),error=>error.status===409);
 capacityAssert.throws(()=>preserveExtraCapacities(proposed,null,["text","speech"]),error=>error.status===409);
});

test('retained image metadata does not authorize undeclared selection or routing',async()=>{
 const f=fixture();await f.service.saveGrant('10',tokens);
 const count=f.calls.length;
 await assert.rejects(f.service.select('10','legacy-image','image'),e=>e.status===403);
 await assert.rejects(f.service.routing('10',{capability:'image',primary:'legacy-image',backups:[]}),e=>e.status===403);
 assert.equal(f.calls.length,count);
});

test('explicit unchanged Personal Text activation and Voice-only intent preserve independent funding',async()=>{
 const f=fixture();await f.service.saveGrant('10',tokens);await f.service.setMode('10','app','text');
 let profile=await f.service.settings('10');const document=structuredClone(profile.capacityConfiguration);
 await f.service.capacities('10',document,{capabilities:['speech']});
 assert.equal((await f.service.grant('10')).modes.text,'app');assert.equal((await f.service.grant('10')).modes.speech,'personal');
 assert.equal((await f.service.settings('10')).selectedProviderId,null);
 await f.service.capacities('10',document,{capabilities:['text']});
 assert.equal((await f.service.settings('10')).selectedProviderId,'text-current');assert.equal((await f.service.grant('10')).modes.speech,'personal');
 await f.service.setMode('10','app','text');await f.service.capacities('10',document,{capabilities:[]});assert.equal((await f.service.grant('10')).modes.text,'app');
});
test('dirty intent cannot hide Text changes or authorize other capacities, and concurrent native selection wins',async()=>{
 const f=fixture();await f.service.saveGrant('10',tokens);await f.service.setMode('10','app','text');const document=(await f.service.settings('10')).capacityConfiguration;
 const writes=()=>f.calls.filter(call=>call.url.endsWith('/v2/capacities')).length;
 const changed=structuredClone(document);changed.capacities.text.primary='other';const before=writes();
 for(const options of [{capabilities:['speech']},{capabilities:['image']},{capabilities:['text','text']},{capabilities:'text'}])await assert.rejects(f.service.capacities('10',changed,options),e=>[400,403].includes(e.status));
 assert.equal(writes(),before);
 f.onCapacityPut(()=>f.service.setMode('10','app','text'));
 await assert.rejects(f.service.capacities('10',document,{capabilities:['text']}),e=>e.status===409);
 assert.equal((await f.service.grant('10')).modes.text,'app');
 f.onCapacityPut(()=>f.service.disconnect('10'));
 await assert.rejects(f.service.capacities('10',document,{capabilities:['text']}),e=>e.status===409);
 assert.equal((await f.service.grant('10')).revoked,true);
});
