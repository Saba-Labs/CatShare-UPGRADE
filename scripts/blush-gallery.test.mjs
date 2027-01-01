import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hooks=registerHooks({resolve(id, context, next){
  return next(/^\.\.?\/(utils\/)?(productImages|productVariants|imageUrl)$/.test(id)?id+'.ts':id,context);
}});
const {blushGallery,visiblePhoto}=await import('../src/urbanKid/gallery.ts');
hooks.deregister();
const [base,label,yellow,back,blue]=['base','label','yellow','back','blue'].map(s=>'https://example.org/'+s+'.jpg');
const groups=[{id:'size',options:['3-6']},{id:'color',options:['Yellow','Blue']}];
const combinations=['Yellow','Blue'].map((color,i)=>({
  id:String(i),selections:{size:'3-6',color},catalogueDetails:{
    other:{images:[base]},store:i?{images:[blue],baseImageIndices:[1]}:{images:[yellow,back]}
  }
}));
const product={imageUrls:[base,label],variants:{combinations}};
test('Blush cards and partial choices use matching catalogue photos without choosing a size',()=>{
  assert.deepEqual(blushGallery(product,groups,{},false,undefined,'store',base),[yellow,back]);
  assert.deepEqual(blushGallery(product,groups,{color:'Blue'},false,undefined,'store',base),[blue,label]);
});
test('only explicitly enabled base photos appear and stale thumbnail choices cannot leak',()=>{
  const gallery=combinations.map(c=>blushGallery(product,groups,c.selections,true,c.catalogueDetails.store,'store',base));
  assert.deepEqual(gallery,[[yellow,back],[blue,label]]);
  assert.equal(visiblePhoto(gallery[0],back),back);
  assert.equal(visiblePhoto(gallery[1],back),blue);
  assert.equal(visiblePhoto(gallery[0],base),yellow);
});
test('ordinary products and variants without custom photos keep the product gallery',()=>{
  for(const list of [[],groups]) assert.deepEqual(blushGallery(product,list,{},true,undefined,'store',base),[base,label]);
});
