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

import {planApiBase} from '../src/utils/planSession.ts';
test('only reviewed Blush previews override the configured subscription API',()=>{
  const api='https://api.example.com';
  for(const alias of ['dadbf3','cf53df']){
    const preview='https://cat-share-upgrade-git-feature-'+alias+'-bazelwings-7854s-projects.vercel.app';
    assert.equal(planApiBase(preview,api),preview);
    assert.equal(planApiBase(preview+'.example.com',api),api);
  }
  for(const origin of ['https://my.catshare.app','capacitor://localhost','https://other.vercel.app']){
    assert.equal(planApiBase(origin,api),api);
  }
});
