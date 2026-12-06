import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashKey, registerHashes } from '../server/i18n.js';
import store from '../server/store/gcs.js';

test('forged hashes, malformed values and excessive batches fail before storage', async () => {
  const original = store.mutate;
  let writes = 0;
  store.mutate = async () => { writes++; };
  try {
    for (const items of [{}, [{ hash: '__proto__', en: 'pollution' }], [{ hash: hashKey('Existing'), en: 'Different' }], [{ en: 42 }], [{ en: 'x'.repeat(2001) }], Array.from({ length: 301 }, () => ({ en: 'Large' }))]) {
      await assert.rejects(registerHashes(items), { status: 400 });
    }
    assert.equal(writes, 0);
  } finally { store.mutate = original; }
});

test('duplicate strings are added once with deterministic trim/hash semantics', async () => {
  const original = store.mutate;
  let document;
  store.mutate = async (key, initial, transform) => {
    assert.equal(key, 'i18n/registry.json');
    document = transform(initial);
    return document;
  };
  try {
    const hash = hashKey('Continue');
    const result = await registerHashes([{ en: ' Continue ' }, { en: 'Continue', hash }]);
    assert.deepEqual(result, [{ hash, en: 'Continue' }]);
    assert.deepEqual(document, { [hash]: { en: 'Continue' } });
  } finally { store.mutate = original; }
});

test('CAS retry discards abandoned new-string results and preserves another writer translations', async () => {
  const original = store.mutate, hash = hashKey('Continue');
  store.mutate = async (_key, initial, transform) => {
    transform(initial); // This write lost its generation precondition.
    const committed = transform({ [hash]: { en: 'Continue', zh: '继续' } });
    assert.equal(committed[hash].zh, '继续');
    return committed;
  };
  try {
    assert.deepEqual(await registerHashes([{ en: 'Continue', hash }]), [], 'loser must not regenerate a winner string');
  } finally { store.mutate = original; }
});
