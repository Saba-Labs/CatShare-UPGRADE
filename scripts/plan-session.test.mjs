import test from 'node:test';
import assert from 'node:assert/strict';
import {planSession,builderAccess} from '../src/utils/planSession.ts';
test('pending, failed, verified free and Pro builder screens are distinct',()=>{
  assert.equal(builderAccess(false,true,false),'checking');
  assert.equal(builderAccess(false,false,true),'retry');
  assert.equal(builderAccess(false,false,false),'locked');
  assert.equal(builderAccess(true,false,false),'editor');
  assert.equal(builderAccess(true,true,false),'editor');
});
test('stalled session releases the lookup and the next check can succeed',async()=>{
  await assert.rejects(planSession(new Promise(()=>{}),10),/timed out/);
  await assert.rejects(planSession(Promise.reject(new Error('offline'))),/offline/);
  assert.equal(await planSession(Promise.resolve(42)),42);
});
