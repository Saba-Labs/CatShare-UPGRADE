import test from 'node:test';
import assert from 'node:assert/strict';
import {coverMap,coverFor,changeCover,publishedCovers} from '../src/utils/categoryCovers.ts';
import {hangerTiles} from '../src/urbanKid/hangers.ts';
const link='https://example.invalid/photo.webp', photo='data:image/jpeg;base64,AA==';
test('cloud overrides device copies, removal and rename suppress stale copies',()=>{
  const local=coverMap({urbanKID:photo},true);
  const cloud=changeCover({},'',' urbanKID ',link);
  assert.equal(coverFor({...local,...cloud},'URBANKID'),link);
  const renamed=changeCover(cloud,'urbanKID','Jabla',link);
  assert.equal(coverFor({...local,...renamed},'urbanKID'),undefined);
  assert.equal(coverFor(renamed,'jabLA'),link);
  assert.equal(coverFor(changeCover(renamed,'Jabla','',null),'Jabla'),undefined);
});
test('only approved catalogue links reach a published layout',()=>{
  assert.deepEqual(publishedCovers({Jabla:photo,hidden:link,urbanKID:link,other:null},['jabLa','urbanKID','other']),{urbankid:link});
});
test('hanger prioritizes custom photo, category photo, then product',()=>{
  const tiles=['urbanKID','Jabla'].map(label=>({label,imageUrl:coverFor({urbankid:link},label)||'product'}));
  assert.deepEqual(hangerTiles(undefined,{},tiles).map(t=>t.imageUrl),[link,'product']);
  assert.equal(hangerTiles(undefined,{'hanger:urbankid':'custom'},tiles)[0].imageUrl,'custom');
});
