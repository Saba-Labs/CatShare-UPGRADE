import test from 'node:test';
import assert from 'node:assert/strict';
import { stockOrder,variantStock } from '../src/utils/storefrontStock.ts';
import { normalizeBehaviorSettings } from '../src/types/storeBehaviorSettings.ts';
import { buildInventoryAvailabilityMap,getAvailableQty } from '../src/utils/inventoryAvailability.ts';

test('legacy and invalid settings hide sold out stock, explicit setting round trips',()=>{
  for(const value of [undefined,null,"false",0,false]) assert.equal(normalizeBehaviorSettings({showOutOfStock:value}).showOutOfStock,false);
  const settings=normalizeBehaviorSettings({showOutOfStock:true,productsToShow:'featured'});
  assert.equal(normalizeBehaviorSettings(JSON.parse(JSON.stringify(settings))).showOutOfStock,true);
  assert.equal(settings.productsToShow,'featured');
});
test('visibility preserves source ordering, including after price sorting',()=>{
  const rows=['b','d','c','a'].map(id=>({id}));
  const available=id=>id==='d'||id==='a';
  assert.deepEqual(stockOrder(rows,available,false).map(r=>r.id),['d','a']);
  assert.deepEqual(stockOrder(rows,available,true).map(r=>r.id),['d','a','b','c']);
  assert.deepEqual(stockOrder(rows,()=>false,false),[]);
  assert.deepEqual(stockOrder(rows,()=>false,true),rows);
});
test('a partial stock product stays visible, changing size clears incompatible colour',()=>{
  const stock=variantStock([{id:'size',options:['S','M','L']},{id:'color',options:['red','blue']}],
    ({size,color})=>size==='S'&&color==='red'||size==='M'&&color==='blue');
  assert.equal(stock.available(),true);
  assert.equal(stock.available({size:'L'}),false);
  assert.equal(stock.available({size:'S',color:'blue'}),false);
  assert.deepEqual(stock.choose({size:'S',color:'red'},'size','M'),{size:'M'});
  assert.equal(stock.choose({size:'S'},'color','blue'),null);
  assert.equal(stock.available({size:'M',color:'blue'}),true);
});
test('warehouse quantities, missing rows and minimum packs gate buying',()=>{
  const map=buildInventoryAvailabilityMap([{productId:'p',variantCombinationId:'M',onHand:2}]);
  const group=[{id:'size',options:['S','M']}];
  const stock=min=>variantStock(group,({size})=>getAvailableQty(null,map,'p',size,'warehouse')>=min);
  assert.equal(stock(3).available(),false);
  assert.equal(stock(1).available({size:'S'}),false);
  assert.equal(stock(2).available(),true);
  assert.equal(variantStock([],()=>false).available(),false);
});

test('standard editor canvas and collection preview share the filtered storefront source',async()=>{
  const {readFile}=await import('node:fs/promises');
  const read=file=>readFile(new URL('../src/components/HomepageBuilder/'+file+'.tsx',import.meta.url),'utf8');
  const [builder,provider,overlay]=await Promise.all([
    read('HomepageBuilder'),read('catalogue/BuilderCatalogueContext'),read('BuilderCategoryPageOverlay')
  ]);
  assert.match(builder,/storefrontPreview=\{!brand\}/);
  assert.match(provider,/rows:\s*listProducts\(products,catalogueId,snapshot.settings,stock\)/);
  assert.match(provider,/products=\{storefrontPreview \? preview\?\.rows \?\? \[\] : products\}/);
  assert.match(overlay,/const \{ products, productsLoading \} = useWebsiteStore\(\)/);
  assert.doesNotMatch(overlay,/useBuilderCatalogue/);
});
