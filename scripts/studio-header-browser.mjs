// Native UI fixtures only. Production authentication and private GCS are separate.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import express from 'express';
const {chromium}=await import(pathToFileURL(process.env.STUDIO_BROWSER_DRIVER).href);
const serverApp=express();serverApp.use(express.json());
let signedIn=true,failLogout=false;const logouts=[],paid=[];
const user={id:501,name:'Native UI fixture',email:'fixture@example.test',role:'resident',isAdmin:false,level:1,levelTitle:'Neighbour',pointsEarned:0,badges:[]};
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,16);
serverApp.get('/api/auth/config',(_req,res)=>res.json({studioEnabled:true,googleEnabled:true,gatewayEnabled:false,mapProvider:'none',geoCountry:'NZ'}));
serverApp.get('/api/auth/me',(_req,res)=>res.json({user:signedIn?user:null,studioBound:signedIn}));
serverApp.get('/api/auth/settings',(_req,res)=>res.json({account:user,appModels:{models:[],current:null}}));
serverApp.post('/api/auth/logout',(req,res)=>{if(failLogout)return res.status(503).json({error:'Fixture logout unavailable'});signedIn=false;logouts.push(req.body.scope);res.json({ok:true});});
serverApp.get('/api/studio/config',(_req,res)=>res.json({enabled:true,origin:'https://oauth.skoonline.org'}));
serverApp.get('/api/studio/ai/settings',(_req,res)=>res.json({configured:true,linked:false,requiresLogin:false,providers:[],defaults:{}}));
serverApp.get('/api/config/help-hover',(_req,res)=>res.json({enabled:true,autoOpen:false,dwellMs:60000}));
serverApp.get('/api/i18n/dict/:lang',(req,res)=>res.json({dict:req.params.lang==='zh'?{[hash('Civic wellbeing')]:'社区福祉',[hash('Near Me')]:'我附近'}:{}}));
serverApp.use('/api',(req,res)=>{
 if(/^\/(?:help\/ask|tts|ai\/describe|studio\/ai\/(?:link|disconnect|selection))/.test(req.path)&&req.method!=='GET')paid.push(req.path);
 res.json({ok:true,dict:{},posts:[],pins:[],items:[],styles:[],requests:[],top:[],stats:{},level:1,levelTitle:'Neighbour'});
});
serverApp.use(express.static(fileURLToPath(new URL('../public/',import.meta.url))));
const server=serverApp.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
await mkdir('u04-native-evidence',{recursive:true});
try{
 for(const width of [1280,768,390,320]){
  signedIn=true;const errors=[];
  const context=await browser.newContext({viewport:{width,height:900},isMobile:width<600,hasTouch:width<600,locale:'en-US'});
  await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin==='https://oauth.skoonline.org'&&url.pathname.startsWith('/sdk/'))return route.fallback();return url.origin===origin?route.continue():route.abort();});
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/?lang=en#/capture');
  const header=page.locator('header[data-studio-header="u04"]');await header.waitFor({timeout:60000});
  await page.locator('footer.studio-footer').waitFor();
  await page.locator('.capture-view input[name="title"]').fill('An observation kept in this workspace');
  assert.equal(await header.count(),1);assert.equal(await page.locator('.rail,.mobile-top,.land-top,.pnav,.lang-switch,.theme-toggle,#cx-help-chip').count(),0);
  const fit=async()=>{const g=await page.evaluate(()=>({inner:innerWidth,document:document.documentElement.scrollWidth}));assert(g.inner<=width+1&&g.document<=width+1,JSON.stringify(g));};await fit();
  console.log('STEP '+'help'+' '+width);
  const help=header.locator('[data-studio-focus="Help"]');await help.click();
  await page.locator('#cx-help-card.open').waitFor();assert.deepEqual(await page.evaluate(()=>{const s=window.contextualHelp.state();return {page:s.lastViewName,snippet:s.lastElementSnippet,location:s.lastLocationKey};}),{page:'capture',snippet:'',location:'loc:studio-header'});await page.locator('#cxh-close').click();
  assert(await help.evaluate(n=>n.getRootNode().activeElement===n));
  const title=page.locator('input[name="title"]');await title.focus();await page.keyboard.press('Shift');await page.keyboard.press('Shift');assert.equal(await page.locator('#cx-help-card.open').count(),0,'typing must not open Help');
  await help.focus();await page.keyboard.press('Shift');await page.keyboard.press('Shift');await page.locator('#cx-help-card.open').waitFor();await page.keyboard.press('Escape');
  assert.equal(await title.inputValue(),'An observation kept in this workspace','Help must preserve capture draft');
  console.log('STEP '+'appearance'+' '+width);
  const theme=header.locator('[data-studio-focus="Appearance"]');await theme.click();await header.getByRole('combobox').selectOption('light');assert.equal(await page.evaluate(()=>localStorage.getItem('ob.theme')),'light');
  await theme.click();await header.getByRole('combobox').selectOption('dark');
  assert.equal(await page.locator('html').getAttribute('data-mode'),'dark');
  const inputColors=await title.evaluate(node=>({fg:getComputedStyle(node).color,bg:getComputedStyle(node).backgroundColor}));
  const luminance=color=>{const rgb=color.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;};
  const a=luminance(inputColors.fg),b=luminance(inputColors.bg),inputContrast=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  assert(inputContrast>=4.5,'native dark input text contrast');
  await page.screenshot({path:'u04-native-evidence/'+width+'-dark.png',fullPage:true});
  await theme.click();await header.getByRole('combobox').selectOption('system');
  await page.emulateMedia({colorScheme:'dark'});await page.waitForFunction(()=>document.documentElement.dataset.mode==='dark');
  await page.emulateMedia({colorScheme:'light'});await page.waitForFunction(()=>document.documentElement.dataset.mode==='light');
  assert.equal(await page.evaluate(()=>localStorage.getItem('ob.theme')),'system');
  assert.equal(await title.inputValue(),'An observation kept in this workspace','Appearance and OS changes preserve the native draft');
  await theme.click();await header.getByRole('combobox').selectOption('glass');assert.equal(await page.locator('html').getAttribute('data-theme'),'glass');
  console.log('STEP '+'profile'+' '+width);
  const profile=header.locator('[data-studio-focus="Profile & AI"][aria-haspopup]');await profile.click();
  await header.getByRole('button',{name:'App account settings',exact:true}).click();
  const account=page.getByRole('dialog',{name:'Application account',exact:true});await account.waitFor();
  assert.equal(await account.locator('.admin-officials').count(),0,'resident must not gain steward management');
  await account.getByRole('button',{name:'Close',exact:true}).click();assert(await profile.evaluate(n=>n.getRootNode().activeElement===n));
  await profile.click();await header.getByRole('button',{name:'Profile & AI',exact:true}).last().click();
  console.log('STEP '+'profile-panel'+' '+width);
  const panel=page.getByRole('dialog',{name:'Profile and AI settings',exact:true});await panel.waitFor();
  for(const capability of ['text','speech'])await panel.locator('[data-capability="'+capability+'"]').waitFor();assert.deepEqual((await panel.locator('[data-capability]').evaluateAll(nodes=>nodes.map(n=>n.dataset.capability))).sort(),['speech','text']);
  await panel.getByRole('button',{name:'Close',exact:true}).click();assert(await profile.evaluate(n=>n.getRootNode().activeElement===n));
  await page.screenshot({path:'u04-native-evidence/'+width+'-signed-in.png',fullPage:true});
  // Native navigation and dynamic hash dictionaries are used directly.
  console.log('STEP '+'navigation-language'+' '+width);
  const toggle=header.locator('[data-studio-focus="Navigation"]');if(await toggle.isVisible())await toggle.click();
  await header.getByRole('link',{name:'Near Me',exact:true}).click();await page.locator('.app-shell').waitFor();
  const language=header.locator('[data-studio-focus="Language"]');await language.click();await header.getByRole('combobox').selectOption('zh');
  await page.waitForFunction(()=>document.documentElement.lang==='zh');await page.locator('footer.studio-footer').getByRole('button',{name:'探索工作室',exact:true}).waitFor();await header.getByText('社区福祉',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('preferredLanguage')),'zh');
  await language.click();await header.getByRole('combobox').selectOption('en');
  await page.waitForFunction(()=>document.documentElement.lang==='en');await page.locator('footer.studio-footer').getByRole('button',{name:'Explore Studio',exact:true}).waitFor();
  console.log('STEP '+'logout'+' '+width);
  failLogout=true;await profile.click();await header.getByRole('button',{name:'Sign out of this app',exact:true}).click();
  await page.getByText('Fixture logout unavailable',{exact:true}).waitFor();assert.equal(signedIn,true);assert(await profile.isVisible());
  failLogout=false;await profile.click();await header.getByRole('button',{name:'Sign out of this app',exact:true}).click();
  await page.getByRole('button',{name:'Continue with email',exact:true}).waitFor();assert.equal(signedIn,false);
  assert.equal(await header.locator('[data-studio-focus="Profile & AI"][aria-haspopup]').count(),0);await fit();
  await page.screenshot({path:'u04-native-evidence/'+width+'.png',fullPage:true});
  assert.deepEqual(errors,[]);assert.deepEqual(paid,[]);
  for(const route of ['/factsheet.html','/teasers/about.html']){await page.goto(origin+route);assert.equal(await page.locator('header[data-studio-header="u04"]').count(),0);}
  console.log(JSON.stringify({width,status:'PASS',identity:'synthetic API only',language:'native hash dictionary',themes:['light','dark','system','glass'],inputContrast,systemChange:'PASS',draftPreserved:true,help:'click and Double Shift; input ignored; focus restored',capabilities:['text','speech'],paidCalls:0}));await context.close();
 }
 assert.deepEqual(logouts,['application','application','application','application']);
}finally{await browser.close();await new Promise(r=>server.close(r));}

