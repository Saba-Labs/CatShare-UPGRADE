import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {uid,useAuth,useSubscription} from '../src/demo/identity.js';
import {supabase} from '../src/demo/localClient.js';
import {uploadProductImageToR2} from '../src/demo/uploads.js';

test('demo mounts the seller screens inside its own restricted document',()=>{
 const html=readFileSync('visitor.html','utf8');
 const seller=readFileSync('src/demo/Seller.jsx','utf8');
 assert.match(html,/connect-src 'none'/);
 assert.doesNotMatch(html,/main.tsx/);
 for(const name of ['DesktopWorkspace','CatalogueApp','ManageCategories','ManageVariants','HomepageEditorPage','WarehouseRoutes','Orders','Shelf','CreateProduct']){
   assert.ok(seller.includes('<'+name),name);
 }
 assert.equal(useSubscription().isPro,true);
 assert.equal(useAuth().user.uid,uid);
 assert.equal(useAuth().user.email,'visitor@example.invalid');
});
test('store, order and stock edits read back from visitor storage alone',async()=>{
 const mock=new Map();
 globalThis.localStorage={getItem:key=>mock.get(key),setItem:(key,value)=>mock.set(key,value)};
 try{
   const store=await supabase.from('stores').select().eq('seller_user_id',uid).single();
   assert.equal(store.data.catalogue_id,'cat1');
   await supabase.from('stores').update({catalogue_id:'cat2'}).eq('id',store.data.id);
   assert.equal((await supabase.from('stores').single()).data.catalogue_id,'cat2');
   const order=await supabase.rpc('create_storefront_order',{p_items:[],p_total_amount:249});
   assert.equal((await supabase.from('orders').eq('id',order.data.id).single()).data.total_amount,249);
   const inv=(await supabase.from('inventories').single()).data;
   await supabase.rpc('adjust_inventory_level',{p_inventory_id:inv.id,p_product_id:'a',p_new_on_hand:16});
   assert.equal((await supabase.from('inventory_levels').single()).data.on_hand,16);
   assert.ok([...mock.keys()].every(key=>key.startsWith('table:')));
   assert.ok((await supabase.rpc('unsupported')).error);
 }finally{delete globalThis.localStorage}
});
test('image adapter keeps image data local',async()=>{
 const dataUrl='data:image/jpeg;base64,AQ==';
 assert.equal((await uploadProductImageToR2({dataUrl})).url,dataUrl);
 await assert.rejects(uploadProductImageToR2({dataUrl:'https://example.invalid'}));
});
