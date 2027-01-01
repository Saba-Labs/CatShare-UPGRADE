import test from 'node:test';
import assert from 'node:assert/strict';
import {sample,checkout,changeStatus,exportProducts} from '../src/demo/model.js';
import {readFileSync} from 'node:fs';
test('sample changes are local and orders account for stock once',()=>{
  const a=sample(),b=sample();
  a.cart=[{id:'p0',option:'M',qty:2}];
  checkout(a,'Visitor','Online');
  assert.equal(a.orders[0].total,1398);
  assert.equal(a.products[0].stock,14);
  assert.equal(b.products[0].stock,16);
  changeStatus(a,'1002','Cancelled');
  assert.equal(a.products[0].stock,16);
  assert.throws(()=>changeStatus(a,'1002','Cancelled'));
});
test('rejects stale selections, insufficient stock and orders below minimum',()=>{
  for(const [option,qty] of [['S',17],['XXS',1],['L',0],['M',1]]){
    const a=sample();a.store.minimum=700;a.cart=[{id:'p0',option,qty}];
    assert.throws(()=>checkout(a,'Test','Online'));
  }
});
test('export excludes samples, shelved products and order information',()=>{
  const a=sample();
  a.products.push({...a.products[0],id:'custom',sample:false},{...a.products[1],id:'other',sample:false,hidden:true});
  assert.deepEqual(exportProducts(a).map(p=>p.id),['custom']);
});
test('demo entry neither imports auth nor stores a login flag',()=>{
  const html=readFileSync('demo.html','utf8');
  assert.match(html,/connect-src 'none'/);
  assert.doesNotMatch(html,/main.tsx/);
  for(const f of ['workspace','start','model','art']){
    assert.doesNotMatch(readFileSync('src/demo/'+f+'.js','utf8'),/localStorage|sessionStorage|supabase|AuthContext|fetch\(|XMLHttpRequest|document\.cookie/);
  }
});
