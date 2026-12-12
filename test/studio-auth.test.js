import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createStudioService} from '../server/studioCore.js';
import {createStudioSessions} from '../server/studioSessionCore.js';
const clone = value => value == null ? value : structuredClone(value);
test('personal completion projects gateway token measurements into canonical accounting fields', async () => {
 const f=fixture();
 const service=createStudioService({config:f.config,storage:f.storage,fetchImpl:async url=>{
  let payload;
  if(new URL(url).pathname.endsWith('/v1/connections'))payload={connections:[{id:'fixture-model',provider:'openai',model:'fixture',capability:'text'}],defaults:{text:'fixture-model'}};
  else if(url.endsWith('/v1/chat/completions'))payload={content:'Synthetic reply',usage:{inputTokens:12,outputTokens:3,totalTokens:15}};
  else throw Error('unexpected network path');
  return {ok:true,json:async()=>payload};
 }});
 await service.saveGrant('10',{access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_in:3600});
 const result=await service.aiContext.run({id:'10'},()=>service.personalCompletion({system:'Synthetic',user:'Fixture',maxTokens:30}));
 assert.deepEqual(result.usage,{prompt_tokens:12,completion_tokens:3,total_tokens:15});
 assert.doesNotMatch(JSON.stringify(result),/synthetic-access|synthetic-refresh/);
});
function memory() {
 const data = new Map();
 const key = parts => Array.isArray(parts) ? parts.join('/') : parts;
 return {data, async getJson(parts){return clone(data.get(key(parts)) ?? null);},
  async putJson(parts,value){data.set(key(parts),clone(value));},
  async createJson(parts,value){if(data.has(key(parts)))throw Error('duplicate');data.set(key(parts),clone(value));},
  async updateJson(parts,fn){const k=key(parts);const value=fn(clone(data.get(k)??null));data.set(k,clone(value));return clone(value);},
  async get(parts){return this.getJson(parts);},
  async mutate(parts,initial,fn){const k=key(parts);const value=await fn(clone(data.has(k)?data.get(k):initial));data.set(k,clone(value));return clone(value);}
 };
}
function fixture(enabled=true) {
 const storage=memory(),calls=[];
 const config={appUrl:'https://ourblock.xiangenhu.info',sko:{enabled,origin:'https://oauth.skoonline.org',clientId:'ourblock',clientSecret:'test-secret',encryptionKey:'12'.repeat(32)}};
 const service=createStudioService({config,storage,fetchImpl:async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>({})};}});
 return {storage,calls,config,service};
}
test('Google authorization uses S256, exact callback and encrypted private verifier',async()=>{
 const f=fixture(),tx=await f.service.begin('login','browser','browser',{expectedEmail:'owner@example.org'});
 assert.equal(tx.redirect_uri,'https://ourblock.xiangenhu.info/api/auth/oauth/callback');
 assert.equal(tx.code_challenge_method,'S256');assert.match(tx.state,/^[A-Za-z0-9_-]{43}$/);
 const [record]=f.storage.data.values();assert.equal(typeof record.sealed.body,'string');
 const pending=await f.service.consume('login',tx.state,'browser','browser');
 assert.equal(tx.code_challenge,createHash('sha256').update(pending.verifier).digest('base64url'));
 assert.equal(pending.extra.expectedEmail,'owner@example.org');
 assert.ok(!JSON.stringify(record).includes(pending.verifier));
 await assert.rejects(f.service.consume('login',tx.state,'browser','browser'),/expired|session/);
});
test('wrong browser, owner, purpose, expired state and malformed state fail closed',async()=>{
 const f=fixture(),tx=await f.service.begin('ai','10','session');
 for(const args of [['ai',tx.state,'11','session'],['ai',tx.state,'10','other'],['login',tx.state,'10','session'],['ai','invalid','10','session']])
  await assert.rejects(f.service.consume(...args));
 const [key,record]=[...f.storage.data.entries()][0];f.storage.data.set(key,{...record,expires:Date.now()-1});
 await assert.rejects(f.service.consume('ai',tx.state,'10','session'));
});
test('encrypted AI grants bind tokens to immutable local account IDs',async()=>{
 const f=fixture(),tokens={access_token:'private-access',refresh_token:'private-refresh',expires_in:3600};
 await f.service.saveGrant('10',tokens);const doc=await f.service.grant('10');
 assert.doesNotMatch(JSON.stringify(doc),/private-access|private-refresh/);
 assert.equal(await f.service.access('10'),'private-access');
 assert.throws(()=>f.service.unseal('11',doc.sealed));
 await assert.rejects(f.service.access('11'));
 await f.service.disconnect('10');await assert.rejects(f.service.access('10'));
 assert.equal(f.service.principal({id:10,email:'changes@example.org'}),'10');
});
test('AI setup receipt requires the original session and account',async()=>{
 const f=fixture();
 await f.service.saveReceipt('session','10','receipt',300);
 await assert.rejects(f.service.handoff({id:11,email:'other@example.org'},'session','b'.repeat(43)));
 await assert.rejects(f.service.handoff({id:10,email:'owner@example.org'},'wrong-session','b'.repeat(43)));
 await f.service.handoff({id:10,email:'owner@example.org'},'session','b'.repeat(43));
 const body=JSON.parse(f.calls[0].options.body);
 assert.equal(body.receipt,'receipt');assert.equal(body.expected_email,'owner@example.org');
 assert.equal(body.redirect_uri,'https://ourblock.xiangenhu.info/api/ai/callback');
 assert.equal(body.code_challenge_method,'S256');assert.deepEqual(body.intended_uses,['text','speech']);
});
test('disabled configuration never dispatches gateway requests',async()=>{
 const f=fixture(false);await assert.rejects(f.service.proxy('/services/oauth/start',{body:{}}),/not enabled/);
 assert.equal(f.calls.length,0);assert.equal((await f.service.settings('10')).configured,false);
});

