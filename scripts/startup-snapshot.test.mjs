import test from 'node:test';
import assert from 'node:assert/strict';
import { startupSnapshot, resetStartupSnapshot } from '../src/services/startupSnapshot.ts';

test('startup consumers share one read and isolate hydrated data', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  resetStartupSnapshot();
  let calls = 0;
  const get = (id = 'a') => startupSnapshot(id, async () => {
    calls++;
    return {success:true,data:[{id}]};
  },18000);
  const [first,second] = await Promise.all([get(),get()]);
  first.data[0].id = 'changed';
  assert.equal(second.data[0].id,'a');
  await get();
  assert.equal(calls,1);
  await get('b');
  assert.equal(calls,2);
  resetStartupSnapshot();
  await get('b');
  assert.equal(calls,3);
  t.mock.timers.tick(8100);
  await get('b');
  assert.equal(calls,4);
});

test('slow startups abort, share the failure and allow retry after cooldown', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  resetStartupSnapshot();
  let calls = 0;
  const get = () => startupSnapshot('x', signal => new Promise(resolve => {
    calls++;
    signal.addEventListener('abort',()=>resolve({success:false}));
  }), 18000);
  const pending = get();
  await Promise.resolve();
  t.mock.timers.tick(18000);
  assert.equal((await pending).success,false);
  assert.equal((await get()).success,false);
  assert.equal(calls,1);
  t.mock.timers.tick(8100);
  assert.equal((await startupSnapshot('x',async()=>({success:true}),18000)).success,true);
});
