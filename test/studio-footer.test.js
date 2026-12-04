import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindFooter} from '../public/js/studio-binding.js';
const read = path => readFileSync(new URL('../'+path, import.meta.url),'utf8');
test('one persistent host, no legacy footer or old SDK, matched releases', () => {
  const html = read('public/index.html'), app = read('public/js/app.js'), css = read('public/css/styles.css');
  assert.equal(html.split('id="studio-footer-host"').length,2);
  assert.match(html, /id="app"[^]*id="studio-footer-host"/);
  assert.ok(html.includes('/sdk/studio.css'));
  assert.ok(read('public/js/studio-login.js').includes('/sdk/studio.js'));
  assert.doesNotMatch(html+app, /preview\.1/);
  assert.doesNotMatch(app+css, /land-foot/);
  assert.match(read('public/js/studio-login.js'),/\/api\/auth\/google\/start\?origin=/);
  assert.doesNotMatch(app,/mobileNav\(|mobileTop\(|langSwitcher\(|themeToggle\(/);
  assert.match(html,/id="studio-header-host" data-studio-header-host data-studio-header-reserve/);
});
function fixture() {
  const host={dataset:{}}, calls=[], events=new EventTarget();
  const doc={getElementById:()=>host,documentElement:{lang:'en'},location:{origin:'https://ourblock.skoonline.org'}};
  let destroyed=0;
  const sdk={mountStudioFooter(h,opts){assert.equal(h,host);calls.push(opts);return {destroy(){destroyed++;}}}};
  return {doc,host,calls,events,sdk,count:()=>destroyed};
}
test('native locale changes remount only when needed; duplicate mount ignored; cleanup',async()=>{
  const f=fixture(), b=await bindFooter(f.doc,f.events,async()=>f.sdk);
  assert.equal(f.host.dataset.studioMount,'ready');
  assert.equal(await bindFooter(f.doc,f.events,async()=>f.sdk),undefined);
  f.doc.documentElement.lang='zh';f.events.dispatchEvent(new Event('i18n:languagechange'));
  f.events.dispatchEvent(new Event('i18n:languagechange'));
  assert.deepEqual(f.calls.map(c=>c.language),['en','zh']);
  assert.equal(f.calls[1].appUrl,f.doc.location.origin);
  b.destroy();f.events.dispatchEvent(new Event('i18n:languagechange'));
  assert.equal(f.count(),2);assert.equal(f.host.dataset.studioMount,undefined);
});
test('gateway outage or missing API leaves native app usable',async()=>{
  const f=fixture();
  await bindFooter(f.doc,f.events,async()=>{throw Error('offline')});
  await bindFooter(f.doc,f.events,async()=>({...f.sdk,mountStudioFooter:undefined}));
  assert.equal(f.host.dataset.studioMount,undefined);assert.equal(f.calls.length,0);
});

test('canonical SDK pointers serve U01 copyright and directory', () => {
  assert.doesNotMatch(read('public/js/studio-binding.js'), /STUDIO_RELEASE/);
  const source = ['public/index.html','public/js/app.js','public/js/studio-binding.js'].map(read).join('\n');
  assert.doesNotMatch(source, /\/sdk\/v2\.0\.0-preview\.[12]\//);
  assert.ok(source.includes('/sdk/studio.css'));
  assert.ok(source.includes('/sdk/studio.js'));
});

