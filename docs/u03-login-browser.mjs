// Synthetic UI regression. No real account, gateway session, email or inference.
import assert from 'node:assert/strict';
import express from 'express';
import {fileURLToPath,pathToFileURL} from 'node:url';
const {chromium}=process.env.STUDIO_BROWSER_DRIVER?await import(pathToFileURL(process.env.STUDIO_BROWSER_DRIVER).href):await import('playwright-core');
const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROME||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const app=express();let signedIn=false,logouts=0;
const user={id:100,email:'browser@example.test',name:'Browser Fixture',role:'resident',points:0,badges:[],isAdmin:false};
app.use(express.json());
app.get('/api/auth/config',(_req,res)=>res.json({studioEnabled:true,googleEnabled:true,gatewayEnabled:false,mapProvider:'none'}));
app.get('/api/auth/me',(_req,res)=>res.json({user:signedIn?user:null,studioBound:signedIn}));
app.post('/api/auth/logout',(_req,res)=>{signedIn=false;logouts++;res.json({ok:true});});
app.use('/api',(_req,res)=>res.json({enabled:false,dict:{},posts:[],items:[],ok:true}));
app.use(express.static(fileURLToPath(new URL('../public/',import.meta.url))));
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
const origin='http://127.0.0.1:'+server.address().port;
const sdk=`
export function recognizeStudioSession(){return {status:'manual',reason:'signed-out'};}
export function completeStudioSession(){return true;}
export function markStudioApplicationSignOut(){return true;}
export function mountGoogleSignIn(host,options){
 const b=document.createElement('button');b.textContent='Continue with Google';b.onclick=()=>options.signIn();host.replaceChildren(b);
 return {destroy(){host.replaceChildren();},updateLanguage(){}};
}
export function mountStudioFooter(){return {destroy(){}};}
export function mountAccountLauncher(){return {destroy(){}};}
export function openGenAISetup(){throw Error('AI setup must not run during login UI tests');}
`;
try{
 for(const [size,viewport]of [['desktop',{width:1280,height:800}],['tablet',{width:768,height:1024}],['mobile',{width:390,height:844}]]){
  const context=await browser.newContext({viewport,locale:'en-US'}),errors=[];
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin==='https://oauth.skoonline.org'&&url.pathname==='/sdk/studio.js')return route.fulfill({status:200,contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:sdk});
   if(url.origin==='https://oauth.skoonline.org'&&url.pathname.endsWith('.css'))return route.fulfill({status:200,contentType:'text/css',body:''});
   return url.origin===origin?route.continue():route.abort();
  });
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  signedIn=false;
  await page.goto(origin+'/?lang=en#/login?error=oauth');
  const email=page.getByRole('link',{name:'Continue with email',exact:true});
  await email.waitFor();assert.equal(await email.getAttribute('href'),'/api/auth/studio/email');
  await page.getByText("Studio sign-in didn't complete. Please try again.",{exact:true}).waitFor();
  assert.equal(await page.locator('input[name="password"]').count(),0,'modern login must use the gateway form');
  await page.getByRole('button',{name:'Continue with Google',exact:true}).waitFor();
  await page.getByText('Forgot password?',{exact:true}).click();
  await page.locator('form[data-act="forgot"]').waitFor();
  await page.getByText('Back to sign in',{exact:true}).click();await email.waitFor();
  await page.getByText('Create an account',{exact:true}).click();
  await page.locator('form[data-act="register"]').waitFor();
  await page.getByText('Sign in',{exact:true}).click();await email.waitFor();
  assert.deepEqual(errors,[],'login/recovery/register transitions must render without form errors');

  signedIn=true;
  await page.goto(origin+'/?lang=en#/capture');
  await page.reload(); // Hash-only navigation does not rerun backend session bootstrap.
  await page.getByRole('button',{name:'Sign out of this app',exact:true}).first().click();
  await email.waitFor();assert.equal(new URL(page.url()).hash,'#/login');
  assert.equal(signedIn,false);assert.equal(logouts,['desktop','tablet','mobile'].indexOf(size)+1);
  assert.deepEqual(errors,[],'confirmed logout must render the common sign-in choices');
  console.log('PASS: '+size+' email/Google, error hash, recovery/register transitions and confirmed local logout UI');
  await context.close();
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
