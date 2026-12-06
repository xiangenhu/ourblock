import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const operations = { text: 'text.generate', vision: 'image.understand', speech: 'audio.synthesize' };
const tiers = { classify: 'easy', compose: 'medium', 'compose-style': 'medium', 'resolution-story': 'medium', help: 'medium', i18n: 'easy', health: 'easy' };
const invalid = () => Object.assign(new Error('The application AI requirements need a valid manifest and matching execution adapter.'), { status: 503, code: 'AI_REQUIREMENTS' });
let cached;
const only = (object, fields) => object && typeof object === 'object' && !Array.isArray(object) && Object.keys(object).every(key => fields.includes(key));

// Strict app adapter validation; the central JSON Schema is also checked independently.
export function validateRequirements(manifest) {
  if (!only(manifest, ['schemaVersion', 'appId', 'revision', 'allowedAccessModes', 'capabilities']) || manifest.schemaVersion !== '1.0.0' || manifest.appId !== 'ourblock' || !Number.isSafeInteger(manifest.revision) || manifest.revision < 1 ||
      !Array.isArray(manifest.allowedAccessModes) || !manifest.allowedAccessModes.length || new Set(manifest.allowedAccessModes).size !== manifest.allowedAccessModes.length || manifest.allowedAccessModes.some(mode => !['studio', 'byok', 'custom'].includes(mode)) ||
      !Array.isArray(manifest.capabilities) || new Set(manifest.capabilities.map(c => c?.id)).size !== manifest.capabilities.length) throw invalid();
  for (const c of manifest.capabilities) {
    if (!only(c, ['id', 'operation', 'required', 'feature', 'purpose', 'inputModalities', 'outputModalities', 'taskTiers', 'constraints', 'dependencies']) || !Object.hasOwn(operations, c.id) || c.operation !== operations[c.id] || typeof c.required !== 'boolean' || !c.feature ||
        !only(c.purpose, ['en', 'zh']) || typeof c.purpose.en !== 'string' || !c.purpose.en || typeof c.purpose.zh !== 'string' || !c.purpose.zh || !Array.isArray(c.taskTiers) || !c.taskTiers.length || new Set(c.taskTiers).size !== c.taskTiers.length || c.taskTiers.some(tier => !['easy', 'medium', 'complex'].includes(tier)) ||
        !Array.isArray(c.inputModalities) || !Array.isArray(c.outputModalities) || !only(c.constraints, ['contextTokens', 'outputTokens', 'structuredOutput', 'reasoning', 'streaming', 'fileFormats', 'durationSeconds']) || !Array.isArray(c.dependencies) || c.dependencies.some(id => !manifest.capabilities.some(other => other.id === id))) throw invalid();
    const modalities = { text: [['text'], ['text']], vision: [['text', 'image'], ['text']], speech: [['text'], ['audio']] }[c.id];
    if (JSON.stringify(c.inputModalities) !== JSON.stringify(modalities[0]) || JSON.stringify(c.outputModalities) !== JSON.stringify(modalities[1])) throw invalid();
    if (c.id !== 'speech' && (!Number.isSafeInteger(c.constraints.outputTokens) || c.constraints.outputTokens < 1 || c.constraints.outputTokens > 1000000)) throw invalid();
  }
  return manifest;
}

export function appRequirements() {
  if (!cached) {
    const raw = readFileSync(new URL('../ai-capabilities.json', import.meta.url), 'utf8');
    const manifest = validateRequirements(JSON.parse(raw));
    cached = { manifest, contentHash: createHash('sha256').update(raw).digest('hex') };
  }
  return structuredClone(cached);
}

// Callers supply a feature, never an entitlement/model/payer from browser JSON.
export function resolveRequirement({ feature, image, maxTokens }, manifest = appRequirements().manifest) {
  validateRequirements(manifest);
  const tier = tiers[feature];
  if (!tier || (image && !['compose', 'compose-style'].includes(feature))) throw invalid();
  const capability = manifest.capabilities.find(c => c.id === (image ? 'vision' : 'text'));
  const taskTier = image ? 'medium' : tier;
  if (!capability || !capability.taskTiers.includes(taskTier) || !Number.isSafeInteger(maxTokens) || maxTokens < 1 || maxTokens > capability.constraints.outputTokens) throw invalid();
  if (image && !capability.constraints.fileFormats?.includes(image.mediaType)) throw invalid();
  return { capabilityId: capability.id, operation: capability.operation, taskTier, manifestRevision: manifest.revision };
}

export function requirementsResponse(_req, res) {
  res.set('Cache-Control', 'no-store');
  try { res.json(appRequirements()); }
  catch { res.status(503).json({ error: 'AI requirements are temporarily unavailable.' }); }
}
