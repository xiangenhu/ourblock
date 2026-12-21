import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import {createStudioIdentity} from '../server/studioIdentityCore.js';
import {createStudioSessions} from '../server/studioSessionCore.js';
import {createStudioService} from '../server/studioCore.js';
import {createStudioLogin} from '../server/studioLoginCore.js';
import {studioReturnPath,rememberStudioDestination,rememberedStudioDestination} from '../server/studioLoginPolicy.js';

const clone=value=>value==null?value:structuredClone(value);
function memory(){
 const data=new Map(),key=p=>Array.isArray(p)?p.join('/'):p;
 return {data,async get(p){return clone(data.get(key(p))??null);},async getJson(p){return this.get(p);},
  async putJson(p,v){data.set(key(p),clone(v));},
  async createJson(p,v){if(data.has(key(p)))throw Error('exists');data.set(key(p),clone(v));},
  async mutate(p,initial,fn){const k=key(p),next=fn(clone(data.has(k)?data.get(k):initial));data.set(k,clone(next));return clone(next);},
  async updateJson(p,fn){return this.mutate(p,null,fn);}};
}
const config={appUrl:'https://ourblock.xiangenhu.info',sko:{enabled:true,origin:'https://oauth.skoonline.org',clientId:'ourblock',clientSecret:'synthetic-client',encryptionKey:'23'.repeat(32)}};
const identity={provider:'email',sub:'s'.repeat(43),email:'neighbor@example.test',emailVerified:true,name:'Neighbour'};
function fixture(tokenUser=identity){
 const store=memory(),calls=[];let serial=10,strictFailure=false,active=true,unavailable=false,aud='ourblock',claims={};
 const users={
  async getById(id){return store.get('db/users/'+id+'.json');},
  async all(options){assert.equal(options.strict,true);if(strictFailure)throw Error('strict read failure');return [...store.data].filter(([p])=>p.startsWith('db/users/')).map(([,u])=>clone(u));},
  async findByEmail(email){const index=await store.get('db/users-by-email.json');return index?.[email]?this.getById(index[email]):null;}
 };
 const provision=async incoming=>{
  const id=serial++;
  const index=await store.mutate('db/users-by-email.json',{},current=>current[incoming.email]?current:{...current,[incoming.email]:id});
  return store.mutate('db/users/'+index[incoming.email]+'.json',null,current=>current||{id:index[incoming.email],email:incoming.email,name:incoming.name,role:'resident',points:0,home:null});
 };
 const service=createStudioService({config,storage:store,fetchImpl:async(url,options)=>{
  const body=options.body?JSON.parse(options.body):{};calls.push({url,body});
  if(unavailable)throw Error('network down');
  let data={};
  if(url.endsWith('/introspect'))data=active?{active:true,iss:config.sko.origin,aud,sub:identity.sub,exp:Math.floor(Date.now()/1000)+3600,...claims}:{active:false};
  if(url.endsWith('/revoke')&&body.scope==='studio')active=false;
  if(url.endsWith('/start'))data={url:config.sko.origin+'/genai/authorize?client_ticket=synthetic'};
  if(url.endsWith('/token'))data={user:tokenUser,studio_session:'h'.repeat(43),studio_expires_in:3600,sso_receipt:'synthetic-receipt',sso_expires_in:300};
  return {ok:true,json:async()=>data};
 }});
 const sessions=createStudioSessions({store,users,validateBinding:service.validateStudioBinding,revokeBinding:service.revokeStudioBinding});
 return {store,users,provision,service,sessions,calls,identityAdapter:createStudioIdentity({users,store,issuer:config.sko.origin,provision}),
  setStrictFailure:v=>strictFailure=v,setActive:v=>active=v,setUnavailable:v=>unavailable=v,setAudience:v=>aud=v,setClaims:v=>claims=v};
}
async function existing(f,extra={}){
 const user={id:4,email:identity.email,name:'Existing',role:'official',verified:true,points:84,pointsEarned:112,home:{name:'My campus'},badges:['founding-steward'],...extra};
 f.store.data.set('db/users/4.json',clone(user));f.store.data.set('db/users-by-email.json',{[identity.email]:4});return user;
}
async function bound(f){
 const user=await f.identityAdapter.findOrCreateStudioAccount(identity);
 const issued=await f.sessions.issueStudioSession(user,{studioBound:true,expiresAt:Date.now()+3600000});
 await f.service.saveStudioBinding(issued.digest,user,{studio_session:'h'.repeat(43),studio_expires_in:3600});
 return {user,...issued};
}
test('verified identity linking preserves existing ownership, official role and preferences; gateway roles ignored',async()=>{
 const f=fixture(),before=await existing(f);
 const after=await f.identityAdapter.findOrCreateStudioAccount({...identity,role:'admin',roles:['administrator'],viewAs:'admin'});
 assert.equal(after.id,before.id);assert.equal(after.role,'official');assert.equal(after.verified,true);
 assert.equal(after.points,84);assert.deepEqual(after.home,before.home);assert.deepEqual(after.badges,before.badges);
 assert.equal(after.studioIdentity.subject,identity.sub);assert.equal(after.emailVerified,true);assert.equal(after.viewAs,undefined);
 assert.equal((await f.identityAdapter.findOrCreateStudioAccount(identity)).id,4);
});
test('concurrent repeated eligible first visits create one resident account and one stable owner',async()=>{
 const f=fixture();
 const rows=await Promise.all(Array.from({length:12},()=>f.identityAdapter.findOrCreateStudioAccount({...identity,role:'admin'})));
 assert.equal(new Set(rows.map(u=>u.id)).size,1);assert(rows.every(u=>u.role==='resident'));
 assert.equal([...f.store.data.keys()].filter(k=>k.startsWith('db/users/')).length,1);
});
test('ambiguous, unverified, disabled, deleted, cross-provider and conflicting ownership fail closed',async()=>{
 for(const incoming of [{...identity,emailVerified:false},{...identity,provider:'smtp'},{...identity,issuer:'https://evil.example'},{...identity,sub:''}])await assert.rejects(fixture().identityAdapter.findOrCreateStudioAccount(incoming));
 const ambiguous=fixture();await existing(ambiguous);ambiguous.store.data.set('db/users/9.json',{id:9,email:identity.email});
 await assert.rejects(ambiguous.identityAdapter.findOrCreateStudioAccount(identity),/Ambiguous/);
 const unreadable=fixture();unreadable.setStrictFailure(true);await assert.rejects(unreadable.identityAdapter.findOrCreateStudioAccount(identity),/strict/);
 for(const extra of [{disabled:true},{studioIdentity:{issuer:config.sko.origin,subject:'other'}},{googleIdentity:{issuer:config.sko.origin,subject:'google-owner'}}]){
  const f=fixture();await existing(f,extra);await assert.rejects(f.identityAdapter.findOrCreateStudioAccount(identity));
 }
 const deleted=fixture(),user=await deleted.identityAdapter.findOrCreateStudioAccount(identity);
 deleted.store.data.delete('db/users/'+user.id+'.json');
 await assert.rejects(deleted.identityAdapter.findOrCreateStudioAccount(identity),/review/);
});
test('central binding is encrypted, scoped to its local session/account and checked on each protected request',async()=>{
 const f=fixture(),session=await bound(f);
 assert(!JSON.stringify([...f.store.data.values()]).includes('h'.repeat(43)));
 assert.equal(await f.service.validateStudioBinding(session.digest,session.user),true);
 assert.equal(await f.service.validateStudioBinding('other',session.user),false);
 assert.equal(await f.service.validateStudioBinding(session.digest,{...session.user,id:999}),false);
 let req={path:'/api/auth/me',cookies:{ob_session:session.token},userId:999};
 await f.sessions.attachStudioSession(req,{},error=>{if(error)throw error;});assert.equal(req.userId,session.user.id);assert.equal(req.studioBound,true);
 const local=await f.users.getById(session.user.id);f.store.data.set('db/users/'+local.id+'.json',{...local,role:'official'});
 req={path:'/api/posts',cookies:{ob_session:session.token}};
 await f.sessions.attachStudioSession(req,{},error=>{if(error)throw error;});assert.equal(req.user.role,'official');
 f.setActive(false);req={path:'/api/auth/me',cookies:{ob_session:session.token},userId:999};
 await f.sessions.attachStudioSession(req,{},error=>{if(error)throw error;});assert.equal(req.userId,null);
 assert.equal(await f.sessions.resolveStudioSession(session.digest),null);
});
test('wrong audience, central outage and revoked account deny protected access without blocking public previews',async()=>{
 const f=fixture(),session=await bound(f);f.setAudience('another-client');
 assert.equal(await f.service.validateStudioBinding(session.digest,session.user),false);
 for(const claim of [{iss:'https://evil.example'},{sub:'another-user'},{exp:0},{active:false}]){
  f.setAudience('ourblock');f.setClaims(claim);assert.equal(await f.service.validateStudioBinding(session.digest,session.user),false);
 }
 f.setClaims({});
 f.setAudience('ourblock');f.setUnavailable(true);
 const req={path:'/api/auth/me',cookies:{ob_session:session.token},userId:999};let error;
 await f.sessions.attachStudioSession(req,{},e=>error=e);assert.equal(error.status,503);assert.equal(req.userId,null);
 for(const path of ['/factsheet.html','/teasers/about.html','/public/js/app.js','/']){
  let failed;await f.sessions.attachStudioSession({path,cookies:{ob_session:session.token},userId:999},{},e=>failed=e);assert.equal(failed,undefined);
 }
 f.setUnavailable(false);const user=await f.users.getById(session.user.id);
 f.store.data.set('db/users/'+user.id+'.json',{...user,disabled:true});assert.equal(await f.sessions.resolveStudioSession(session.digest),null);
});
test('invalid or revoked signed-in sessions cannot fall through to existing guest-funded AI routes',async()=>{
 const f=fixture(),session=await bound(f);f.setActive(false);
 for(const token of [session.token,'malformed','x'.repeat(43)]){
  let executed=false,status,payload;
  const res={status(value){status=value;return this;},json(value){payload=value;return this;}};
  await f.sessions.attachStudioSession({path:'/api/ai/describe',cookies:{ob_session:token},userId:999},res,()=>executed=true);
  assert.equal(executed,false);assert.equal(status,401);assert.equal(payload.code,'STUDIO_REQUIRED');
 }
 let guestContinued=false;
 await f.sessions.attachStudioSession({path:'/api/ai/describe',cookies:{}},{},()=>guestContinued=true);
 assert.equal(guestContinued,true,'existing explicit guest policy is preserved');
 assert.equal(f.calls.filter(c=>c.url.includes('/chat/completions')).length,0);
});
test('application logout is durable during gateway outage; Studio scope requires successful central revocation',async()=>{
 const f=fixture(),first=await bound(f),second=await bound(f);f.setUnavailable(true);
 await f.sessions.revokeStudioSession({cookies:{ob_session:first.token}},{clearCookie(){}},'application');
 assert.equal(await f.sessions.resolveStudioSession(first.digest),null);
 await assert.rejects(f.sessions.revokeStudioSession({cookies:{ob_session:first.token}},{clearCookie(){}},'studio'),/active/);
 await assert.rejects(f.sessions.revokeStudioSession({cookies:{ob_session:second.token}},{clearCookie(){}},'studio'));
 f.setUnavailable(false);assert((await f.sessions.resolveStudioSession(second.digest)).id);
 await f.sessions.revokeStudioSession({cookies:{ob_session:second.token}},{clearCookie(){}},'studio');
 assert.equal(await f.sessions.resolveStudioSession(second.digest),null);
 const legacy=await f.sessions.issueStudioSession(second.user);
 await assert.rejects(f.sessions.revokeStudioSession({cookies:{ob_session:legacy.token}},{clearCookie(){}},'studio'),/legacy/);
 assert((await f.sessions.resolveStudioSession(legacy.digest)).id);
});
test('return intent accepts hash navigation but rejects open redirects, auth loops and transplanted encrypted cookies',()=>{
 const f=fixture(),destination='/explore?area=school#/place/42?view=map';
 assert.equal(studioReturnPath(destination),destination);
 const cookie=rememberStudioDestination(f.service,destination);
 assert(!cookie.includes('place'));assert.equal(rememberedStudioDestination(f.service,cookie),destination);
 const other=fixture();other.service=createStudioService({config:{...config,sko:{...config.sko,encryptionKey:'45'.repeat(32)}},storage:memory()});
 assert.equal(rememberedStudioDestination(other.service,cookie),null);
 assert.equal(rememberedStudioDestination(f.service,cookie,Date.now()+1800001),null);
 for(const path of ['https://evil.example','//evil.example','/%2f%2fevil.example','/%255cevil.example','/bad%encoding','/api/auth/google/start','/#/login','/a%00b','/?token=private','/#/place?access_token=private'])assert.equal(studioReturnPath(path),null,path);
});

