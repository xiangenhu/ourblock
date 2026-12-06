import { randomBytes, randomUUID, createHash, createCipheriv, createDecipheriv } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
export function createStudioService({config,storage,fetchImpl=fetch}) {
const fetch=fetchImpl;
// Server-only proxy integration. Durable secrets use authenticated encryption in GCS.
const principal = user => String(user.id); // Immutable account ID; grants survive ordinary sign-out.
const aiContext = new AsyncLocalStorage();
const hash = value => createHash('sha256').update(String(value)).digest('hex');
const random = () => randomBytes(32).toString('base64url');
const fault = (message, status=400, code='AI_CONFIGURATION') => Object.assign(new Error(message),{status,code,expose:true});
const parts = (kind,id) => ['sko',kind,hash(id)+'.json'];
const callback = kind => config.appUrl + (kind==='login'?'/api/auth/oauth/callback':'/api/ai/callback');
function seal(owner,value) {
 const iv=randomBytes(12), c=createCipheriv('aes-256-gcm',Buffer.from(config.sko.encryptionKey,'hex'),iv);
 c.setAAD(Buffer.from(owner));const body=Buffer.concat([c.update(JSON.stringify(value)),c.final()]);
 return {iv:iv.toString('base64'),tag:c.getAuthTag().toString('base64'),body:body.toString('base64')};
}
function unseal(owner,value) {
 const c=createDecipheriv('aes-256-gcm',Buffer.from(config.sko.encryptionKey,'hex'),Buffer.from(value.iv,'base64'));
 c.setAAD(Buffer.from(owner));c.setAuthTag(Buffer.from(value.tag,'base64'));
 return JSON.parse(Buffer.concat([c.update(Buffer.from(value.body,'base64')),c.final()]).toString());
}
async function proxy(path,{body,method=body?'POST':'GET',token,signal}={}) {
 if(!config.sko.enabled)throw fault('Shared AI is not enabled. Ask the administrator to complete proxy setup.',503,'AI_SETUP');
 const basic='Basic '+Buffer.from(config.sko.clientId+':'+config.sko.clientSecret).toString('base64');
 const r=await fetch(config.sko.origin+'/genai'+path,{method,redirect:'error',signal:signal||AbortSignal.timeout(30000),
  headers:{'Content-Type':'application/json','X-Client-Authorization':basic,Authorization:token?'Bearer '+token:basic},...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw fault('The Studio service could not complete this request. Retry or reconnect if authorization has expired.',r.status,'AI_PROXY');
 return r.json().catch(()=>({}));
}
async function begin(kind,owner,session,extra={}) {
 const state=random(),verifier=random();
 await storage.createJson(parts('transactions',state),{kind,owner,session,extra,sealed:seal(state,verifier),expires:Date.now()+600000,used:false});
 return {state,code_challenge:hashChallenge(verifier),code_challenge_method:'S256',redirect_uri:callback(kind)};
}
const hashChallenge=value=>createHash('sha256').update(value).digest('base64url');
async function consume(kind,state,owner,session) {
 if(typeof state!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(state))throw fault('Invalid setup state. Start again.');
 let result;
 await storage.updateJson(parts('transactions',state),old=>{
  if(!old||old.used||old.expires<=Date.now()||old.kind!==kind||old.owner!==owner||old.session!==session)throw fault('Setup expired or belongs to another session. Start again.');
  result={verifier:unseal(state,old.sealed),extra:old.extra};return {...old,used:true,sealed:null};
 });return result;
}
async function saveReceipt(session,owner,receipt,seconds) {
 await storage.putJson(parts('receipts',session),{owner,sealed:seal(session,receipt),expires:Date.now()+Math.min(Number(seconds)||0,604800)*1000});
}
async function inspectStudioBinding(binding) {
 if(!binding || !Number.isFinite(binding.expires) || binding.expires<=Date.now())return false;
 let result;
 try { result=await proxy('/services/oauth/introspect',{body:{studio_session:binding.handle}}); }
 catch { throw fault('Studio authentication is temporarily unavailable. Retry shortly.',503,'STUDIO_UNAVAILABLE'); }
 return result.active===true && result.iss===config.sko.origin && result.aud===config.sko.clientId &&
  result.sub===binding.subject && Number.isFinite(result.exp) && result.exp*1000>Date.now();
}
async function saveStudioBinding(session,user,result) {
 const seconds=Number(result.studio_expires_in),subject=user.studioIdentity?.subject;
 if(!/^[A-Za-z0-9_-]{43}$/.test(result.studio_session||'') || !Number.isFinite(seconds) || seconds<=0 || seconds>43200 || !subject)throw fault('A central Studio session is required.',401,'STUDIO_REQUIRED');
 const binding={handle:result.studio_session,subject,owner:String(user.id),email:user.email?.toLowerCase(),expires:Date.now()+seconds*1000};
 if(!await inspectStudioBinding(binding))throw fault('The Studio session is no longer active.',401,'STUDIO_REQUIRED');
 await storage.createJson(parts('studio-bindings',session),{owner:String(user.id),sealed:seal('studio-binding:'+session,binding)});
 return binding.expires;
}
async function validateStudioBinding(session,user) {
 const record=await storage.getJson(parts('studio-bindings',session));
 if(!record || record.owner!==String(user.id))return false;
 let binding;
 try{binding=unseal('studio-binding:'+session,record.sealed);}catch{return false;}
 if(binding.owner!==String(user.id) || binding.email!==user.email?.toLowerCase() || user.studioIdentity?.issuer!==config.sko.origin || user.studioIdentity?.subject!==binding.subject)return false;
 return inspectStudioBinding(binding);
}
async function revokeStudioBinding(session,owner,scope) {
 const record=await storage.getJson(parts('studio-bindings',session));
 if(!record || record.owner!==String(owner))throw fault('A bound Studio session is required.',409,'STUDIO_REQUIRED');
 const binding=unseal('studio-binding:'+session,record.sealed);
 await proxy('/services/oauth/revoke',{body:{studio_session:binding.handle,scope}});
}
async function handoff(user,session,browserNonce) {
 if(typeof browserNonce!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(browserNonce))throw fault('Missing setup browser binding.');
 const record=await storage.getJson(parts('receipts',session));
 if(!record||record.owner!==String(user.id)||record.expires<=Date.now())throw fault('Sign in again through Google using the same Our Block account to enable secure AI setup.',401,'AI_LOGIN_REQUIRED');
 const tx=await begin('ai',String(user.id),session,{browserHash:hash(browserNonce)});
 return proxy('/services/sso/start',{body:{...tx,receipt:unseal(session,record.sealed),expected_email:user.email,intended_uses:['text']}});
}
async function completeAI(state,browserNonce,code,resolveSession) {
 if(typeof state!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(state)||typeof browserNonce!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(browserNonce)||typeof code!=='string'||!code||code.length>256)throw fault('Invalid setup response.');
 const pending=await storage.getJson(parts('transactions',state));
 if(!pending||pending.kind!=='ai'||pending.used||pending.expires<=Date.now()||pending.extra?.browserHash!==hash(browserNonce))throw fault('Setup expired or belongs to another browser.');
 const user=await resolveSession(pending.session);
 if(!user||String(user.id)!==pending.owner)throw fault('The initiating session is no longer valid.');
 const tx=await consume('ai',state,pending.owner,pending.session);
 const tokens=await proxy('/oauth/token',{body:{grant_type:'authorization_code',code,redirect_uri:callback('ai'),code_verifier:tx.verifier}});
 const current=await resolveSession(pending.session);
 if(!current||String(current.id)!==pending.owner)throw fault('The initiating session is no longer valid.');
 await saveGrant(pending.owner,tokens);
}
const tokenShape=data=>{
 if(typeof data.access_token!=='string'||typeof data.refresh_token!=='string')throw fault('The proxy returned incomplete authorization.',502);
 return {...data,expiresAt:Date.now()+Math.max(0,Number(data.expires_in)||0)*1000};
};
async function saveGrant(owner,data) {
 const tokens=tokenShape(data);
 await storage.updateJson(parts('grants',owner),()=>({sealed:seal(owner,tokens),id:randomUUID(),mode:'personal',revision:randomUUID()}));
}
const grant = owner => storage.getJson(parts('grants',owner));
async function setMode(owner,mode) {
 await storage.updateJson(parts('grants',owner),old=>({...old,mode,revision:randomUUID()}));
}
async function disconnect(owner) {
 await storage.updateJson(parts('grants',owner),()=>({mode:'app',revoked:true,revision:randomUUID()}));
}
async function access(owner) {
 let doc=await grant(owner);
 if(!doc?.sealed||doc.revoked)throw fault('Connect GenAI Management first.',401,'AI_UNLINKED');
 let tokens=unseal(owner,doc.sealed);
 if(tokens.expiresAt>Date.now()+60000)return tokens.access_token;
 const lease=randomUUID();
 // Claim before making any rotating-token request. CAS spans Cloud Run instances.
 await storage.updateJson(parts('grants',owner),old=>{
  if(!old?.sealed||old.revoked)throw fault('AI access was disconnected.',401);
  if(old.refreshLease)throw fault('AI access is refreshing. Retry shortly; reconnect if the prior refresh was interrupted.',503,'AI_REFRESH');
  if(old.id!==doc.id||old.sealed.body!==doc.sealed.body)throw fault('AI access changed. Retry.',409);
  return {...old,refreshLease:lease};
 });
 try {
  tokens=tokenShape(await proxy('/oauth/token',{body:{grant_type:'refresh_token',refresh_token:tokens.refresh_token}}));
  await storage.updateJson(parts('grants',owner),old=>{
   if(old?.refreshLease!==lease||old.revoked)throw fault('AI access changed during refresh.',409);
   return {...old,sealed:seal(owner,tokens),refreshLease:null};
  });return tokens.access_token;
 } catch(e) {
  // Do not replay a refresh token after an ambiguous failure. Reconnect safely.
  throw fault('AI authorization could not be refreshed. Reconnect GenAI Management.',401,'AI_REFRESH');
 }
}
async function settings(owner) {
 if(!config.sko.enabled)return {configured:false,linked:false,providers:[],defaults:{},selectedProviderId:null};
 const doc=await grant(owner);
 const result={configured:config.sko.enabled,linked:!!doc?.sealed&&!doc.revoked,providers:[],defaults:{},routing:{},selectedProviderId:null,mode:doc?.mode||'app'};
 if(!result.linked)return result;
 const payload=await proxy('/v1/connections',{token:await access(owner)});
 const metadata=new Map((payload.configuration?.connections||[]).map(p=>[p.id,p]));
 result.providers=[...(payload.connections||[]),...(payload.hosted||[]).map(p=>({...p,id:'hosted:'+p.id}))].map(p=>({
  id:p.id,name:p.label||p.name||p.provider||p.id,model:p.model,capability:p.capability||'text',
  source:metadata.get(p.id)?.source||(p.id.startsWith('hosted:')?'hosted':p.provider==='local'?'local':'personal')
 }));
 result.defaults=payload.defaults||{};result.routing=payload.routing||{};
 result.selectedProviderId=result.defaults.text||payload.defaultConnection||null;
 result.selectionUnavailable=!!result.selectedProviderId&&!result.providers.some(p=>p.id===result.selectedProviderId);
 if(doc.mode==='app')result.selectedProviderId=null;
 result.importedCapacities=result.selectedProviderId&&!result.selectionUnavailable?['text']:[];
 return result;
}
async function select(owner,connection,capability='text') {
 await proxy('/v1/selection',{token:await access(owner),method:'PUT',body:{connection,capability}});
 await setMode(owner,'personal');return {ok:true};
}
async function routing(owner,{primary,backups,capability}) {
 if(!primary)throw fault('Include at least one model.');
 await proxy('/v1/routing',{token:await access(owner),method:'PUT',body:{primary,backups,capability}});
 await setMode(owner,'personal');return {ok:true};
}
async function personalCompletion({system,user,image,maxTokens,signal}) {
 const actor=aiContext.getStore();
 if(image||!config.sko.enabled||!actor?.id||actor.imp)return null;
 const doc=await grant(actor.id);
 if(!doc || doc.mode==='app')return null;
 // An explicit personal selection cannot silently change payer after a revoked
 // grant, interrupted setup or disconnect/selection race. Only app mode opts in
 // to the existing app-funded path.
 if(!doc.sealed||doc.revoked)throw fault('Personal AI authorization is unavailable. Reconnect it or explicitly choose app-provided AI.',409,'AI_UNLINKED');
 const profile=await settings(actor.id);
 if(profile.selectionUnavailable||!profile.selectedProviderId)throw fault('Choose an authorized text model in Profile & AI.',409);
 const model=profile.providers.find(p=>p.id===profile.selectedProviderId);
 const result=await proxy('/v1/chat/completions',{token:await access(actor.id),signal,body:{
  connection:model.id,requestId:new Date().toISOString().slice(0,7)+'_'+randomUUID(),
  messages:[{role:'system',content:system},{role:'user',content:user}],maxTokens:maxTokens||2000
 }});
 return {text:result.content,provider:'sko:'+model.source,model:model.model,usage:{prompt_tokens:result.usage?.inputTokens??result.usage?.prompt_tokens,completion_tokens:result.usage?.outputTokens??result.usage?.completion_tokens,total_tokens:result.usage?.totalTokens??result.usage?.total_tokens}};
}
// User IDs supplied to callLLM cannot select another person's paid grant.
async function withAIContext(req,res,next) {
 if(!config.sko.enabled||!req.user||req.user.imp)return next();
 try{const doc=await grant(principal(req.user));aiContext.run({id:principal(req.user),userId:req.user.id,revision:doc?.revision||'',mode:doc?.mode||'app'},next);}catch(e){next(e);}
}

return {principal,aiContext,hash,fault,callback,seal,unseal,proxy,begin,consume,saveReceipt,saveStudioBinding,validateStudioBinding,revokeStudioBinding,handoff,completeAI,saveGrant,grant,setMode,disconnect,access,settings,select,routing,personalCompletion,withAIContext};
}


