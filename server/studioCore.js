// Wire contract of the canonical Studio gateway. No raw upstream text or inferred quota.
function studioCreditFault(status,code,remaining,guest){
 const message=guest&&status===429&&code==='guest_token_limit'?'Your 200,000-token guest allowance is insufficient. Sign in to configure your own API key.':guest&&status===402&&code==='guest_credit_exhausted'?'Guest AI has run out of credit. Sign in to use your own AI connection.':!guest&&status===402&&code==='provider_credit_exhausted'?'This AI connection has insufficient credit. Choose another connection in Profile & AI or replenish your provider balance.':null;
 if(!message)return null;
 return Object.assign(Error(message),{status,statusCode:status,code,expose:true,retryable:false,noAutomaticRetry:true,...(code==='guest_token_limit'&&Number.isSafeInteger(remaining)&&remaining>=0&&remaining<=200000?{remaining}:{})});
}
function guestRefusal(state){return studioCreditFault(state.reason==='guest_token_limit'?429:402,state.reason,state.allowance?.remaining,true);}
import {activatedCapacities} from './capacity-save-intent.mjs';
import {preserveExtraCapacities} from './capacity-preservation.mjs';
import { randomBytes, randomUUID, createHash, createCipheriv, createDecipheriv } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
export function createStudioService({config,storage,fetchImpl=fetch,resolveSession}) {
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
 if(!r.ok&&['/services/guest/execute','/v1/chat/completions','/v1/execute'].includes(path)){const data=await r.json().catch(()=>null),credit=studioCreditFault(r.status,data?.code,data?.remaining,path==='/services/guest/execute');if(credit)throw credit;}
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
 const tx=await begin('ai',String(user.id),session,{browserHash:hash(browserNonce),grantRevision:(await grant(String(user.id)))?.revision||null});
 return proxy('/services/sso/start',{body:{...tx,receipt:unseal(session,record.sealed),expected_email:user.email,intended_uses:['text','speech']}});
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
 await saveGrant(pending.owner,tokens,{expectedRevision:tx.extra.grantRevision});
}
const tokenShape=data=>{
 if(typeof data.access_token!=='string'||typeof data.refresh_token!=='string')throw fault('The proxy returned incomplete authorization.',502);
 return {...data,expiresAt:Date.now()+Math.max(0,Number(data.expires_in)||0)*1000};
};
async function saveGrant(owner,data,{expectedRevision}={}) {
 const tokens=tokenShape(data);
 await storage.updateJson(parts('grants',owner),old=>{if(expectedRevision!==undefined&&(old?.revision||null)!==expectedRevision)throw fault('AI authorization changed. Reopen Profile & AI.',409);return {sealed:seal(owner,tokens),id:randomUUID(),mode:old?.mode||'personal',modes:old?.modes||{},revision:randomUUID()};});
}
const grant = owner => storage.getJson(parts('grants',owner));
async function setMode(owner,mode,capability='text') {
 await storage.updateJson(parts('grants',owner),old=>({...old,...(capability==='text'?{mode}:{}),modes:{...old?.modes,[capability]:mode},revision:randomUUID()}));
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
 const payload=await proxy('/v1/connections?configuration_version=2',{token:await access(owner)});
 const metadata=new Map((payload.configuration?.connections||[]).map(p=>[p.id,p]));
 result.providers=[...(payload.connections||[]),...(payload.hosted||[]).map(p=>({...p,id:'hosted:'+p.id}))].filter(p=>['text','speech'].includes(p.capability||'text')).map(p=>({
  id:p.id,name:p.label||p.name||p.provider||p.id,model:p.model,capability:p.capability||'text',
  available:p.available!==false,format:typeof p.settings?.format==='string'?p.settings.format:null,source:metadata.get(p.id)?.source||p.source||(p.id.startsWith('hosted:')?'hosted':p.provider==='local'?'local':'personal')
 }));
 result.defaults=payload.defaults||{};result.routing=payload.routing||{};result.capacityConfiguration=payload.capacityConfiguration;
 result.selectedProviderId=Object.hasOwn(result.routing,'text')?result.routing.text.primary||null:result.defaults.text||payload.defaultConnection||null;
 result.selectionUnavailable=!!result.routing.text?.needsDefault||!!result.selectedProviderId&&!result.providers.some(p=>p.id===result.selectedProviderId);
 if((doc.modes?.text||doc.mode)==='app')result.selectedProviderId=null;
 result.importedCapacities=result.selectedProviderId&&!result.selectionUnavailable?['text']:[];
 return result;
}
async function select(owner,connection,capability='text') {
 if(!['text','speech'].includes(capability))throw fault('Choose a declared text or speech capacity.',403);
 await proxy('/v1/selection',{token:await access(owner),method:'PUT',body:{connection,capability}});
 await setMode(owner,'personal',capability);return {ok:true};
}
async function routing(owner,{primary,backups,capability}) {
 if(!['text','speech'].includes(capability))throw fault('Choose a declared text or speech capacity.',403);
 if(!primary)throw fault('Include at least one model.');
 await proxy('/v1/routing',{token:await access(owner),method:'PUT',body:{primary,backups,capability}});
 await setMode(owner,'personal',capability);return {ok:true};
}
async function assertActor(actor){if(!actor?.id)throw fault('Sign in again.',401);if(actor.session&&resolveSession){const current=await resolveSession(actor.session);if(!current||String(current.id)!==String(actor.id))throw fault('The initiating Studio session ended.',401,'STUDIO_REQUIRED');}return actor;}
async function capacities(owner,document,options){
 const before=await settings(owner);preserveExtraCapacities(document,before.capacityConfiguration,['text','speech']);
 const activated=activatedCapacities(document,before.capacityConfiguration,options),token=await access(owner),snapshot=await grant(owner);
 if(!snapshot?.sealed||snapshot.revoked)throw fault('AI authorization changed. Reopen Profile & AI.',409);
 const result=await proxy('/v2/capacities',{token,method:'PUT',body:document});
 if(activated.length)await storage.updateJson(parts('grants',owner),old=>{
  if(!old?.sealed||old.revoked||old.revision!==snapshot.revision)throw fault('AI authorization or funding changed. Refresh Profile & AI.',409);
  return {...old,...(activated.includes('text')?{mode:'personal'}:{}),modes:{...old.modes,...Object.fromEntries(activated.map(cap=>[cap,'personal']))},revision:randomUUID()};
 });
 return result;
}
const guestId=value=>{if(typeof value!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(value))throw fault('Guest AI is initializing. Reload and try again.',409,'GUEST_ID');return value;};
const guestStatus=(id,capability='text')=>{if(!['text','speech'].includes(capability))throw fault('Choose text or speech.');return proxy('/services/guest/status',{body:{guestId:guestId(id),capability}});};
async function personalCompletion({system,user,image,maxTokens,signal}) {
 const actor=aiContext.getStore();if(!actor)return null;
 if(image&&actor.kind==='guest'&&Buffer.byteLength(String(image.base64||''),'base64')>2*1024*1024)throw fault('Choose an image no larger than 2 MiB for central vision.',413,'AI_IMAGE_LIMIT');
 const messages=[{role:'system',content:system||''},{role:'user',content:image?[{type:'text',text:String(user||'')},{type:'image_url',image_url:{url:'data:'+image.mediaType+';base64,'+image.base64}}]:String(user||'')}];
 if(actor.kind==='guest'){const status=await guestStatus(actor.guestId,'text');if(image&&status.imageUnderstanding?.available!==true)throw fault('Guest photo understanding is unavailable until central image funding is configured. Sign in with a personal image-capable text model, or write a description manually.',409,'GUEST_VISION_UNAVAILABLE');if(status.available!==true)throw guestRefusal(status)||fault('Central guest text AI is unavailable or exhausted.',409,'GUEST_AI');const result=await proxy('/services/guest/execute',{signal,body:{guestId:guestId(actor.guestId),capability:'text',messages,maxTokens:Math.min(maxTokens||2000,status.maxTokens||2000),requestId:randomUUID()}});if(result.truncated||typeof result.content!=='string'||!result.content.trim())throw fault('Central guest AI returned no complete answer.',502);return {text:result.content,provider:'studio-guest',model:result.model,usage:result.usage||{}};}
 await assertActor(actor);const doc=await grant(actor.id);if(!doc||(doc.modes?.text||doc.mode)==='app')return null;if(image&&Buffer.byteLength(String(image.base64||''),'base64')>2*1024*1024)throw fault('Choose an image no larger than 2 MiB for central vision.',413,'AI_IMAGE_LIMIT');
 if(!doc.sealed||doc.revoked)throw fault('Personal AI authorization is unavailable. Reconnect it or explicitly choose app-provided AI.',409,'AI_UNLINKED');
 const profile=await settings(actor.id);if(profile.selectionUnavailable||!profile.selectedProviderId)throw fault('Choose an authorized text model in Profile & AI.',409);const model=profile.providers.find(p=>p.id===profile.selectedProviderId);if(image&&model?.source==='hosted')throw fault('Choose a personal or local text model for photo understanding. Studio-funded image understanding is not yet priced.',409,'HOSTED_VISION_UNAVAILABLE');
 const result=await proxy('/v1/chat/completions',{token:await access(actor.id),signal,body:{connection:model.id,requestId:new Date().toISOString().slice(0,7)+'_'+randomUUID(),messages,maxTokens:maxTokens||2000}});
 if(result.truncated||typeof result.content!=='string'||!result.content.trim())throw fault('Your selected AI returned no complete answer.',502);return {text:result.content,provider:'sko:'+model.source,model:model.model,usage:{prompt_tokens:result.usage?.inputTokens??result.usage?.prompt_tokens,completion_tokens:result.usage?.outputTokens??result.usage?.completion_tokens,total_tokens:result.usage?.totalTokens??result.usage?.total_tokens}};
}
const operationId=()=>new Date().toISOString().slice(0,7)+'_'+randomUUID();
const operationParts=(owner,id)=>parts('operations',owner+'\0'+id);
async function inspectOperation(owner,id){if(!/^\d{4}-\d{2}_[A-Za-z0-9-]{36}$/.test(id||''))throw fault('Invalid operation ID.');const row=await storage.getJson(operationParts(owner,id));if(!row)throw fault('No such operation for your account.',404);const result=await proxy('/v1/operations/'+encodeURIComponent(id),{token:await access(owner)});if(['completed','failed'].includes(result.state)){await storage.updateJson(operationParts(owner,id),old=>({...old,state:result.state}));if(row.group)await storage.updateJson(row.group,old=>old?.requestId===id?{...old,state:result.state}:old);}return result;}
async function speech(text){const actor=aiContext.getStore();if(!actor)return null;let owner,connection,token;
 if(actor.kind==='guest'){const state=await guestStatus(actor.guestId,'speech');if(state.available!==true)throw fault('Central guest speech is unavailable or exhausted.',409);owner='guest:'+guestId(actor.guestId);}
 else{await assertActor(actor);owner=actor.id;const profile=await settings(owner);const route=profile.routing.speech;connection=route?.primary||profile.defaults.speech;const selected=profile.providers.find(p=>p.id===connection&&p.capability==='speech');if(!profile.linked||!connection||route?.needsDefault||!selected||selected.available===false)throw fault('Choose an authorized speech default in Profile & AI.',409);if(selected.format&&!['mp3','wav','opus','aac','flac'].includes(selected.format))throw fault('Choose MP3, WAV, Opus, AAC or FLAC for browser speech playback.',409);token=await access(owner);}
 const requestId=operationId(),group=parts('speech-intents',owner+'\0'+connection+'\0'+text),op=operationParts(owner,requestId);
 await storage.updateJson(group,old=>{if(old&&['pending','uncertain'].includes(old.state))throw fault('The prior speech request is unconfirmed. Inspect '+old.requestId+' before retrying.',409,'AI_UNCERTAIN');return {requestId,state:'pending'};});
 try{await storage.createJson(op,{requestId,state:'pending',capability:'speech',connection:connection||null,group});const result=await proxy(actor.kind==='guest'?'/services/guest/execute':'/v1/execute',{token,body:{requestId,capability:'speech',input:{input:text},...(connection?{connection}:{guestId:actor.guestId})}});const format=result.output?.format||'mp3',audio=result.output?.audio;if(typeof audio!=='string'||!audio||!/^[A-Za-z0-9+/]*={0,2}$/.test(audio)||!['mp3','wav','opus','aac','flac'].includes(format))throw fault('Speech returned no supported audio.',502);await storage.updateJson(op,old=>({...old,state:'completed'}));await storage.updateJson(group,old=>({...old,state:'completed'}));return {audio:Buffer.from(audio,'base64'),requestId,format,model:result.model,contentType:{mp3:'audio/mpeg',wav:'audio/wav',opus:'audio/ogg',aac:'audio/aac',flac:'audio/flac'}[format]};}
 catch(error){const state=[400,401,403,404,422].includes(error.status)?'failed':'uncertain';await Promise.allSettled([storage.updateJson(op,old=>({...old,requestId,state})),storage.updateJson(group,old=>({...old,state}))]);throw fault(state==='failed'?'Reconnect Profile & AI with speech consent and verify its speech configuration.':'Speech completion was not confirmed. Inspect '+requestId+' before retrying.',state==='failed'?409:502,state==='failed'?'AI_SPEECH_SETUP':'AI_UNCERTAIN');}
}
const smtpStatus=user=>({configured:config.sko.enabled&&config.sko.smtpEnabled!==false,transport:'proxy',deliveryVerified:false,details:[user.email],message:'Central Studio SMTP is configured. Inbox delivery has not been tested.'});
async function smtpTest(user,session,requestId){if(!/^[A-Za-z0-9_-]{16,100}$/.test(requestId||''))throw fault('Provide a stable email test request ID.');if(config.sko.smtpEnabled===false)throw fault('Shared SMTP is disabled.',503);if(resolveSession){const current=await resolveSession(session);if(!current||String(current.id)!==String(user.id)||current.email!==user.email)throw fault('The initiating account session ended.',401);}
 const owner=principal(user),receipt=await storage.getJson(parts('receipts',session));if(!receipt||receipt.owner!==owner)throw fault('Sign in again before testing your own email.',401);const key=parts('smtp-tests',owner+'\0'+requestId);let prior;
 await storage.updateJson(key,old=>{if(old){prior=unseal(owner,old.sealed);if(prior.state!=='failed'||prior.to!==user.email)return old;prior=null;}return {sealed:seal(owner,{requestId,to:user.email,state:'pending',createdAt:Date.now()})};});
 if(prior){if(prior.to!==user.email)throw fault('This email receipt belongs to a different verified address.',409);if(prior.state==='sent')return {ok:true,requestId,deliveryVerified:false,duplicate:true};throw fault('Email submission is unconfirmed. Check delivery before retrying.',409,'SMTP_UNCERTAIN');}
 let dispatched=false;try{await storage.updateJson(parts('smtp-limit',owner),old=>{if(old?.next>Date.now())throw fault('Wait one minute before another email test.',429);return {next:Date.now()+60000};});if(resolveSession){const current=await resolveSession(session);if(!current||String(current.id)!==owner||current.email!==user.email)throw fault('The initiating account session ended.',401);}
  dispatched=true;const result=await proxy('/services/smtp/send',{body:{to:user.email,subject:'Our Block email connection test',body:'This is the shared Studio email connection test you requested from your own verified Our Block account.',requestId}});if(result.success!==true||result.requestId!==requestId)throw fault('Email submission did not return a matching receipt.',502);await storage.updateJson(key,()=>({sealed:seal(owner,{requestId,to:user.email,state:'sent',createdAt:Date.now()})}));return {ok:true,requestId,deliveryVerified:false};
 }catch(error){await storage.updateJson(key,()=>({sealed:seal(owner,{requestId,to:user.email,state:dispatched?'uncertain':'failed',createdAt:Date.now()})})).catch(()=>{});throw error;}
}
// User IDs supplied to callLLM cannot select another person's paid grant.
async function withAIContext(req,res,next) {
 if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.headers?.origin&&req.headers.origin!==config.appUrl)return next(fault('Open this action from Our Block.',403,'ORIGIN'));
 if(!req.user||!req.studioSession||req.studioBound!==true||req.user.imp)return aiContext.run({kind:'guest',guestId:req.headers?.['x-studio-guest-id']},next);
 try{const id=principal(req.user),doc=await grant(id);aiContext.run({kind:'personal',id,session:req.studioSession,revision:doc?.revision||'',mode:doc?.mode||'app'},next);}catch(e){next(e);}
}


return {principal,aiContext,hash,fault,callback,seal,unseal,proxy,begin,consume,saveReceipt,saveStudioBinding,validateStudioBinding,revokeStudioBinding,handoff,completeAI,saveGrant,grant,setMode,disconnect,access,settings,select,routing,personalCompletion,withAIContext,assertActor,capacities,guestStatus,speech,inspectOperation,smtpStatus,smtpTest};
}


