import { randomBytes, createHash } from 'node:crypto';
export function createStudioSessions({store,users,now=Date.now,validateBinding,revokeBinding}) {
const hash=value=>createHash('sha256').update(value).digest('hex');
const STUDIO_COOKIE = 'ob_session';
const studioCookieOptions = {httpOnly:true,secure:true,sameSite:'lax',path:'/'};
const path = digest => 'studio/v1/sessions/' + digest + '.json';
async function issueStudioSession(user, {studioBound=false,expiresAt}={}) {
  if(studioBound && (!Number.isFinite(expiresAt) || expiresAt<=now() || expiresAt>now()+43200000)) throw Object.assign(Error('Invalid central session expiry'),{status:401,expose:true});
  const token = randomBytes(32).toString('base64url'), digest = hash(token);
  await store.mutate(path(digest), null, old => {
    if (old) throw Error('Session collision');
    return {userId:user.id,expires:studioBound?expiresAt:now()+30*86400000,revoked:false,...(studioBound?{studioBound:true}:{})};
  });
  return {token,digest};
}
async function attachStudioSession(req,res,next) {
  const token = req.cookies?.[STUDIO_COOKIE];
  if (!token) return next();
  // A supplied opaque session must never fall back to a legacy bearer identity.
  req.userId = null; req.user = null;
  const anonymous=()=>typeof req.path==='string' && req.path.startsWith('/api/') && req.path!=='/api/auth/me'
    ? res.status(401).json({error:'Sign in again before continuing.',code:'STUDIO_REQUIRED'}) : next();
  try {
    // Public shell, factsheets and static previews remain available during an
    // auth outage. Only API callers need application identity attached here.
    if (typeof req.path === 'string' && (!req.path.startsWith('/api/') || /^\/api\/auth\/(?:config|logout|google\/start|studio\/|oauth\/callback)/.test(req.path))) return next();
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return anonymous();
    const digest = hash(token), resolved = await resolveStudioSession(digest,{details:true});
    if (!resolved) return anonymous();
    const {user,bound}=resolved;
    if (resolved.linkedEmail) req.studioLinkedEmail=true;
    req.userId = user.id; req.user = user; req.studioSession = digest; req.studioBound=bound;
    next();
  } catch(error) { next(error); }
}
async function resolveStudioSession(digest,{details=false}={}) {
  if (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) return null;
  const session = await store.get(path(digest));
  if (!session || session.revoked || !Number.isFinite(session.expires) || session.expires <= now()) return null;
  const user = await users.getById(session.userId);
  if (!user || String(user.id) !== String(session.userId) || user.disabled || user.deleted || user.accessRevoked || ['disabled','banned','deleted'].includes(user.status)) return null;
  if (session.studioBound) {
    if (!validateBinding) return null;
    const verified=await validateBinding(digest,user);
    if (verified?.googleSub) {
      const index=subject=>'studio/v1/identities/'+hash(user.studioIdentity.issuer+'\0'+subject)+'.json';
      const google=await store.get(index(verified.googleSub));
      if (!google || String(google.userId)!==String(user.id) || await store.get(index(verified.subject)) ||
          (await users.findByEmail(user.email.toLowerCase()))?.id!==user.id) return null;
      return details?{user,bound:true,linkedEmail:true}:user;
    }
    if (!verified) {
      await store.mutate(path(digest),null,old=>old?{...old,revoked:true}:null);
      return null;
    }
  }
  return details?{user,bound:session.studioBound===true}:user;
}
async function revokeStudioSession(req,res,scope='application') {
  if (!['application','studio'].includes(scope)) throw Object.assign(Error('Unknown logout scope'),{status:400,expose:true});
  const token = req.cookies?.[STUDIO_COOKIE];
  if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
    const digest=hash(token), record=await store.get(path(digest));
    if(scope==='studio') {
      if(!record?.studioBound || !revokeBinding) throw Object.assign(Error('This legacy session cannot sign out of Studio.'),{status:409,expose:true});
      if(!await resolveStudioSession(digest))throw Object.assign(Error('An active application session is required.'),{status:409,expose:true});
      await revokeBinding(digest,record.userId,scope);
    }
    await store.mutate(path(digest),null,old=>old?{...old,revoked:true}:null);
    if(scope==='application' && record?.studioBound && revokeBinding) {
      // A remote outage cannot restore an already-revoked local opaque session.
      try { await revokeBinding(digest,record.userId,scope); } catch {}
    }
  } else if(scope==='studio') {
    throw Object.assign(Error('A bound Studio session is required.'),{status:409,expose:true});
  }
  res.clearCookie(STUDIO_COOKIE,studioCookieOptions);
}

return {STUDIO_COOKIE,studioCookieOptions,issueStudioSession,attachStudioSession,revokeStudioSession,resolveStudioSession};
}