test('revoked or incomplete personal selection fails closed without app-funded or gateway fallback', async () => {
 for (const revoked of [false,true]) {
  const f=fixture();
  await f.service.saveGrant('10',{access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_in:3600});
  const key=[...f.storage.data.keys()].find(path=>path.includes('/grants/'));
  const doc=f.storage.data.get(key);
  f.storage.data.set(key,{...doc,mode:'personal',...(revoked?{revoked:true}:{sealed:null})});
  await assert.rejects(f.service.aiContext.run({id:'10'},()=>f.service.personalCompletion({user:'Synthetic',maxTokens:10})),{code:'AI_UNLINKED',status:409});
  assert.equal(f.calls.length,0,'no replacement model, payer or service request');
 }
});

test('disconnect racing with a pending selection cannot revive personal authority or choose another payer', async () => {
 const f=fixture();
 await f.service.saveGrant('10',{access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_in:3600});
 await f.service.disconnect('10');
 await f.service.setMode('10','personal'); // A late selection must not restore deleted credentials.
 await assert.rejects(f.service.aiContext.run({id:'10'},()=>f.service.personalCompletion({user:'Synthetic',maxTokens:10})),{code:'AI_UNLINKED'});
 assert.equal(f.calls.length,0);
 await f.service.setMode('10','app');
 assert.equal(await f.service.aiContext.run({id:'10'},()=>f.service.personalCompletion({user:'Synthetic'})),null,'explicit existing app mode remains available');
});
test('ordinary sign-out does not remove saved AI grants',async()=>{
 const f=fixture();await f.service.saveGrant('10',{access_token:'access',refresh_token:'refresh',expires_in:3600});
 const sessionStore=memory();const sessions=createStudioSessions({store:sessionStore,users:{getById:async id=>({id,role:'resident'})}});
 const session=await sessions.issueStudioSession({id:10});
 let cleared;await sessions.revokeStudioSession({cookies:{ob_session:session.token}},{clearCookie:(...args)=>{cleared=args;}});
 assert.equal(cleared[0],'ob_session');assert.equal(await f.service.access('10'),'access');
});
test('opaque sessions persist stable numeric user ID and revalidate current user',async()=>{
 const store=memory();let requested;
 const sessions=createStudioSessions({store,users:{getById:async id=>{requested=id;return {id,email:'owner@example.org',role:'resident'};}}});
 const session=await sessions.issueStudioSession({id:10});assert.match(session.token,/^[A-Za-z0-9_-]{43}$/);
 assert.ok(!JSON.stringify([...store.data.values()]).includes(session.token));
 const req={cookies:{ob_session:session.token},userId:999};let next=0;
 await sessions.attachStudioSession(req,{},error=>{if(error)throw error;next++;});
 assert.equal(req.userId,10);assert.equal(requested,10);assert.equal(req.studioSession,session.digest);assert.equal(next,1);
});
test('expired, revoked, unknown and malformed opaque sessions cannot fall back to legacy identity',async()=>{
 const store=memory();let userReads=0;
 const sessions=createStudioSessions({store,users:{getById:async()=>{userReads++;return {id:10};}}});
 const issued=await sessions.issueStudioSession({id:10});
 await sessions.revokeStudioSession({cookies:{ob_session:issued.token}},{clearCookie(){}});
 for(const token of [issued.token,'unknown','x'.repeat(43)]){
  const req={cookies:{ob_session:token},userId:10};
  await sessions.attachStudioSession(req,{},error=>{if(error)throw error;});
  assert.equal(req.userId,null);assert.equal(req.studioSession,undefined);
 }
 const fresh=await sessions.issueStudioSession({id:10});const path='studio/v1/sessions/'+fresh.digest+'.json';
 store.data.set(path,{userId:10,expires:0,revoked:false});
 const req={cookies:{ob_session:fresh.token},userId:10};await sessions.attachStudioSession(req,{},error=>{if(error)throw error;});
 assert.equal(req.userId,null);assert.equal(userReads,0);
});
test('session storage failures propagate without authenticating a legacy fallback',async()=>{
 const sessions=createStudioSessions({store:{get:async()=>{throw Error('storage unavailable');}},users:{}});
 const req={cookies:{ob_session:'x'.repeat(43)},userId:10};let failure;
 await sessions.attachStudioSession(req,{},error=>failure=error);
 assert.equal(failure.message,'storage unavailable');assert.equal(req.userId,null);
});
test('anonymous and image requests retain existing execution without dispatching personal AI',async()=>{
 const f=fixture();
 assert.equal(await f.service.personalCompletion({user:'note'}),null);
 await f.service.aiContext.run({id:'10'},async()=>assert.equal(await f.service.personalCompletion({image:{base64:'never-send-as-text'},user:'note'}),null));
 assert.equal(f.calls.length,0);
});

