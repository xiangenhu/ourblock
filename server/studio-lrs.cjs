'use strict';
// Outbound writes are pinned to Studio. The app's existing opt-ins and
// historical read settings stay at the caller, never in the request.
const { randomUUID } = require('node:crypto');
const gateway = 'https://oauth.skoonline.org/genai/services/';
const appId = 'ourblock';

function enabled(env = process.env) {
  const policy = (env.USE_SYSTEM_LRS ?? 'true').trim().toLowerCase();
  if (policy !== 'true') return false;
  try { authorization(env); return true; } catch { return false; }
}

function authorization(env) {
  if (env.USE_SYSTEM_LRS != null && env.USE_SYSTEM_LRS.trim().toLowerCase() !== 'true')
    throw new Error('Studio LRS delivery paused.');

  for (const prefix of ['SKO', 'PROXY']) {
    const id = env[prefix + '_CLIENT_ID'], secret = env[prefix + '_CLIENT_SECRET'];
    if (id && secret) return 'Basic ' + Buffer.from(id + ':' + secret).toString('base64');
  }
  throw new Error('Studio client credentials are unavailable.');
}

async function activity(input, { env = process.env, transport = fetch, timeout = 10000 } = {}) {
  const id = input.id ?? randomUUID();
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id))
    throw new Error('Invalid xAPI statement ID.');
  const url = gateway + 'activity/' + appId + '/statements?statementId=' + id;
  const headers = { 'Content-Type':'application/json', Authorization:authorization(env) };
  // Serialize once. An ambiguous response must never create another record.
  const body = JSON.stringify({ ...input, id });
  const signal = AbortSignal.timeout(timeout);
  for (let attempt = 0; attempt < 2; attempt++) {
    let response;
    try {
      response = await transport(url, { method:'PUT', redirect:'error', signal, headers, body });
    } catch {
      if (attempt || signal.aborted) throw new Error('Studio Activity delivery unavailable.');
      continue;
    }
    if (response.status === 204 && !response.redirected) return id;
    await response.body?.cancel?.().catch(() => {});
    if (attempt || signal.aborted || response.status < 500 || response.redirected)
      throw new Error('LRS request failed (' + response.status + ')');
  }
}

module.exports = { enabled, activity };
