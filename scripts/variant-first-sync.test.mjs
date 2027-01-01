import test from 'node:test';
import assert from 'node:assert/strict';
import {firstSync} from '../src/variants/firstSync.ts';
const draft={owner:'a',revision:'one',local:true,library:{groups:[{name:'Age'}],templates:[]}};
const other={revision:'two',library:{groups:[],templates:[]}};
const unexpected=()=>assert.fail('unexpected database operation');
test('only matching device drafts transfer into an empty cloud library',async()=>{
  const r=await firstSync('a',null,draft,null,async row=>row,unexpected);
  assert.equal(r.confirmed,'one');
  assert.deepEqual(r.cloud.library,draft.library);
  for(const saved of [null,{...draft,owner:'b'},{...draft,local:false}]){
    assert.deepEqual(await firstSync('a',null,saved,null,unexpected,unexpected),{cloud:null});
  }
});
test('concurrent creation preserves the winner and offers the other copy',async()=>{
  const r=await firstSync('a',null,draft,null,async()=>null,async()=>other);
  assert.deepEqual(r,{cloud:other,backup:draft.library});
  assert.deepEqual(await firstSync('a',other,draft,null,unexpected,unexpected),r);
  assert.deepEqual(await firstSync('a',other,draft,'one',unexpected,unexpected),{cloud:other});
});