async function iframeFixture(){
 const f=fixture(),sessions=createStudioSessions({store:f.storage,users:{getById:async id=>({id,email:'owner@example.org'})}});
 const session=await sessions.issueStudioSession({id:10}),nonce='n'.repeat(43);
 await f.service.saveReceipt(session.digest,'10','receipt',300);
 await f.service.handoff({id:10,email:'owner@example.org'},session.digest,nonce);
 const tx=JSON.parse(f.calls[0].options.body);
 // The fixture's gateway response includes tokens only for the code exchange.
 const service=createStudioService({config:f.config,storage:f.storage,fetchImpl:async(url,options)=>{
  f.calls.push({url,options});return {ok:true,json:async()=>({access_token:'access',refresh_token:'refresh',expires_in:3600})};
 }});
 return {...f,service,sessions,session,nonce,state:tx.state};
}
test('iframe callback succeeds with narrow browser proof and durable session, without the Lax login cookie',async()=>{
 const f=await iframeFixture();
 await f.service.completeAI(f.state,f.nonce,'one-use-code',f.sessions.resolveStudioSession);
 assert.equal(await f.service.access('10'),'access');assert.equal(await f.service.grant('11'),null);
 const exchange=JSON.parse(f.calls[1].options.body);
 assert.equal(exchange.redirect_uri,'https://ourblock.xiangenhu.info/api/ai/callback');
 assert.ok(exchange.code_verifier);assert.equal(exchange.code,'one-use-code');
 await assert.rejects(f.service.completeAI(f.state,f.nonce,'one-use-code',f.sessions.resolveStudioSession));
 assert.equal(f.calls.length,2);
});
test('missing or wrong iframe proof never exchanges tokens and does not consume the legitimate transaction',async()=>{
 const f=await iframeFixture();
 for(const nonce of [undefined,'bad','x'.repeat(43)])await assert.rejects(f.service.completeAI(f.state,nonce,'code',f.sessions.resolveStudioSession));
 assert.equal(f.calls.length,1);
 await f.service.completeAI(f.state,f.nonce,'code',f.sessions.resolveStudioSession);
 assert.equal(await f.service.access('10'),'access');
});
test('expired, revoked, deleted and remapped initiating sessions reject iframe grants',async()=>{
 for(const change of ['expired','revoked','deleted','remapped']){
  const f=await iframeFixture(),key='studio/v1/sessions/'+f.session.digest+'.json';
  let resolve=f.sessions.resolveStudioSession;
  if(change==='expired')f.storage.data.set(key,{userId:10,expires:0});
  if(change==='revoked')await f.sessions.revokeStudioSession({cookies:{ob_session:f.session.token}},{clearCookie(){}});
  if(change==='deleted')resolve=async()=>null;
  if(change==='remapped')resolve=async()=>({id:11});
  await assert.rejects(f.service.completeAI(f.state,f.nonce,'code',resolve));
  assert.equal(f.calls.length,1);assert.equal(await f.service.grant('10'),null);
 }
});
test('logout during code exchange prevents saving the new personal grant',async()=>{
 const f=await iframeFixture();let checks=0;
 await assert.rejects(f.service.completeAI(f.state,f.nonce,'code',async digest=>++checks===1?f.sessions.resolveStudioSession(digest):null));
 assert.equal(f.calls.length,2);assert.equal(await f.service.grant('10'),null);
});
