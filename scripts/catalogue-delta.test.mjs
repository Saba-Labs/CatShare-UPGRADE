import test from 'node:test';
import assert from 'node:assert/strict';
import { CatalogueDelta } from '../src/services/catalogueDelta.ts';
import { startupSnapshot,resetStartupSnapshot } from '../src/services/startupSnapshot.ts';

function setup(){
 const cache = new Map();
 globalThis.sessionStorage={getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v)};
 let rows=[1,2].map(id=>({id:'p:'+id,rev:'r'+id,row:{user_id:'a',product_id:String(id),data:{id,name:'A'+id}}}));
 const read=async known=>({owner:'a',rows:rows.map(e=>known[e.id]===e.rev?{...e,row:null}:e),fields:[],catalogues:[],categories:[],settings:null});
 async function load(device){
   const [items,deleted]=await device.load(read);
   const products=items.map(r=>({...r.data}));
   device.mark(products,deleted);
   return products;
 }
 const writes=[];
 async function send(uid,list){
   const out={};
   for(const c of list){
     const row=rows.find(e=>e.id===c.id);
     if(row.rev!==c.active)throw Error('conflict');
     row.rev+='x';row.row.data=c.data;
     writes.push(c);out[c.id]=row.rev;
   }
   return out;
 }
 return {load,send,read,writes,cache,rows};
}
test('independent devices keep unrelated edits and stale same-row edit is rejected',async()=>{
 const {load,send,writes}=setup();
 const a=new CatalogueDelta('a'),b=new CatalogueDelta('a');
 const x=await load(a),y=await load(b);
 await a.save(x,[],x,send);assert.equal(writes.length,0);
 x[0].name='new';await a.save(x,[],x,send);
 y[1].name='other';await b.save(y,[],y,send);
 assert.equal(writes.length,2);
 y[0].name='stale';await assert.rejects(b.save(y,[],y,send),/conflict/);
 assert.deepEqual((await load(a)).map(x=>x.name),['new','other']);
 assert.equal(y[0].name,'stale');
});
test('changed data only, reordering, deletion, wrong account and missing cached body',async()=>{
 const {load,rows,read,cache}=setup();
 const device=new CatalogueDelta('a');
 await load(device);
 rows.reverse();rows.pop();
 assert.deepEqual((await load(device)).map(x=>x.id),[2]);
 await assert.rejects(new CatalogueDelta('b').load(read));
 cache.clear();
 await assert.rejects(device.load(async()=>({...await read({}),rows:[{id:'p:1',rev:'v',row:null}]})));
});
test('a lost response does not mark saved or permit stale retry',async()=>{
 const {load,send}=setup(), device=new CatalogueDelta('a');
 const x=await load(device); x[0].name='saved';
 await assert.rejects(device.save(x,[],x,async(...args)=>{await send(...args);throw Error('timeout')}));
 assert.equal(x[0]._csVersion,'r1');
 await assert.rejects(device.save(x,[],x,send),/conflict/);
 assert.equal((await load(device))[0].name,'saved');
});
test('an outstanding read cannot replace a newer snapshot or write',async()=>{
 const {load,read,send}=setup(),device=new CatalogueDelta('a');
 const x=await load(device);
 let resolve;
 const pending=device.load(()=>new Promise(r=>{resolve=r}));
 x[0].name='edited';
 await device.save(x,[],x,send);
 resolve(await read({}));await assert.rejects(pending,/superseded/);
});
test('invalidated startup data is never returned as a successful read',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const task=startupSnapshot('a',async()=>({success:true,data:[1]}),100);
 resetStartupSnapshot();assert.equal((await task).success,false);
});
