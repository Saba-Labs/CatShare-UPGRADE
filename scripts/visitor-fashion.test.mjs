import test from 'node:test';
import assert from 'node:assert/strict';
import {fashion,room} from '../src/demo/fashion.js';
import {uid} from '../src/demo/identity.js';
import {rows,supabase} from '../src/demo/localClient.js';
test('fashion demo links both price lists, room stock, shelf, history and four months of sales',async()=>{
 const images=Array.from({length:20},(_,i)=>'photo'+i);
 for(const date of ['2026-12-31','2027-01-01','2028-03-15']){
  const data=fashion(images,new Date(date));
  globalThis.localStorage={getItem:k=>data[k],setItem:(k,v)=>data[k]=v};
  try {
   const products=rows('products').map(r=>r.data),shelf=rows('deleted_products');
   assert.equal(products.length,20);
   assert.equal(shelf.length,3);
   assert.equal(new Set(products.map(p=>p.imageUrl)).size,20);
   const cats=JSON.parse(data['cataloguesDefinition::'+uid]).catalogues;
   assert.equal(cats.length,2);
   const levels=rows('inventory_levels');
   assert.equal(levels.length,72);
   assert.equal(rows('inventories')[0].id,room);
   const groups=rows('variant_libraries')[0].library.groups;
   for(const p of [...products,...shelf.map(r=>r.data)]){
    assert.ok(p.description&&rows('categories').some(c=>c.name===p.category[0]));
    assert.equal(JSON.parse(data['productHistory::'+uid+'::'+p.id]).length,5);
    assert.ok(groups.some(g=>g.id===p.variants.groups[0].libraryId));
    for(const cat of cats){
     assert.equal(cat.inventoryId,room);
     assert.ok(p.catalogueData[cat.id].enabled&&Number(p[cat.priceField])>0);
    }
    for(const c of p.variants.combinations){
     assert.equal(levels.filter(l=>l.product_id===p.id&&l.inventory_id===room&&l.variant_combination_id===c.id&&l.on_hand>0).length,p.deletedAt?0:1);
    }
   }
   const totals={};
   for(const status of ['pending','processing','shipped','completed','cancelled'])assert.ok(rows('orders').filter(o=>o.status===status).length>=3);
   for(const o of rows('orders')){
    assert.ok(new Date(o.created_at)<new Date(date));
    assert.equal(o.total_amount,o.items.reduce((a,l)=>a+l.unitPrice*l.quantity,0));
    for(const l of o.items)assert.ok(levels.some(r=>r.product_id===l.productId&&r.variant_combination_id===l.variantCombinationId));
    if(o.status!=='completed')continue;
    const month=o.created_at.slice(0,7);
    if(o.status==='completed')totals[month]=(totals[month]||0)+o.total_amount;
   }
   assert.equal(Object.keys(totals).length,4);
   assert.ok(Object.values(totals).every(v=>v>100000));
   assert.equal(Object.values(totals).filter(v=>v>200000).length,1);
   console.log(date,rows('orders').length,totals);
  }finally{delete globalThis.localStorage}
 }
});
