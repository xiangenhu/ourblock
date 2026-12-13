import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bindGoogleSignIn } from '../public/js/studio-login.js';
const flush = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
  const win = new EventTarget(), calls = [], updates = [], navigations = [];
  let destroyed = 0;
  win.location = { origin: 'https://ourblock.xiangenhu.info', assign: url => navigations.push(url) };
  const host = { isConnected: true, children: [], replaceChildren(...children) { this.children = children; } };
  const doc = { documentElement: { lang: 'en' }, createElement: () => {
    const node = new EventTarget(); node.textContent = ''; return node;
  } };
  const sdk = { mountLogin(h, options) {
    assert.equal(h, host); calls.push(options);
    return { update: o => updates.push(o.language), destroy() { destroyed++; } };
  } };
  return { win, host, doc, sdk, calls, updates, navigations, destroyed: () => destroyed };
}
test('central UI receives current app identity/locale; only native start route is used', async () => {
  const f = fixture();
  const b = bindGoogleSignIn(f.host, { ...f, load: async () => f.sdk });
  await flush();
  assert.equal(f.calls[0].appName, 'Our Block');
  assert.equal(f.calls[0].language, 'en');
  assert.equal(f.calls[0].t('Google sign-in'), 'Our Block');
  f.calls[0].onSignIn('google');
  assert.equal(f.navigations[0], '/api/auth/google/start?origin=https%3A%2F%2Fourblock.xiangenhu.info');
  f.calls[0].onSignIn('email');assert.equal(f.navigations[1],'/api/auth/studio/email');const abort=new AbortController();abort.abort();f.calls[0].onSignIn('google',{signal:abort.signal});assert.equal(f.navigations.length,2);
  f.doc.documentElement.lang = 'vi';
  f.win.dispatchEvent(new Event('i18n:languagechange'));
  assert.deepEqual(f.updates, ['vi']);
  b.destroy(); b.destroy();
  f.calls[0].onSignIn('google');
  f.win.dispatchEvent(new Event('i18n:languagechange'));
  assert.equal(f.navigations.length, 2); assert.equal(f.destroyed(), 1);
  assert.deepEqual(f.updates, ['vi']);
});
test('leaving the form while SDK loads cancels mounting; late language change is respected', async () => {
  const f = fixture(); let resolve;
  const b = bindGoogleSignIn(f.host, { ...f, load: () => new Promise(r => resolve = r) });
  b.destroy(); resolve(f.sdk); await flush();
  assert.equal(f.calls.length, 0);
  let finish;
  const c = bindGoogleSignIn(f.host, { ...f, load: () => new Promise(r => finish = r) });
  f.doc.documentElement.lang = 'zh'; finish(f.sdk); await flush();
  assert.equal(f.calls[0].language, 'zh'); c.destroy();
});
test('SDK outage exposes retry without falling back to native Google UI', async () => {
  const f = fixture(); let attempts = 0;
  const b = bindGoogleSignIn(f.host, { ...f, load: async () => {
    if (++attempts === 1) throw Error('offline'); return f.sdk;
  } });
  await flush();
  assert.equal(f.calls.length, 0); assert.equal(f.navigations.length, 0);
  assert.equal(f.host.children[1].textContent, 'Retry Google sign-in');
  f.host.children[1].dispatchEvent(new Event('click')); await flush();
  assert.equal(attempts, 2); assert.equal(f.calls.length, 1); b.destroy();
});
test('SPA disposes the binding on route and form changes; obsolete Google artwork is gone', () => {
  const app = readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
  assert.match(app, /function routeFromHash\(\) \{\s*activeGoogleBinding\?\.destroy\(\)/);
  assert.match(app, /const mount = \(\) => \{\s*activeGoogleBinding\?\.destroy\(\)/);
  assert.ok(app.includes('activeGoogleBinding = bindGoogleSignIn(googleHost, { t, central:state.config.studioEnabled })'));
  assert.doesNotMatch(app, /GOOGLE_G|mountGoogleSignIn/);
  assert.ok(app.includes("${state.config.studioEnabled ? '' : forms[mode]}"));
});

test('SDK without locale update API remounts with native translations', async () => {
  const f = fixture(); let locale = 'en';
  const sdk = { mountLogin(h, options) {
    f.calls.push(options); return { destroy() {} };
  } };
  const b = bindGoogleSignIn(f.host, { ...f, load: async () => sdk, t: text => locale + ':' + text });
  await flush();
  assert.equal(f.calls[0].t('Continue with Google'), 'en:Continue with Google');
  locale = 'vi'; f.doc.documentElement.lang = locale;
  f.win.dispatchEvent(new Event('i18n:languagechange'));
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[1].language, 'vi');
  assert.equal(f.calls[1].t('Continue with Google'), 'vi:Continue with Google');
  b.destroy();
});

