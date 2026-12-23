import test from 'node:test';import assert from 'node:assert/strict';import {createStudioService} from '../server/studioCore.js';
const config={sko:{enabled:true,origin:'https://oauth.skoonline.org',clientId:'fixture',clientSecret:'fixture'}};
test('actual guest completion preserves canonical refusal without retry',async()=>{
 for(const [code,status]of [['guest_token_limit',429],['guest_credit_exhausted',402],['rate_limit',429]]){
 let count=0;const service=createStudioService({config,storage:{},fetchImpl:async url=>{count++;return url.endsWith('/guest/status')?Response.json({available:true,maxTokens:30}):Response.json({code,remaining:19,message:'PRIVATE'},{status});}});
 await assert.rejects(service.aiContext.run({kind:'guest',guestId:'g'.repeat(43)},()=>service.personalCompletion({user:'fixture',maxTokens:30})),e=>e.status===status&&!e.message.includes('PRIVATE')&&(code==='rate_limit'?e.code!=='guest_token_limit':e.code===code&&e.retryable===false));assert.equal(count,2);
 }
});
test('actual selected-owner proxy transport preserves 402 without automatic fallback',async()=>{
 let n=0;const service=createStudioService({config,storage:{},fetchImpl:async()=>{n++;return Response.json({code:'provider_credit_exhausted',message:'PRIVATE'},{status:402});}});
 await assert.rejects(service.proxy('/v1/chat/completions',{token:'synthetic',body:{connection:'fixture'}}),e=>e.status===402&&e.code==='provider_credit_exhausted'&&e.retryable===false&&!e.message.includes('PRIVATE'));assert.equal(n,1);
});
