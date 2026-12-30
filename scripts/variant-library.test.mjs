import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {applyGroups,setDisabled} from '../src/variants/model.ts';
const hooks=registerHooks({resolve(id,context,next){
  return next(/^\.\/(productImages|imageUrl)$/.test(id)?id+'.ts':id,context);
}});
const {getAllVariantCombinations,normalizeProductVariants,getVariantLegacyInStock,generateVariantCombinationId}=await import('../src/utils/productVariants.ts');
hooks.deregister();
const group=(name,values,mode='shared')=>({name,id:name,mode,options:values.map(label=>({id:label,label}))});
const age=group('Age',['0–3','3–6','6–12']);
const color=group('Colour',['Yellow','Green','Orange']);
const print=group('Print',[],'local');
const defs=[age,color,print];
const choices={Age:age.options.map(x=>x.id),Colour:color.options.map(x=>x.id)};
test('three shared ages and colours with eight prints, local values never enter template',()=>{
  const groups=applyGroups([],defs,choices,{Print:'Rocket, Teddy, Stars, Sun, Moon, Cherry, Bunny, Butterfly'});
  const combos=getAllVariantCombinations(groups);
  assert.equal(combos.length,72);
  const rocket=combos.filter(c=>c.selections[groups[2].id]==='Rocket').map(c=>c.id);
  const disabledIds=setDisabled([],rocket,false);
  assert.equal(disabledIds.length,9);
  const item={variants:normalizeProductVariants({groups,disabledIds,combinations:combos})};
  assert.equal(combos.filter(c=>getVariantLegacyInStock(item,'cat',c.id)).length,63);
  assert.deepEqual(setDisabled(disabledIds,rocket,true),[]);
  assert.deepEqual(print.options,[]);
  assert.equal(item.variants.combinations.length,72);
  assert.deepEqual(applyGroups([],defs,choices,{Print:'Lion'})[2].options,['Lion']);
});
test('linking existing labels keeps group ID, stored label and SKU',()=>{
  const old=[{name:'colour',id:'legacy',options:['yellow','Red']}];
  const groups=applyGroups(old,[color],{Colour:['Yellow','Green']},{});
  const saved=normalizeProductVariants({groups}).groups[0];
  assert.equal(saved.id,'legacy');
  assert.deepEqual(saved.options,['yellow','Red','Green']);
  assert.equal(saved.libraryId,color.id);
  assert.equal(saved.libraryValues[0].value,'yellow');
  assert.equal(generateVariantCombinationId({[saved.id]:saved.options[0]}),'legacy=yellow');
});
test('custom additions, duplicate rejection and archived values',()=>{
  const mixed=group('Fabric',['Cotton'],'mixed');
  assert.deepEqual(applyGroups([],[mixed],{Fabric:['Cotton']},{Fabric:'Linen'})[0].options,['Cotton','Linen']);
  assert.throws(()=>applyGroups([],[mixed],{Fabric:['Cotton']},{Fabric:'cotton'}));
  mixed.options[0].archived=true;
  assert.throws(()=>applyGroups([],[mixed],{Fabric:['Cotton']},{}));
  assert.throws(()=>applyGroups([],[print],{},{Print:'Teddy|Blue'}));
});
