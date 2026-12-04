import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/js/app.js',import.meta.url),'utf8');
const begin=source.indexOf('async function boot()'),end=source.indexOf('/* Theme:',begin);
const bootSource=source.slice(begin,end).replaceAll("import('https://oauth.skoonline.org/sdk/studio.js')",'loadStudio()');
async function run({profile={user:null,studioBound:false},outage=false,enabled=true,sdkUnavailable=false}={}){
 const calls=[],state={config:{},user:null};let renders=0,clears=0,headerMounts=0,footerMounts=0;
 const sdk={completeStudioSession:options=>calls.push({kind:'complete',options}),recognizeStudioSession:options=>{calls.push({kind:'recognize',options});return {status:options.sessionStatus==='anonymous'?'redirecting':'manual'};}};
 const context={state,api:{get:async path=>{if(path==='/api/auth/config')return {studioEnabled:enabled};if(outage)throw Error('503');return profile;},clearToken:()=>clears++},
  document:{},bindHeader:async()=>{headerMounts++;return {destroy(){}};},bindFooter:async()=>{footerMounts++;return {destroy(){}};},headerConfiguration(){},
  initI18n:async()=>{},defaultLang:()=> 'en',window:{addEventListener(){}},routeFromHash:()=>renders++,loadStudio:async()=>{if(sdkUnavailable)throw Error('SDK down');return sdk;}};
 await vm.runInNewContext(bootSource+';boot()',context);
 return {calls,state,renders,clears,headerMounts,footerMounts};
}
test('anonymous verified backend status uses canonical SDK and yields before rendering during navigation',async()=>{
 const r=await run();assert.equal(r.calls[0].kind,'recognize');assert.equal(r.calls[0].options.sessionStatus,'anonymous');
 assert.equal(r.calls[0].options.startUrl,'/api/auth/studio/recognize');assert.equal(r.renders,0);assert.equal(r.clears,1);
 assert.equal(r.headerMounts,0);assert.equal(r.footerMounts,0);
});
test('verified opaque session clears obsolete bearer transport and navigation guards without another login',async()=>{
 const r=await run({profile:{user:{id:10,role:'resident'},studioBound:true}});
 assert.equal(r.calls.length,1);assert.equal(r.calls[0].kind,'complete');assert.equal(r.clears,1);assert.equal(r.renders,1);
 assert.equal(r.state.studioBound,true);assert.equal(r.headerMounts,1);assert.equal(r.footerMounts,1);
});
test('auth outage never becomes anonymous recognition and SDK outage preserves manual native navigation',async()=>{
 const r=await run({outage:true});assert.equal(r.calls[0].options.sessionStatus,'unavailable');assert.equal(r.renders,1);assert.equal(r.clears,0);
 const missing=await run({sdkUnavailable:true});assert.equal(missing.calls.length,0);assert.equal(missing.renders,1);
 const disabled=await run({enabled:false});assert.equal(disabled.calls.length,0);assert.equal(disabled.renders,1);
});
