import { createHash } from 'node:crypto';

// Our Block data adapter. Central identity proof comes only from the verified
// server-side OAuth exchange, never from a browser email, role or SMTP listing.
export function createStudioIdentity({ users, store, issuer, provision }) {
  const reject = message => Object.assign(new Error(message), { status:409, code:'STUDIO_IDENTITY', expose:true });
  const same = (a, b) => a?.issuer === b.issuer && a?.subject === b.subject;
  const disabled = user => !user || user.disabled || user.deleted || user.accessRevoked || ['disabled','banned','deleted'].includes(user.status);
  const identityPath = identity => 'studio/v1/identities/' + createHash('sha256').update(identity.issuer + '\0' + identity.subject).digest('hex') + '.json';
  async function findOrCreateStudioAccount(incoming) {
    const wxKey = studioWechatKey(incoming);
    if(wxKey) incoming = { ...incoming, email:wxKey };
    if ((!wxKey && (!['google','email'].includes(incoming?.provider) || incoming.emailVerified !== true)) ||
        typeof incoming.sub !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(incoming.sub) ||
        typeof incoming.email !== 'string' || incoming.email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(incoming.email) ||
        incoming.issuer && incoming.issuer !== issuer) throw reject('A verified Studio identity is required.');
    const email = incoming.email.trim().toLowerCase();
    const identity = { issuer, subject:incoming.sub, provider:incoming.provider };
    const key = identityPath(identity), prior = await store.get(key);
    let user;
    if (prior) {
      user = await users.getById(prior.userId);
      if (disabled(user) || user.email?.toLowerCase() !== email) throw reject('The linked Our Block account needs review.');
      if (user.studioIdentity && !same(user.studioIdentity, identity)) throw reject('Account identity conflict.');
    } else {
      // The ordinary display list skips unreadable users and caps results. It is
      // not proof of unique ownership. Strict reads must fail closed for linking.
      const accounts = await users.all({ strict:true });
      const matches = accounts.filter(account => account.email?.trim().toLowerCase() === email || same(account.studioIdentity,identity));
      if (matches.length > 1) throw reject('Ambiguous account ownership requires review.');
      user = matches[0] || null;
      if (wxKey && user && !same(user.studioIdentity,identity)) throw reject('Account identity conflict.');
      const indexed = await users.findByEmail(email);
      if (user && indexed && String(user.id) !== String(indexed.id)) throw reject('Account index ownership conflict.');
      if (indexed && !user) throw reject('The account index could not be verified.');
      if (user && disabled(user)) throw reject('This Our Block account is unavailable.');
      if (user?.studioIdentity && !same(user.studioIdentity,identity)) throw reject('Account identity conflict.');
      if (user?.googleIdentity && !same(user.googleIdentity,identity)) throw reject('Google and email identities require explicit linking.');
      if (!user) user = await provision({ email, name:incoming.name, picture:incoming.picture, provider:incoming.provider });
      if (disabled(user) || user.email?.toLowerCase() !== email) throw reject('The Our Block account changed.');
      await store.mutate(key, null, current => {
        if (current && String(current.userId) !== String(user.id)) throw reject('Account identity ownership conflict.');
        return current || { userId:String(user.id), linkedAt:new Date().toISOString() };
      });
    }
    const linked = await store.mutate('db/users/' + user.id + '.json', null, current => {
      if (disabled(current) || current.email?.toLowerCase() !== email) throw reject('The Our Block account changed.');
      if (current.studioIdentity && !same(current.studioIdentity,identity)) throw reject('Account identity conflict.');
      if (current.googleIdentity && !same(current.googleIdentity,identity)) throw reject('Google and email identities require explicit linking.');
      // Keep ID, role, official verification, ownership, posts, points, home,
      // preferences and existing administrator configuration unchanged.
      return { ...current, studioIdentity:identity, emailVerified:!wxKey };
    });
    return linked;
  }
  return { findOrCreateStudioAccount };
}


// Only call with the server's authenticated Studio OAuth token response.
// Existing records need a case-insensitive lookup key. This reserved key
// cannot receive mail or establish mailbox ownership or a privileged role.
function studioWechatKey(user) {
  if (user?.provider !== 'wechat') {
    if (typeof user?.email === 'string' && user.email.trim().toLowerCase().endsWith('@wechat.invalid')) throw Error('Reserved Studio identity');
    return null;
  }
  if (user.authenticationMethod !== 'wechat' || user.appOrigin !== 'https://ourblock.xiangenhu.info' ||
      user.emailVerified !== false || user.email != null || user.id !== user.sub ||
      typeof user.sub !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(user.sub) ||
      Buffer.from(user.sub, 'base64url').toString('base64url') !== user.sub)
    throw Error('Invalid Studio WeChat identity');
  return 'wx-' + Buffer.from(user.sub, 'base64url').subarray(0, 24).toString('hex') + '@wechat.invalid';
}
