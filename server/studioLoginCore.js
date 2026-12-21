import { randomBytes } from 'node:crypto';
import { createStudioIdentity } from './studioIdentityCore.js';
import { SSO_ATTEMPT_COOKIE, SSO_SUPPRESS_COOKIE, SSO_RETURN_COOKIE, studioReturnPath, rememberStudioDestination, rememberedStudioDestination } from './studioLoginPolicy.js';

export function createStudioLogin({config,users,store,service,sessions}) {
const {STUDIO_COOKIE,studioCookieOptions,issueStudioSession,resolveStudioSession}=sessions;
const nonceCookie='ob_sko_login';
async function startStudioLogin(req,res,next,{automatic=false,method='google'}={}){
  res.set({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'});
  try{
    if(!config.sko.enabled)return res.status(503).send('Studio sign-in is not configured.');
    const requested=req.query.returnTo;
    const returnPath=requested===undefined?(rememberedStudioDestination(service,req.cookies?.[SSO_RETURN_COOKIE])||'/#/near'):studioReturnPath(requested);
    if(!returnPath)return res.status(400).send('Invalid application destination.');
    res.cookie(SSO_RETURN_COOKIE,rememberStudioDestination(service,returnPath),{...studioCookieOptions,path:'/api/auth',maxAge:1800000});
    if(automatic){
      if(req.get('Sec-Fetch-Dest')!=='document'||req.get('Sec-Fetch-Mode')!=='navigate')return res.status(400).send('Open Our Block in its own tab to sign in.');
      if(req.cookies?.[SSO_SUPPRESS_COOKIE]||req.cookies?.[SSO_ATTEMPT_COOKIE])return res.redirect('/#/login');
      res.cookie(SSO_ATTEMPT_COOKIE,'1',{...studioCookieOptions,maxAge:600000});
      const current=req.cookies?.[STUDIO_COOKIE];
      if(current&&/^[A-Za-z0-9_-]{43}$/.test(current)&&await resolveStudioSession(service.hash(current)))return res.redirect(returnPath);
    }
    const nonce=randomBytes(32).toString('hex');
    res.cookie(nonceCookie,nonce,{...studioCookieOptions,maxAge:600000});
    const tx=await service.begin('login',nonce,nonce,{returnPath,automatic,method});
    // expected_email belongs to the separate AI consent renewal flow. Ordinary
    // Studio authentication must reuse the authoritative central session.
    const data=await service.proxy('/services/oauth/start',{body:{...tx,...(automatic?{prompt:'none'}:req.query.prompt==='select_account'?{prompt:'select_account'}:{}),...(method==='email'?{login_method:'email'}:{})}});
    const url=new URL(data.url);if(url.origin!==config.sko.origin)throw Error('Unexpected sign-in destination');
    res.redirect(url.href);
  }catch(error){if(automatic)return res.redirect('/#/login?error=unavailable');next(error);}
}
async function finishStudioLogin(req,res,upsertUser){
  res.set({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'});
  try{
    const nonce=req.cookies?.[nonceCookie];
    if(typeof nonce!=='string'||! /^[a-f0-9]{64}$/.test(nonce))throw Error('Invalid response');
    const tx=await service.consume('login',req.query.state,nonce,nonce);
    res.clearCookie(nonceCookie,studioCookieOptions);
    if(req.query.error){
      if(tx.extra.automatic&&req.query.error==='login_required'&&!req.query.code){
        res.clearCookie(SSO_ATTEMPT_COOKIE,studioCookieOptions);
        return res.redirect('/#/login');
      }
      throw Error('Authentication did not complete');
    }
    if(typeof req.query.code!=='string'||!req.query.code||req.query.code.length>256)throw Error('Invalid response');
    const result=await service.proxy('/services/oauth/token',{body:{code:req.query.code,redirect_uri:service.callback('login'),code_verifier:tx.verifier}});
    const u=result.user;
    const seconds=Number(result.studio_expires_in);
    if(!result.sso_receipt||!Number.isFinite(seconds)||seconds<=0||seconds>43200||!/^[A-Za-z0-9_-]{43}$/.test(result.studio_session||''))throw Error('Central Studio session required');
    const verified=await service.proxy('/services/oauth/introspect',{body:{studio_session:result.studio_session}});
    if(verified.active!==true||verified.iss!==config.sko.origin||verified.aud!==config.sko.clientId||verified.sub!==u?.sub||!Number.isFinite(verified.exp)||verified.exp*1000<=Date.now())throw Error('Central Studio identity is invalid');
    const identity=createStudioIdentity({users,store,issuer:config.sko.origin,provision:upsertUser});
    const existing=tx.extra.method==='email' && !tx.extra.automatic ? await identity.linkedGoogleOwner(u,verified) : null;
    const user=existing || await identity.findOrCreateStudioAccount(u);
    const session=await issueStudioSession(user,{studioBound:true,expiresAt:Date.now()+seconds*1000});
    const expires=await service.saveStudioBinding(session.digest,user,result,!!existing);
    if(!existing)await service.saveReceipt(session.digest,String(user.id),result.sso_receipt,result.sso_expires_in);
    // Remove the pre-migration JWT cookie. Modern browser sessions carry only an
    // opaque HttpOnly application cookie; the central handle stays encrypted.
    res.clearCookie('ob_token');
    res.clearCookie(SSO_ATTEMPT_COOKIE,studioCookieOptions);
    res.clearCookie(SSO_SUPPRESS_COOKIE,studioCookieOptions);
    res.clearCookie(SSO_RETURN_COOKIE,{...studioCookieOptions,path:'/api/auth'});
    const previous=req.cookies?.[STUDIO_COOKIE];if(previous&&/^[A-Za-z0-9_-]{43}$/.test(previous)&&previous!==session.token)await store.mutate('studio/v1/sessions/'+service.hash(previous)+'.json',null,old=>old?{...old,revoked:true}:null);
    res.cookie(STUDIO_COOKIE,session.token,{...studioCookieOptions,maxAge:Math.max(0,expires-Date.now())});
    res.redirect(studioReturnPath(tx.extra.returnPath)||'/#/near');
  }catch{res.redirect('/#/login?error=oauth');}
}



return {startStudioLogin,finishStudioLogin};
}

