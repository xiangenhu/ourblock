import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sessionSigningKey} from '../server/sessionSigning.js';
test('activated binding replaces the old shared development key with an isolated derived key',()=>{
 const config={sko:{enabled:true,encryptionKey:'12'.repeat(32)}};
 const key=sessionSigningKey(undefined,config);assert.match(key,/^[a-f0-9]{64}$/);assert.notEqual(key,config.sko.encryptionKey);
 assert.equal(sessionSigningKey(undefined,config),key);assert.equal(sessionSigningKey('ourblock-dev-secret-change-me',config),key);
 assert.notEqual(sessionSigningKey(undefined,{sko:{enabled:true,encryptionKey:'34'.repeat(32)}}),key);
});
test('explicit existing signing configuration is preserved',()=>{
 assert.equal(sessionSigningKey('existing-configured-secret',{sko:{enabled:true,encryptionKey:'12'.repeat(32)}}),'existing-configured-secret');
});
