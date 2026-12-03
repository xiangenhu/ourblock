import { randomBytes, createHash } from 'node:crypto';
export function createStudioSessions({store,users,now=Date.now}) {
const hash=value=>createHash('sha256').update(value).digest('hex');
const STUDIO_COOKIE = 'ob_session';
const studioCookieOptions = {httpOnly:true,secure:true,sameSite:'lax',path:'/'};
const path = digest => 'studio/v1/sessions/' + digest + '.json';
async function issueStudioSession(user) {
  const token = randomBytes(32).toString('base64url'), digest = hash(token);
  await store.mutate(path(digest), null, old => {
    if (old) throw Error('Session collision');
    return {userId:user.id,expires:now()+30*86400000,revoked:false};
  });
  return {token,digest};
}
async function attachStudioSession(req,res,next) {
  const token = req.cookies?.[STUDIO_COOKIE];
  if (!token) return next();
  // A supplied opaque session must never fall back to a legacy bearer identity.
  req.userId = null; req.user = null;
  try {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return next();
    const digest = hash(token), user = await resolveStudioSession(digest);
    if (!user) return next();
    req.userId = user.id; req.user = user; req.studioSession = digest;
    next();
  } catch(error) { next(error); }
}
async function resolveStudioSession(digest) {
  if (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) return null;
  const session = await store.get(path(digest));
  if (!session || session.revoked || !Number.isFinite(session.expires) || session.expires <= now()) return null;
  const user = await users.getById(session.userId);
  return user && String(user.id) === String(session.userId) ? user : null;
}
async function revokeStudioSession(req,res) {
  const token = req.cookies?.[STUDIO_COOKIE];
  if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
    await store.mutate(path(hash(token)),null,old=>old?{...old,revoked:true}:null);
  }
  res.clearCookie(STUDIO_COOKIE,studioCookieOptions);
}

return {STUDIO_COOKIE,studioCookieOptions,issueStudioSession,attachStudioSession,revokeStudioSession,resolveStudioSession};
}

