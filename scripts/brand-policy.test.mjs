// node --experimental-strip-types --test scripts/brand-policy.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { isBrandStore, brandRoute, brandPages } from '../src/urbanKid/policy.ts';

test('assignment requires the exact configured store', () => {
  assert.equal(isBrandStore('other'), false);
  assert.equal(isBrandStore('', ''), false);
  assert.equal(isBrandStore('55dfa764-bcf8-4a46-bcf3-a2a050ad7b65'), true);
  assert.equal(isBrandStore('62def850-8b0b-482c-8f42-65a7134dbcda'), false);
});
for (const base of ['/', '/store/example']) {
  const prefix = base === '/' ? '' : base;
  test('brand routes on ' + base, () => {
    for (const page of brandPages) {
      assert.equal(brandRoute(prefix + '/' + page + '/', base, false), page);
    }
    for (const path of ['/products/example', '/collections/all', '/checkout/details', '/checkout/review']) {
      assert.equal(brandRoute(prefix + path, base, false), '');
      assert.equal(brandRoute(prefix + path, base, true), null);
    }
    assert.equal(brandRoute(prefix + '/unknown', base, false), '');
  });
}

import { readFile } from 'node:fs/promises';
import { openPrivatePackage, canPreview } from '../src/urbanKid/privatePreview.ts';

test('a copied slug and an unverified archive cannot open a private preview', async () => {
  assert.equal(await canPreview('urbankid'), false);
  await assert.rejects(openPrivatePackage(new Blob(['invalid'])), /Unexpected package/);
});

test('private preview resolves every page offline', { skip: !process.env.BLUSH_TEST_ZIP }, async () => {
  const render = await openPrivatePackage(new Blob([await readFile(process.env.BLUSH_TEST_ZIP)]));
  for (const page of brandPages) {
    const html = render(page.replace('/', '-') || 'home');
    assert.ok(html.includes('data:font/woff') && html.includes('data:image/'), page);
    assert.doesNotMatch(html, /\/themes\/urbankid\/|Bestsellers|class="card"|id="muslin-range"/);
    assert.ok(html.includes('<script>'), page);
    assert.match(html, /name="robots" content="noindex"/);
    assert.doesNotMatch(html, /gtag\('config'/);
    const live=render(page.replace('/', '-') || 'home', true);
    assert.doesNotMatch(live, /name="robots" content="noindex"/);
    assert.match(live, /gtag\('consent'/);
  }
});

import { parseDraft, orderFor } from '../src/urbanKid/edits.ts';
test('draft export and re-import preserves page edits and section order', () => {
  const edits = { '0:text0': 'For little ones', '1:alt0': 'Muslin weave', order: '0,2,1,3,4,6,5', hide3: 'yes' };
  assert.deepEqual(parseDraft(JSON.stringify({ version: 'blush-1', edits })), edits);
  assert.deepEqual(orderFor(edits.order), [0,2,1,3,4,6,5]);
});
test('draft import refuses scripts, unknown fields, invalid assets and broken section order', () => {
  for (const edits of [{ products: true }, { '0:img1': 'javascript:alert(1)' }, { '0:img0': 'data:image/svg+xml;base64,YQ==' }, { order: '0,1,2,3,4,4,5' }, { hide2:'yes' }, { '11:text1':'extra' }]) {
    assert.throws(() => parseDraft(JSON.stringify({ version:'blush-1', edits })));
  }
});

import { chooseShelves } from '../src/urbanKid/shelves.ts';
test('Blush shelves respect catalogue scope, manual order, badges and actual discounts',()=>{
  const products=[{id:'1',badge:'Best Seller'},{id:'2',badge:'New Arrival'},{id:'3'}];
  const auto=chooseShelves(products,{},p=>p.id==='3');
  assert.deepEqual(auto,{best:[products[0]],arrivals:[products[1]],offers:[products[2]]});
  const edits={best:'["3","unlisted","1"]',arrivals:'off',offers:'off'};
  assert.deepEqual(parseDraft(JSON.stringify({version:'blush-1',edits})),edits);
  assert.deepEqual(chooseShelves(products,edits,()=>true),{best:[products[2],products[0]],arrivals:[],offers:[]});
  assert.deepEqual(chooseShelves(products.slice(2),{},()=>false).best,[]);
});

import { hangerTiles } from '../src/urbanKid/hangers.ts';
test('clothesline respects selected categories, photo precedence and catalogue scope',()=>{
  const source={categoryIds:['frocks','towels','jablas'],categoryImages:{frocks:'cover'}};
  const items=[{label:'Jablas',imageUrl:'shirt'},{label:'Frocks',imageUrl:'dress'}];
  assert.deepEqual(hangerTiles(source,{},items),[{label:'Frocks',imageUrl:'cover'},items[0]]);
  assert.equal(hangerTiles(source,{'hanger:Frocks':'custom'},items)[0].imageUrl,'custom');
  assert.deepEqual(hangerTiles(undefined,{},items),items);
  assert.deepEqual(hangerTiles(undefined,{}),[]);
  assert.throws(()=>parseDraft(JSON.stringify({version:'blush-1',edits:{'hanger:Frocks':'javascript:bad'}})));
});

test('Blush sidebar palette and media survive draft transfer with validated values',()=>{
  const edits={'colour:Rose':'#bc5678','0:img0':'https://example.org/image.webp','hanger:Jablas':'https://example.org/jablas.png'};
  const read=edits=>parseDraft(JSON.stringify({version:'blush-1',edits}));
  assert.deepEqual(read(edits),edits);
  for(const bad of [{'colour:Rose':'url(bad)'},{'colour:Unknown':'#f0f0f0'},{'0:img0':'http://example.org/a'},{'0:img0':'https://user:pwd@example.org/a'}]){
    assert.throws(()=>read(bad));
  }
});

import { cardAction } from '../src/urbanKid/cardAction.ts';
test('Blush bag shortcut respects options, minimum quantities, stock and existing lines',()=>{
  const item={groups:[],complete:true,inStock:true,minQty:1,step:1,qty:0};
  assert.equal(cardAction(item),'add');
  assert.equal(cardAction({...item,qty:1}),'bag');
  assert.equal(cardAction({...item,minQty:3}),'options');
  assert.equal(cardAction({...item,step:2}),"options");
  assert.equal(cardAction({...item,inStock:false}),'sold');
  assert.equal(cardAction({...item,groups:[{}],complete:false}),'options');
  assert.equal(cardAction({...item,groups:[{}],complete:true}),'options');
});

test('manual shelves retain picker order and sale keeps discounted catalogue order',()=>{
  const products=Array.from({length:9},(_,i)=>({id:String(i),sale:i%2===0}));
  const shelves=chooseShelves(products,{arrivals:'["7","3"]',best:'["4","1"]'},p=>p.sale);
  const ids=items=>items.map(x=>x.id);
  assert.deepEqual(ids(shelves.arrivals),['7','3']);
  assert.deepEqual(ids(shelves.best),['4','1']);
  assert.deepEqual(ids(shelves.offers.slice(0,4)),['0','2','4','6']);
  assert.deepEqual(ids(shelves.offers),['0','2','4','6','8']);
});
