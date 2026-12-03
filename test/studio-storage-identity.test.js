import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('GCS document and CAS generation are read from one pinned version',async()=>{
 const source=read('server/store/gcs.js'),start=source.indexOf('async function readWithGeneration'),end=source.indexOf('\nexport async function get',start);
 const calls=[];
 const bucket=()=>({file(name,options){
  return {async getMetadata(){calls.push('metadata');return [{generation:'2'}];},
   async download(){calls.push(options?.generation?'read:'+options.generation:'unversioned');return [Buffer.from(JSON.stringify({version:options?.generation||'1'}))];}};
 }});
 const fn=vm.runInNewContext(source.slice(start,end)+';readWithGeneration',{bucket,full:x=>x,is404:e=>e.code===404,Buffer});
 const result=await fn('doc.json');
 assert.equal(result.doc.version,'2');assert.equal(result.generation,'2');assert.deepEqual(calls,['metadata','read:2']);
});
function memory(){
 const data=new Map(),locks=new Map();let sequence=10;
 return {data,nextId:async()=>++sequence,store:{
  get:async key=>structuredClone(data.get(key)??null),
  async mutate(key,initial,fn){
   const prior=locks.get(key)||Promise.resolve();let release;
   const current=new Promise(r=>release=r);locks.set(key,current);await prior;
   try{const next=await fn(structuredClone(data.has(key)?data.get(key):initial));data.set(key,structuredClone(next));return structuredClone(next);}finally{release();}
  }
 }};
}
function userRepo(f){
 const source=read('server/store/repo.js'),start=source.indexOf('export const users ='),end=source.indexOf('// ── posts',start);
 return vm.runInNewContext(source.slice(start,end).replace('export const users','const users')+';users',{store:f.store,nextId:f.nextId,EMAIL_INDEX:'email-index',nowIso:()=>new Date().toISOString()});
}
test('24 concurrent first sign-ins reserve one canonical numeric account ID',async()=>{
 const f=memory(),users=userRepo(f);
 const profiles=await Promise.all(Array.from({length:24},()=>users.create({email:'Owner@Example.org',name:'Owner',passwordHash:'unusable'})));
 assert.equal(new Set(profiles.map(u=>u.id)).size,1);
 assert.equal([...f.data.keys()].filter(k=>/^db\/users\//.test(k)).length,1);
 assert.equal((await users.findByEmail('OWNER@example.org')).id,profiles[0].id);
});
test('existing account data and administrator-associated identity are never overwritten by create races',async()=>{
 const f=memory(),users=userRepo(f);
 f.data.set('email-index',{'owner@example.org':10});
 f.data.set('db/users/10.json',{id:10,email:'owner@example.org',role:'official',points:6,passwordHash:'original'});
 const user=await users.create({email:'owner@example.org',role:'resident',passwordHash:'replacement'});
 assert.equal(user.id,10);assert.equal(user.role,'official');assert.equal(user.points,6);assert.equal(user.passwordHash,'original');
});
function callbackFixture(profile={provider:'google',sub:'verified-sub',email:'Owner@Example.org',emailVerified:true,name:'Owner'}){
 const existing={id:10,email:'owner@example.org',name:'Owner',role:'official',points:6};
 let upserts=0,issued=0,exchanges=0,consumed=false;
 const routes={use(){},get(){},post(){},put(){}};
 const service={consume:async()=>{if(consumed)throw Error('replayed');consumed=true;return {verifier:'private-verifier',extra:{}};},
  proxy:async(path,options)=>{exchanges++;assert.equal(path,'/services/oauth/token');assert.equal(options.body.code_verifier,'private-verifier');return {user:profile,sso_receipt:'private-receipt',sso_expires_in:300};},
  callback:()=> 'https://ourblock.xiangenhu.info/api/auth/oauth/callback',saveReceipt:async()=>{}};
 const context={Router:()=>routes,requireAuth(){},randomBytes(){throw Error('not called');},
  config:{appUrl:'https://ourblock.xiangenhu.info',sko:{enabled:true,origin:'https://oauth.skoonline.org'}},
  users:{findByEmail:async email=>{assert.equal(email,'owner@example.org');return existing;}},
  store:{mutate:async(key,initial,fn)=>Object.assign(existing,fn(existing))},
  service,STUDIO_COOKIE:'ob_session',studioCookieOptions:{httpOnly:true,secure:true,sameSite:'lax',path:'/'},
  issueStudioSession:async user=>{issued++;assert.equal(user.id,10);return {token:'opaque-session',digest:'session-hash'};}};
 const source=read('server/studioRoutes.js').split('\n').filter(l=>!l.startsWith('import ')).join('\n').replaceAll('export ','');
 const api=vm.runInNewContext(source+';({finishStudioLogin})',context);
 const res={cookies:[],set(){return this;},clearCookie(){return this;},cookie(...args){this.cookies.push(args);return this;},redirect(url){this.destination=url;return this;}};
 const req={cookies:{ob_sko_login:'browser'},query:{code:'one-use-code',state:'state'}};
 return {existing,res,req,service,run:()=>api.finishStudioLogin(req,res,async data=>{upserts++;assert.equal(data.email,'owner@example.org');return existing;}),counts:()=>({upserts,issued,exchanges})};
}
test('verified Google callback preserves existing ID/role/points and issues an opaque secure session',async()=>{
 const f=callbackFixture();await f.run();
 assert.equal(f.res.destination,'/#/near');assert.equal(f.existing.id,10);assert.equal(f.existing.role,'official');assert.equal(f.existing.points,6);
 assert.equal(f.existing.googleIdentity.subject,'verified-sub');assert.equal(f.res.cookies[0][0],'ob_session');
 assert.equal(f.res.cookies[0][2].secure,true);assert.equal(f.res.cookies[0][2].httpOnly,true);
 await f.run();assert.equal(f.res.destination,'/#/login?error=oauth');assert.equal(f.counts().issued,1);
});
test('unverified, wrong-provider and missing Google subject responses never upsert accounts',async()=>{
 for(const change of [{emailVerified:false},{provider:'github'},{sub:''},{email:''}]){
  const f=callbackFixture({provider:'google',sub:'subject',email:'Owner@Example.org',emailVerified:true,...change});
  await f.run();assert.equal(f.counts().upserts,0);assert.equal(f.counts().issued,0);assert.equal(f.res.destination,'/#/login?error=oauth');
 }
});
test('subject conflicts and missing browser binding fail before account mutation or session creation',async()=>{
 const conflict=callbackFixture();conflict.existing.googleIdentity={issuer:'https://oauth.skoonline.org',subject:'different-subject'};
 await conflict.run();assert.equal(conflict.counts().upserts,0);assert.equal(conflict.counts().issued,0);
 const missing=callbackFixture();missing.req.cookies={};await missing.run();
 assert.equal(missing.counts().exchanges,0);assert.equal(missing.counts().issued,0);
});

test('AI iframe route precedes normal auth but delegates browser and durable-session validation',async()=>{
 const registrations=[],calls=[];
 const routes={use(...args){registrations.push({kind:'use',args});},get(path,...args){registrations.push({kind:'get',path,args});},post(){},put(){}};
 const requireAuth=()=>{},resolveStudioSession=async()=>({id:10});
 const context={Router:()=>routes,requireAuth,resolveStudioSession,
  config:{appUrl:'https://ourblock.xiangenhu.info',sko:{}},
  STUDIO_COOKIE:'ob_session',studioCookieOptions:{sameSite:'lax'},
  service:{completeAI:async(...args)=>calls.push(args)}};
 const source=read('server/studioRoutes.js').split('\n').filter(l=>!l.startsWith('import ')).join('\n').replaceAll('export ','');
 vm.runInNewContext(source,context);
 const index=registrations.findIndex(r=>r.path==='/ai/callback');
 assert.ok(index>=0&&index<registrations.findIndex(r=>r.args.includes(requireAuth)));
 const res={set(value){this.headers=value;return this;},clearCookie(...args){this.cleared=args;},type(){return this;},send(value){this.body=value;}};
 await registrations[index].args[0]({query:{state:'state',code:'code'},cookies:{ob_ai_setup:'proof'}},res);
 assert.deepEqual(calls[0],['state','proof','code',resolveStudioSession]);
 assert.match(res.body,/data-result="connected"/);
 assert.equal(res.cleared[1].sameSite,'none');assert.equal(res.cleared[1].secure,true);
 assert.equal(res.cleared[1].httpOnly,true);assert.equal(res.cleared[1].path,'/api/ai/callback');
 assert.equal(context.studioCookieOptions.sameSite,'lax');
 context.service.completeAI=async()=>{throw Error('wrong browser');};
 await registrations[index].args[0]({query:{},cookies:{}},res);
 assert.match(res.body,/data-result="connection-failed"/);
});
