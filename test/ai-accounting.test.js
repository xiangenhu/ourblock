import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeEntry, normalizeUsage } from '../server/llm/accounting.js';

test('native, gateway and legacy personal token fields record the same measured usage', () => {
  for (const usage of [{ prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 }, { inputTokens: 120, outputTokens: 30 }, { prompt: 120, completion: 30 }]) {
    const result = mergeEntry(null, { feature: 'compose', vendor: 'test', model: 'fixture', usage });
    assert.equal(result.promptTokens, 120);
    assert.equal(result.completionTokens, 30);
    assert.equal(result.totalTokens, 150);
    assert.equal(result.unknownUsageCalls, 0);
  }
});

test('missing, partial, invalid and zero usage remain distinct, preserving provider totals', () => {
  assert.deepEqual(normalizeUsage(), { prompt: null, completion: null, total: null, complete: false });
  assert.deepEqual(normalizeUsage({ prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }), { prompt: 0, completion: 0, total: 0, complete: true });
  assert.equal(normalizeUsage({ prompt_tokens: -1, completion_tokens: 2 }).total, null);
  assert.equal(normalizeUsage({ prompt_tokens: '10', completion_tokens: 2 }).prompt, null);
  assert.equal(normalizeUsage({ prompt_tokens: NaN, completion_tokens: 2 }).prompt, null);
  assert.equal(normalizeUsage({ total_tokens: 25 }).total, 25);
  assert.equal(normalizeUsage({ prompt_tokens: 10, completion_tokens: 5, total_tokens: 18 }).total, 18);
});

test('rollups preserve existing known totals and mark newly unknown coverage without prompt contents', () => {
  let result = mergeEntry(null, { feature: 'help', usage: { prompt_tokens: 10, completion_tokens: 2 } });
  result = mergeEntry(result, { feature: 'help', usage: {} });
  result = mergeEntry(result, { feature: 'help', usage: { prompt_tokens: 5 } });
  assert.equal(result.calls, 3);
  assert.equal(result.promptTokens, 15);
  assert.equal(result.completionTokens, 2);
  assert.equal(result.totalTokens, 12);
  assert.equal(result.unknownUsageCalls, 2);
  assert.equal(result.unknownTotalUsageCalls, 2);
  assert.equal(result.features.help.byModel['unknown:unknown'].unknownUsageCalls, 2);
  assert.doesNotMatch(JSON.stringify(result), /promptContent|apiKey|systemPrompt/);
});
