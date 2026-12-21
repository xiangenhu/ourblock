import {parseCapacityIntent} from './capacity-save-intent.mjs';
import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { requireAuth } from './auth.js';
import { studioConfig as config } from './studioConfig.js';
import { users } from './store/repo.js';
import store from './store/gcs.js';
import { STUDIO_COOKIE, studioCookieOptions, issueStudioSession, resolveStudioSession } from './studioSessions.js';
import * as service from './studioService.js';
import nativeConfig from './config.js';
import {appRequirements} from './aiRequirements.js';
import {createStudioLogin} from './studioLoginCore.js';
const wrap = fn => (req,res,next) => Promise.resolve(fn(req,res)).catch(next);
export const studioRouter = Router();
studioRouter.use((req,res,next)=>/^\/studio(?:\/|$)|^\/ai\/callback$|^\/guest(?:\/|$)/.test(req.path)?next():next('router'));
const aiCookie='ob_ai_setup';
const aiCookieOptions={httpOnly:true,secure:true,sameSite:'none',path:'/api/ai/callback'};
// This callback uses its own narrow browser proof and revalidates the initiating
// durable session. Cross-site iframe navigation omits the normal Lax cookie.
studioRouter.get('/ai/callback',async(req,res)=>{
  res.set({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'self'"});
  let connected=false;
  try{
    await service.completeAI(req.query.state,req.cookies?.[aiCookie],req.query.code,resolveStudioSession);
    connected=true;
  }catch{}
  res.clearCookie(aiCookie,aiCookieOptions);
  res.status(connected?200:400).type('html').send('<!doctype html><title>AI setup</title><p id="sko-link-result" data-result="'+(connected?'connected':'connection-failed')+'">'+(connected?'Connected. Close this panel to return.':'Connection failed. Close this panel and start again.')+'</p>');
});
studioRouter.get('/guest/config',(_req,res)=>res.json({clientId:config.sko.clientId||null,capabilities:['text','speech']}));
studioRouter.get('/guest/status',wrap(async(req,res)=>res.json(await service.guestStatus(req.query.guestId,req.query.capability||'text'))));
studioRouter.use(requireAuth,(req,res,next)=>{
  res.set({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'});
  if(req.studioLinkedEmail && /^\/studio\/ai(?:\/|$)/.test(req.path))return res.status(403).json({error:'Sign in with the original method to use personal AI.'});
  if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!==config.appUrl)return res.status(403).json({error:'Open account settings from Our Block.'});
  next();
});
const modern=(req,res,next)=>req.studioSession&&req.studioBound===true&&req.user?next():res.status(401).json({error:'Sign in again with your Studio account before managing personal AI.'});
studioRouter.post('/studio/activity',modern,wrap(async(req,res)=>{
    if(process.env.USE_SYSTEM_LRS==='false')return res.status(403).json({reported:false,paused:true});
  const {name,email}=req.user;
  res.json(await service.proxy('/services/activity/ourblock/browser',{body:{
    profile:{name,email},event:req.body?.event,hint:req.body?.hint
  }}));
}));
studioRouter.get('/studio/config',(req,res)=>res.json({enabled:config.sko.enabled,origin:config.sko.origin,appAIRequirements:appRequirements().manifest}));
studioRouter.get('/studio/ai/settings',wrap(async(req,res)=>{
  if(!req.studioSession||!req.studioBound)return res.json({configured:config.sko.enabled,requiresLogin:config.sko.enabled,linked:false,providers:[],defaults:{},selectedProviderId:null});
  res.json(await service.settings(service.principal(req.user)));
}));
studioRouter.post('/studio/ai/link',wrap(async(req,res)=>{
  if(!config.sko.enabled)return res.status(503).json({error:'Our Block gateway registration is not configured yet.'});
  if(!req.studioSession||!req.studioBound)return res.json({loginUrl:'/api/auth/google/start'});
  try {
    const nonce=randomBytes(32).toString('base64url');
    const handoff=await service.handoff(req.user,req.studioSession,nonce);
    res.cookie(aiCookie,nonce,{...aiCookieOptions,maxAge:600000});
    res.json({handoff});
  }
  catch(error) { if(error.code==='AI_LOGIN_REQUIRED') return res.json({loginUrl:'/api/auth/google/start'}); throw error; }
}));
studioRouter.put('/studio/ai/selection',modern,wrap(async(req,res)=>res.json(await service.select(service.principal(req.user),req.body.connection,req.body.capability))));
studioRouter.put(['/studio/ai/capacities','/studio/ai/capacities/intent/:capabilities'],modern,wrap(async(req,res)=>res.json(await service.capacities(service.principal(req.user),req.body,parseCapacityIntent(req.params.capabilities)))));
studioRouter.put('/studio/ai/routing',modern,wrap(async(req,res)=>res.json(await service.routing(service.principal(req.user),req.body))));
studioRouter.get('/studio/ai/operations/:id',modern,wrap(async(req,res)=>res.json(await service.inspectOperation(service.principal(req.user),req.params.id))));
studioRouter.get('/studio/email',modern,wrap(async(req,res)=>res.json(service.smtpStatus(req.user))));
studioRouter.post('/studio/email/test',modern,wrap(async(req,res)=>res.json(await service.smtpTest(req.user,req.studioSession,req.body?.requestId))));
studioRouter.post('/studio/ai/native',modern,wrap(async(req,res)=>{const model=nativeConfig.requireLlm(),id=nativeConfig.llm.vendor+':'+model.model;if(req.body?.capability!=='text'||req.body?.id!==id)throw service.fault('Choose the configured app text model.');await service.setMode(service.principal(req.user),'app','text');res.json({ok:true});}));
studioRouter.post('/studio/ai/disconnect',modern,wrap(async(req,res)=>{await service.disconnect(service.principal(req.user));res.json({ok:true});}));
studioRouter.use((error,req,res,next)=>{if(res.headersSent)return next(error);res.status(error.status||500).json({error:error.expose?error.message:'Shared services are temporarily unavailable.',code:error.code||'STUDIO_SERVICE'});});
export const {startStudioLogin,finishStudioLogin}=createStudioLogin({config,users,store,service,sessions:{STUDIO_COOKIE,studioCookieOptions,issueStudioSession,resolveStudioSession}});