async function httpFixture(t,tokenUser){
 const f=fixture(tokenUser),app=express();
 app.use((req,_res,next)=>{req.cookies=Object.fromEntries((req.headers.cookie||'').split(';').map(v=>v.trim().split('=')));next();});
 const handlers=createStudioLogin({config,users:f.users,store:f.store,service:f.service,sessions:f.sessions});
 app.get('/start',(req,res,next)=>handlers.startStudioLogin(req,res,next));
 app.get('/email',(req,res,next)=>handlers.startStudioLogin(req,res,next,{method:'email'}));
 app.get('/automatic',(req,res,next)=>handlers.startStudioLogin(req,res,next,{automatic:true}));
 app.get('/callback',(req,res)=>handlers.finishStudioLogin(req,res,f.provision));
 app.use((error,_req,res,_next)=>res.status(error.status||500).json({error:error.message}));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());
 const origin='http://127.0.0.1:'+server.address().port;
 const request=(path,{headers={}}={})=>new Promise((resolve,reject)=>{
  http.get(origin+path,{headers},res=>{let body='';res.on('data',chunk=>body+=chunk);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}));}).on('error',reject);
 });
 const cookies=response=>(response.headers['set-cookie']||[]).map(c=>c.split(';')[0]).join('; ');
 return {...f,request,cookies};
}
test('real HTTP start and callback use PKCE/state, restore full destination and return only opaque cookies',async t=>{
 const f=await httpFixture(t),returnTo='/explore?area=school#/place/42?view=map';
 const start=await f.request('/start?returnTo='+encodeURIComponent(returnTo));assert.equal(start.status,302);
 const tx=f.calls.find(c=>c.url.endsWith('/start')).body;
 assert.equal(tx.code_challenge_method,'S256');assert.equal(tx.redirect_uri,config.appUrl+'/api/auth/oauth/callback');assert.equal(tx.expected_email,undefined);
 const callback=await f.request('/callback?state='+tx.state+'&code=once',{headers:{Cookie:f.cookies(start)}});
 assert.equal(callback.status,302);assert.equal(callback.headers.location,returnTo);
 const cookieText=(callback.headers['set-cookie']||[]).join(';');
 assert.match(cookieText,/ob_session=[A-Za-z0-9_-]{43};/);assert.match(cookieText,/HttpOnly/);assert.match(cookieText,/Secure/);assert.match(cookieText,/SameSite=Lax/);
 assert(!cookieText.includes('h'.repeat(43)));assert(!callback.headers.location.includes('token'));
 const exchanges=f.calls.filter(c=>c.url.endsWith('/token')).length;
 await f.request('/callback?state='+tx.state+'&code=once',{headers:{Cookie:f.cookies(start)}});
 assert.equal(f.calls.filter(c=>c.url.endsWith('/token')).length,exchanges,'state consumed once');
});
test('real HTTP negative state/audience/cancellation and logout guards do not provision or loop',async t=>{
 const f=await httpFixture(t);
 const start=await f.request('/start');const tx=f.calls.find(c=>c.url.endsWith('/start')).body;
 await f.request('/callback?state=wrong&code=once',{headers:{Cookie:f.cookies(start)}});
 assert.equal(f.calls.filter(c=>c.url.endsWith('/token')).length,0);
 f.setAudience('other-client');await f.request('/callback?state='+tx.state+'&code=once',{headers:{Cookie:f.cookies(start)}});
 assert.equal([...f.store.data.keys()].filter(k=>k.startsWith('db/users/')).length,0);
 const automatic=await f.request('/automatic?returnTo='+encodeURIComponent('/#/place/9'),{headers:{'Sec-Fetch-Dest':'document','Sec-Fetch-Mode':'navigate'}});
 const autoTx=f.calls.filter(c=>c.url.endsWith('/start')).at(-1).body;assert.equal(autoTx.prompt,'none');
 const canceled=await f.request('/callback?state='+autoTx.state+'&error=login_required',{headers:{Cookie:f.cookies(automatic)}});
 assert.equal(canceled.headers.location,'/#/login');
 assert.match((canceled.headers['set-cookie']||[]).join(';'),/ob_sso_attempt=;[^;]*[\s\S]*Expires=Thu, 01 Jan 1970/, 'a validated anonymous callback ends only the pending attempt');
 const guarded=await f.request('/automatic',{headers:{Cookie:'ob_sso_signedout=1','Sec-Fetch-Dest':'document','Sec-Fetch-Mode':'navigate'}});
 assert.equal(guarded.headers.location,'/#/login');assert.equal(f.calls.filter(c=>c.url.endsWith('/start')).length,2);
 const guardedReturn=guarded.headers['set-cookie'].find(c=>c.startsWith('ob_sso_return='));assert(guardedReturn,'manual fallback retains requested destination');
 const fresh=await f.request('/automatic?returnTo='+encodeURIComponent('/#/impact?view=history'),{headers:{'Sec-Fetch-Dest':'document','Sec-Fetch-Mode':'navigate'}});
 assert.equal(fresh.status,302);assert.equal(f.calls.filter(c=>c.url.endsWith('/start')).length,3,'a fresh navigation can reuse a newly authenticated central session');
 const pending=await f.request('/automatic',{headers:{Cookie:f.cookies(fresh),'Sec-Fetch-Dest':'document','Sec-Fetch-Mode':'navigate'}});
 assert.equal(pending.headers.location,'/#/login');assert.equal(f.calls.filter(c=>c.url.endsWith('/start')).length,3,'pending attempt remains guarded');
 const framed=await f.request('/automatic',{headers:{'Sec-Fetch-Dest':'iframe','Sec-Fetch-Mode':'navigate'}});assert.equal(framed.status,400);
 const unsafe=await f.request('/start?returnTo='+encodeURIComponent('//evil.example'));assert.equal(unsafe.status,400);
});
test('a live dual proof opens the same Our Block owner, without relinking or adopting AI',async t=>{
 const google='a'.repeat(64), f=await httpFixture(t,{...identity,linked_google_sub:google});
 await existing(f);
 const profile=await f.identityAdapter.findOrCreateStudioAccount({...identity,provider:'google',sub:google});
 f.setClaims({linked_google_sub:google,provider:'email'});
 const start=await f.request('/email');
 const tx=f.calls.find(c=>c.url.endsWith('/start')).body;
 const cb=await f.request('/callback?state='+tx.state+'&code=once',{headers:{Cookie:f.cookies(start)}});
 const token=f.cookies(cb).match(/ob_session=([\w-]{43})/)[1], digest=f.service.hash(token);
 const live=await f.sessions.resolveStudioSession(digest,{details:true});
 assert.deepEqual(live.user,profile);assert.equal(live.linkedEmail,true);
 assert.equal([...f.store.data.keys()].filter(p=>p.includes('/identities/')).length,1);
 assert(![...f.store.data.keys()].some(p=>p.includes('/receipts/')));
 await f.service.withAIContext({method:'GET',studioLinkedEmail:true,studioBound:true,studioSession:digest,user:live.user},{},
   ()=>assert.equal(f.service.aiContext.getStore(),null));
 f.setClaims({});assert.equal(await f.sessions.resolveStudioSession(digest),null);
});
test('an email claim without a matching live check cannot open Google work',async t=>{
 const google='a'.repeat(64), f=await httpFixture(t,{...identity,linked_google_sub:google});
 await existing(f);
 const profile=await f.identityAdapter.findOrCreateStudioAccount({...identity,provider:'google',sub:google});
 f.setClaims({linked_google_sub:'c'.repeat(64),provider:'email'});
 const start=await f.request('/email'), tx=f.calls.find(c=>c.url.endsWith('/start')).body;
 const cb=await f.request('/callback?state='+tx.state+'&code=once',{headers:{Cookie:f.cookies(start)}});
 assert.equal(cb.headers.location,'/#/login?error=oauth');assert.deepEqual(await f.users.getById(4),profile);
});
