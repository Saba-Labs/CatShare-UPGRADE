import test from 'node:test';
import assert from 'node:assert/strict';
import {selection,firstEnabled,firstMatch,query,readChoices,emptyFacet,sections} from '../src/variants/showcase.ts';
import {variantStock} from '../src/utils/storefrontStock.ts';
import {parseDraft} from '../src/urbanKid/edits.ts';
const groups=[
  {id:'size',libraryId:'age',libraryMode:'shared',options:['0-3','6 - 12'],libraryValues:[{id:'six',value:'6 - 12'}]},
  {id:'tone',libraryId:'colour',libraryMode:'mixed',options:['Yellow','Green'],libraryValues:[{id:'y',value:'Yellow'},{id:'g',value:'Green'}]}
];
const age=new Map([['age','six']]);
test('links retain filters, categories and exact SKU spelling',()=>{
  const url=query(age,'?category=jabla&variant=age:old');
  assert.equal(new URLSearchParams(url).get('category'),'jabla');
  assert.deepEqual(selection(groups,readChoices(url)),{size:'6 - 12'});
  assert.equal(query(new Map(),url),'?category=jabla');
});
test('unlinked, retired from product and product-specific values cannot match by label',()=>{
  assert.equal(selection([],age),null);
  assert.equal(selection([{...groups[0],options:['0-3']}],age),null);
  assert.equal(selection([{...groups[0],libraryMode:'local'}],age),null);
});
test('two options must be available on the same SKU',()=>{
  const stock=variantStock(groups,s=>s.size==='6 - 12'?s.tone==='Green':s.tone==='Yellow');
  const fixed=selection(groups,age);
  assert.deepEqual(firstMatch(groups,fixed,stock.available),{size:'6 - 12',tone:'Green'});
  const combined=new Map([...age,['colour','y']]);
  assert.equal(stock.available(selection(groups,readChoices(query(combined)))),false);
});
test('Blush draft accepts multiple sections and rejects unsafe photos',()=>{
  const f={...emptyFacet(),groupId:'age',options:[{id:'six',label:'6–12 months'}]};
  const draft=()=>JSON.stringify({version:'blush-1',edits:{variantSections:JSON.stringify([f,emptyFacet()])}});
  assert.equal(sections(parseDraft(draft()).variantSections).length,2);
  f.options[0].image='javascript:alert(1)';
  assert.throws(()=>parseDraft(draft()));
});

test('sold out listings skip disabled combinations and preserve matching sizes',()=>{
  const fixed=selection(groups,age);
  assert.equal(firstEnabled(groups,fixed,()=>false),null);
  assert.deepEqual(firstEnabled(groups,fixed,s=>s.tone!=='Yellow'),{size:'6 - 12',tone:'Green'});
});
