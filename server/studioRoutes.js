import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { requireAuth } from './auth.js';
import { studioConfig as config } from './studioConfig.js';
import { users } from './store/repo.js';
import store from './store/gcs.js';
import { STUDIO_COOKIE, studioCookieOptions, issueStudioSession, resolveStudioSession } from './studioSessions.js';
import * as service from './studioService.js';
import {createStudioLogin} from './studioLoginCore.js';
const wrap = fn => (req,res,next) => Promise.resolve(fn(req,res)).catch(next);
export const studioRouter = Router();
studioRouter.use((req,res,next)=>/^\/studio(?:\/|$)|^\/ai\/callback$/.test(req.path)?next():next('router'));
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
  res.type('html').send('<!doctype html><title>AI setup</title><p id="sko-link-result" data-result="'+(connected?'connected':'connection-failed')+'">'+(connected?'Connected. Close this panel to return.':'Connection failed. Close this panel and start again.')+'</p>');
});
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
  try {
    const nonce=randomBytes(32).toString('base64url');
    const handoff=await service.handoff(req.user,req.studioSession,nonce);
    res.cookie(aiCookie,nonce,{...aiCookieOptions,maxAge:600000});
    res.json({handoff});
  }
  catch(error) { if(error.code==='AI_LOGIN_REQUIRED') return res.json({loginUrl:'/api/auth/google/start'}); throw error; }
}));
studioRouter.put('/studio/ai/selection',modern,wrap(async(req,res)=>res.json(await service.select(service.principal(req.user),req.body.connection,req.body.capability))));
studioRouter.post('/studio/ai/disconnect',modern,wrap(async(req,res)=>{await service.disconnect(service.principal(req.user));res.json({ok:true});}));
export const {startStudioLogin,finishStudioLogin}=createStudioLogin({config,users,store,service,sessions:{STUDIO_COOKIE,studioCookieOptions,issueStudioSession,resolveStudioSession}});

