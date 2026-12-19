'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const writer = require('../server/studio-lrs.cjs');
const env = { USE_SYSTEM_LRS:'TrUe', SKO_CLIENT_ID:'app', SKO_CLIENT_SECRET:'secret', LRS_ENDPOINT:'https://legacy.invalid' };
const event = {actor:{account:{homePage:'https://example.invalid',name:'learner'}},
  verb:{id:'http://adlnet.gov/expapi/verbs/completed'},object:{id:'https://example.invalid/task'}};
test('Studio Activity pins the app, authenticates on the server and retries the same PUT', async () => {
  assert.equal(writer.enabled(env),true);
  assert.equal(writer.enabled({...env,USE_SYSTEM_LRS:'false'}),false);
  assert.equal(writer.enabled({...env,USE_SYSTEM_LRS:undefined}),true);
  assert.equal(writer.enabled({USE_SYSTEM_LRS:'true'}),false);
  const requests = [];
  const transport = async (url, options) => {
    requests.push({url,options});
    return {status:requests.length === 1 ? 502 : 204};
  };
  const id = await writer.activity(event,{env,transport});
  assert.equal(requests.length,2);
  const [{url,options},retry] = requests;
  assert.equal(url,'https://oauth.skoonline.org/genai/services/activity/ourblock/statements?statementId='+id);
  assert.equal(options.headers.Authorization,'Basic '+Buffer.from('app:secret').toString('base64'));
  assert.equal(options.method,'PUT');
  assert.equal(options.redirect,'error');
  assert.equal(retry.url,url);
  assert.equal(retry.options.body,options.body);
  assert.deepEqual(JSON.parse(options.body),{...event,id});
  await assert.rejects(writer.activity(event,{env:{},transport}),/credentials/);
  await assert.rejects(writer.activity(event,{env:{...env,USE_SYSTEM_LRS:'false'},transport}),/paused/);
  await assert.rejects(writer.activity(event,{env,transport:async()=>({status:200})}),/200/);
  assert.equal(requests.length,2);
});

test('civic events identify the signed-in user only, never a post author', async t => {
  const {loggedIn, viewedPost} = await import('../server/xapi/events.js');
  const {default:client} = await import('../server/xapi/client.js');
  const statements = [];
  t.mock.method(writer, 'enabled', () => true);
  t.mock.method(client, 'sendStatement', async statement => statements.push(statement));
  const user = {id:'user1', email:'alex@example.test', name:'Alex Kim'};
  await loggedIn(user);
  await viewedPost(user, {id:'p1',name:'Other',email:'other@example.test'});
  await loggedIn({id:'guest'});
  for (const {actor} of statements.slice(0,2)) {
    assert.deepEqual(actor, {objectType:'Agent', name:user.name, mbox:'mailto:' + user.email});
  }
  assert.equal(statements[2].actor.account.name,'guest');
});
