import test from 'node:test';
import assert from 'node:assert/strict';
import {protectedSave,readRecovery,dismissRecovery} from '../src/services/recovery.ts';

test('keep failed edits by account, clear confirmed saves, never replay on read',async()=>{
  const rows=new Map();
  globalThis.window=new EventTarget();
  globalThis.indexedDB={open(){
    const request={result:{close(){},transaction(){
      const tx={objectStore:()=>({
        put(row){rows.set(row.id,structuredClone(row));return {}},
        delete(id){rows.delete(id);return {}},
        index:()=>({getAll:uid=>({result:[...rows.values()].filter(r=>r.uid===uid)})})
      })};
      queueMicrotask(()=>tx.oncomplete());
      return tx;
    }}};
    queueMicrotask(()=>request.onsuccess());
    return request;
  }};
  let calls=0;
  await assert.rejects(protectedSave('a',{qty:4},async()=>{calls++;throw Error('conflict')}),/conflict/);
  assert.deepEqual(await readRecovery('b'),[]);
  await protectedSave('a',{qty:6},async()=>{assert.equal(rows.size,2)});
  const saved=await readRecovery('a');
  assert.equal(saved.length,1);
  assert.equal(saved[0].edits.qty,4);
  assert.equal(calls,1);
  await dismissRecovery(saved[0].id);
  assert.deepEqual(await readRecovery('a'),[]);
});
