import {createHmac} from 'node:crypto';
export function sessionSigningKey(explicit, config) {
  if (explicit && explicit !== 'ourblock-dev-secret-change-me') return explicit;
  if (config.sko.enabled) {
    return createHmac('sha256',Buffer.from(config.sko.encryptionKey,'hex'))
      .update('ourblock/session-signing/v1').digest('hex');
  }
  // Retained only while the existing deployment is awaiting its approved binding.
  return 'ourblock-dev-secret-change-me';
}
