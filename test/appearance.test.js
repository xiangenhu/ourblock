import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readAppearance, applyAppearance, watchAppearance } from '../public/js/appearance.js';

function fixture(value = 'glass') {
  const attributes = new Map(), values = new Map([['ob.theme', value]]), listeners = new Set();
  const media = { matches: false, addEventListener(_event, fn) { listeners.add(fn); }, removeEventListener(_event, fn) { listeners.delete(fn); } };
  return { attributes, values, media, listeners,
    doc: { documentElement: { setAttribute: (k, v) => attributes.set(k, v), removeAttribute: k => attributes.delete(k) } },
    win: { matchMedia: () => media }, storage: { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v) } };
}

test('existing glass preference is preserved; light/dark/system map to central tokens', () => {
  const f = fixture();
  for (const mode of ['light', 'dark', 'system', 'glass']) {
    assert.equal(applyAppearance(mode, f), mode);
    assert.equal(readAppearance(f.storage), mode);
    assert.equal(f.attributes.get('data-studio-theme'), mode === 'glass' ? 'light' : mode);
    assert.equal(f.attributes.get('data-mode'), mode === 'dark' ? 'dark' : 'light');
    assert.equal(f.attributes.has('data-theme'), mode === 'glass');
  }
});

test('system changes update native scheme without changing preference; cleanup removes listeners', () => {
  const f = fixture('system'), dispose = watchAppearance(f);
  assert.equal(f.attributes.get('data-mode'), 'light');
  f.media.matches = true;
  for (const fn of f.listeners) fn();
  assert.equal(f.attributes.get('data-mode'), 'dark');
  assert.equal(f.values.get('ob.theme'), 'system');
  applyAppearance('light', f);
  for (const fn of f.listeners) fn();
  assert.equal(f.attributes.get('data-mode'), 'light');
  dispose(); assert.equal(f.listeners.size, 0);
});

test('unknown preferences and unavailable private storage degrade to existing glass', () => {
  const f = fixture('invalid');
  assert.equal(readAppearance(f.storage), 'glass');
  assert.equal(applyAppearance('invalid', f), 'glass');
  f.storage = { getItem() { throw Error('private'); }, setItem() { throw Error('private'); } };
  assert.equal(readAppearance(f.storage), 'glass');
  assert.doesNotThrow(() => applyAppearance('dark', f));
});
