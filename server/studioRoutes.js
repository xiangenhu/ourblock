import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { requireAuth } from './auth.js';
import { studioConfig as config } from './studioConfig.js';
import { users } from './store/repo.js';
import store from './store/gcs.js';
import { STUDIO_COOKIE, studioCookieOptions, issueStudioSession } from './studioSessions.js';
import * as service from './studioService.js';
const wrap = fn => (req,res,next) => Promise.resolve(fn(req,res)).catch(next);
export const studioRouter = Router();
studioRouter.use((req,res,next)=>/^\/studio(?:\/|$)|^\/ai\/callback$/.test(req.path)?next():next('router'));
studioRouter.use(requireAuth,(req,res,next)=>{
  res.set({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'});
  if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!==config.appUrl)return res.status(403).json({error:'Open account settings from Our Block.'});
  next();
});
const modern=(req,res,next)=>req.studioSession&&req.user?next():res.status(401).json({error:'Sign in with Google again before managing personal AI.'});
studioRouter.get('/studio/config',(req,res)=>res.json({enabled:config.sko.enabled,origin:config.sko.origin}));
studioRouter.get('/studio/ai/settings',wrap(async(req,res)=>{
  if(!req.studioSession)return res.json({configured:config.sko.enabled,requiresLogin:config.sko.enabled,linked:false,providers:[],defaults:{},selectedProviderId:null});
  res.json(await service.settings(service.principal(req.user)));
}));
studioRouter.post('/studio/ai/link',wrap(async(req,res)=>{
  if(!config.sko.enabled)return res.status(503).json({error:'Our Block gateway registration is not configured yet.'});
  if(!req.studioSession)return res.json({loginUrl:'/api/auth/google/start'});
  try { res.json({handoff:await service.handoff(req.user,req.studioSession)}); }
  catch(error) { if(error.code==='AI_LOGIN_REQUIRED') return res.json({loginUrl:'/api/auth/google/start'}); throw error; }
}));
studioRouter.put('/studio/ai/selection',modern,wrap(async(req,res)=>res.json(await service.select(service.principal(req.user),req.body.connection,req.body.capability))));
studioRouter.post('/studio/ai/disconnect',modern,wrap(async(req,res)=>{await service.disconnect(service.principal(req.user));res.json({ok:true});}));
studioRouter.get('/ai/callback',modern,async(req,res)=>{
  res.set('Content-Security-Policy',"default-src 'none'; frame-ancestors 'self'");
  let connected=false;
  try{
    if(typeof req.query.code!=='string'||req.query.code.length>256)throw Error('Invalid authorization response');
    const pending=await service.consume('ai',req.query.state,String(req.user.id),req.studioSession);
    const tokens=await service.proxy('/oauth/token',{body:{grant_type:'authorization_code',code:req.query.code,redirect_uri:service.callback('ai'),code_verifier:pending.verifier}});
    await service.saveGrant(service.principal(req.user),tokens);connected=true;
  }catch{}
  res.type('html').send('<!doctype html><title>AI setup</title><p id="sko-link-result" data-result="'+(connected?'connected':'connection-failed')+'">'+(connected?'Connected. Close this panel to return.':'Connection failed. Close this panel and start again.')+'</p>');
});
const nonceCookie='ob_sko_login';
export async function startStudioLogin(req,res,next){
  res.set({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'});
  try{
    const nonce=randomBytes(32).toString('hex');
    res.cookie(nonceCookie,nonce,{...studioCookieOptions,maxAge:600000});
    const existing=req.userId?await users.getById(req.userId):null;
    const tx=await service.begin('login',nonce,nonce,{expectedEmail:existing?.email||null});
    const data=await service.proxy('/services/oauth/start',{body:{...tx,expected_email:existing?.email||undefined}});
    const url=new URL(data.url);if(url.origin!==config.sko.origin)throw Error('Unexpected sign-in destination');
    res.redirect(url.href);
  }catch(error){next(error);}
}
export async function finishStudioLogin(req,res,upsertUser){
  res.set({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'});
  try{
    const nonce=req.cookies?.[nonceCookie];res.clearCookie(nonceCookie,studioCookieOptions);
    if(!nonce||typeof req.query.code!=='string'||req.query.code.length>256)throw Error('Invalid response');
    const tx=await service.consume('login',req.query.state,nonce,nonce);
    const result=await service.proxy('/services/oauth/token',{body:{code:req.query.code,redirect_uri:service.callback('login'),code_verifier:tx.verifier}});
    const u=result.user;
    if(u?.provider!=='google'||typeof u.sub!=='string'||!u.sub.trim()||u.sub.length>512||typeof u.email!=='string'||!u.email.trim()||u.email.length>320||u.emailVerified!==true||!result.sso_receipt)throw Error('Verified Google identity is required');
    const email=u.email.trim().toLowerCase();
    if(tx.extra.expectedEmail&&tx.extra.expectedEmail.toLowerCase()!==email)throw Error('Use the same Our Block account');
    const found=await users.findByEmail(email);
    if(found?.googleIdentity&&(found.googleIdentity.issuer!==config.sko.origin||found.googleIdentity.subject!==u.sub))throw Error('Account identity conflict');
    const user=await upsertUser({email,name:u.name,picture:u.picture,provider:'google'});
    await store.mutate('db/users/'+user.id+'.json',null,current=>{
      if(!current||current.email?.toLowerCase()!==email)throw Error('Account changed');
      if(current.googleIdentity&&(current.googleIdentity.issuer!==config.sko.origin||current.googleIdentity.subject!==u.sub))throw Error('Account identity conflict');
      return {...current,googleIdentity:{issuer:config.sko.origin,subject:u.sub},emailVerified:true};
    });
    const session=await issueStudioSession(user);
    await service.saveReceipt(session.digest,String(user.id),result.sso_receipt,result.sso_expires_in);
    res.cookie(STUDIO_COOKIE,session.token,{...studioCookieOptions,maxAge:30*86400000});
    res.redirect('/#/near');
  }catch{res.redirect('/#/login?error=oauth');}
}

studioRouter.use((error,req,res,next)=>{
  if(res.headersSent)return next(error);
  const status=Number.isInteger(error.status)&&error.status>=400&&error.status<600?error.status:503;
  res.status(status).json({error:'Account settings could not complete. Sign in again or retry your connection setup.'});
});
