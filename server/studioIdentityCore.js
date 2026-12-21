import { createHash } from 'node:crypto';

// Our Block data adapter. Central identity proof comes only from the verified
// server-side OAuth exchange, never from a browser email, role or SMTP listing.
export function createStudioIdentity({ users, store, issuer, provision }) {
  const reject = message => Object.assign(new Error(message), { status:409, code:'STUDIO_IDENTITY', expose:true });
  const same = (a, b) => a?.issuer === b.issuer && a?.subject === b.subject;
  const disabled = user => !user || user.disabled || user.deleted || user.accessRevoked || ['disabled','banned','deleted'].includes(user.status);
  const identityPath = identity => 'studio/v1/identities/' + createHash('sha256').update(identity.issuer + '\0' + identity.subject).digest('hex') + '.json';
  async function findOrCreateStudioAccount(incoming) {
    if (!['google','email'].includes(incoming?.provider) || incoming.emailVerified !== true ||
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
      return { ...current, studioIdentity:identity, emailVerified:true };
    });
    return linked;
  }
  // This path only reads the existing owner. A regular email binding wins.
  async function linkedGoogleOwner(incoming, verified) {
    if (issuer!=='https://oauth.skoonline.org' || incoming?.provider!=='email' || incoming.emailVerified!==true ||
        incoming.issuer && incoming.issuer!==issuer || typeof incoming.email!=='string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(incoming.email) ||
        typeof incoming.sub!=='string' || !/^[\w-]{43}$/.test(incoming.sub) || typeof incoming.linked_google_sub!=='string' ||
        !/^[a-f0-9]{64}$/.test(incoming.linked_google_sub) || verified.provider!=='email' ||
        verified.linked_google_sub!==incoming.linked_google_sub) return null;
    if (await store.get(identityPath({issuer,subject:incoming.sub}))) return null;
    const google={issuer,subject:incoming.linked_google_sub}, index=await store.get(identityPath(google));
    if (!index) return null;
    const email=incoming.email.toLowerCase(), user=await users.getById(index.userId);
    const indexed=await users.findByEmail(email), accounts=await users.all({strict:true});
    const candidates=accounts.filter(a=>a.email?.trim().toLowerCase()===email || same(a.studioIdentity,google));
    if (disabled(user) || user.email?.toLowerCase()!==email || String(user.id)!==String(index.userId) ||
        indexed?.id!==user.id || candidates.length!==1 || candidates[0].id!==user.id ||
        !same(user.studioIdentity,google) || user.studioIdentity.provider!=='google' ||
        (user.googleIdentity && !same(user.googleIdentity,google))) throw reject('Account identity conflict.');
    return user;
  }
  return { findOrCreateStudioAccount, linkedGoogleOwner };
}
