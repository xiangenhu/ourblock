import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCapacityIntent,activatedCapacities} from '../server/capacity-save-intent.mjs';
test('bounded optional native action intent preserves legacy delta and explicit unchanged activation',()=>{
 const current={capacities:{text:{defaultConnectionId:'a'},speech:{defaultConnectionId:'voice'}}};
 assert.equal(parseCapacityIntent(undefined),undefined);assert.deepEqual(parseCapacityIntent('none'),{capabilities:[]});
 assert.deepEqual(activatedCapacities(current,current,parseCapacityIntent('text')),['text']);
 assert.deepEqual(activatedCapacities(current,current,parseCapacityIntent('speech')),['speech']);
 assert.deepEqual(activatedCapacities(current,current),[]);
 const next=structuredClone(current);next.capacities.text.defaultConnectionId='b';assert.deepEqual(activatedCapacities(next,current),['text']);
 assert.throws(()=>activatedCapacities(next,current,parseCapacityIntent('speech')),e=>e.status===403);
 for(const value of ['','image','text,text','a'.repeat(33),['text']])assert.throws(()=>parseCapacityIntent(value),e=>e.status===400);
});
