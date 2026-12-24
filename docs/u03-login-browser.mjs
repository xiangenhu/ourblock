// Synthetic UI regression. No real account, gateway session, email or inference.
import assert from 'node:assert/strict';
import express from 'express';
import https from 'node:https';
import {execFileSync} from 'node:child_process';
import {createHash,X509Certificate} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
// The canonical email modal must reject an HTTP origin. Trust only a per-test TLS pin.
const tlsDir=mkdtempSync(join(tmpdir(),'studio-beta-tls-'));
const keyPath=join(tlsDir,'key.pem'),certPath=join(tlsDir,'cert.pem');
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',keyPath,'-out',certPath],{stdio:'ignore'});
const cert=readFileSync(certPath),key=readFileSync(keyPath);
const pin=createHash('sha256').update(new X509Certificate(cert).publicKey.export({format:'der',type:'spki'})).digest('base64');
import {fileURLToPath,pathToFileURL} from 'node:url';
const {chromium}=process.env.STUDIO_BROWSER_DRIVER?await import(pathToFileURL(process.env.STUDIO_BROWSER_DRIVER).href):await import('playwright-core');
const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROME||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--ignore-certificate-errors-spki-list='+pin]});
const app=express();let signedIn=false,logouts=0;const starts=[];
const user={id:100,email:'browser@example.test',name:'Browser Fixture',role:'resident',points:0,badges:[],isAdmin:false};
app.use(express.json());
app.get('/api/auth/config',(_req,res)=>res.json({studioEnabled:true,googleEnabled:true,gatewayEnabled:false,mapProvider:'none'}));
app.get('/api/auth/me',(_req,res)=>res.json({user:signedIn?user:null,studioBound:signedIn}));
app.get(['/api/auth/studio/email','/api/auth/google/start'],(req,res)=>{starts.push(req.path);res.type('html').send('<h1>Verified synthetic sign-in handoff</h1>');});
app.post('/api/auth/logout',(_req,res)=>{signedIn=false;logouts++;res.json({ok:true});});
app.use('/api',(_req,res)=>res.json({enabled:false,dict:{},posts:[],items:[],ok:true}));
app.use(express.static(fileURLToPath(new URL('../public/',import.meta.url))));
const server=https.createServer({key,cert},app).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
const origin='https://127.0.0.1:'+server.address().port;
try{
 for(const [size,viewport]of [['desktop',{width:1280,height:800}],['tablet',{width:768,height:1024}],['mobile',{width:390,height:844}]]){
  const context=await browser.newContext({viewport,locale:'en-US'}),errors=[];
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin==='https://oauth.skoonline.org'&&url.pathname.startsWith('/sdk/'))return route.fallback();
   return url.origin===origin?route.continue():route.abort();
  });
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  signedIn=false;
  await page.goto(origin+'/?lang=en#/login?error=oauth');
  const email=page.getByRole('button',{name:'Continue with email',exact:true});
  await email.waitFor();await page.getByRole('button',{name:'Continue with Google',exact:true}).waitFor();
  await page.getByText("Studio sign-in didn't complete. Please try again.",{exact:true}).waitFor();
  assert.equal(await page.locator('.auth-form,input[name="password"],.auth-switch').count(),0,'Studio owns email registration and recovery');
  await email.click();await page.frameLocator('iframe[title="Sign in with email"]').getByRole('heading',{name:'Verified synthetic sign-in handoff'}).waitFor();assert.equal(new URL(page.url()).pathname,'/');assert.equal(await page.locator('input[type=password]').count(),0);
  await page.goto(origin+'/?lang=en#/login');await email.waitFor();
  await page.getByRole('button',{name:'Continue with Google',exact:true}).click();await page.getByRole('heading',{name:'Verified synthetic sign-in handoff'}).waitFor();
  const google=new URL(page.url());assert.equal(google.pathname,'/api/auth/google/start');assert.equal(google.searchParams.get('origin'),origin);
  assert.deepEqual(errors,[],'both canonical controls must reach only their synthetic backend entry');

  signedIn=true;
  await page.goto(origin+'/?lang=en#/capture');
  await page.reload(); // Hash-only navigation does not rerun backend session bootstrap.
  const header=page.locator('header[data-studio-header="u04"]');
  await header.locator('[data-studio-focus="Profile & AI"][aria-haspopup]').click();
  await header.getByRole('button',{name:'Sign out of this app',exact:true}).click();
  await email.waitFor();assert.equal(new URL(page.url()).hash,'#/login');
  assert.equal(signedIn,false);assert.equal(logouts,['desktop','tablet','mobile'].indexOf(size)+1);
  assert.deepEqual(errors,[],'confirmed logout must render the common sign-in choices');
  console.log('PASS: '+size+' central email/Google handoff, error hash, no duplicate credential forms and confirmed local logout UI');
  await context.close();
 }
 assert.deepEqual(starts,['/api/auth/studio/email','/api/auth/google/start','/api/auth/studio/email','/api/auth/google/start','/api/auth/studio/email','/api/auth/google/start']);
}finally{await browser.close();await new Promise(r=>server.close(r));rmSync(tlsDir,{recursive:true,force:true});

}
