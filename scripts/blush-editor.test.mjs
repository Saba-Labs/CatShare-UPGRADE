import test from 'node:test';
import assert from 'node:assert/strict';
import {toggleShelf,chooseShelves} from '../src/urbanKid/shelves.ts';
import {parseDraft} from '../src/urbanKid/edits.ts';

test('hide and show survives draft transfer with manual picks in their original order',()=>{
  const original={best:'["b","a"]',arrivals:'["a"]'};
  const hidden=toggleShelf(original,'best');
  const products=[{id:'a'},{id:'b'}];
  assert.deepEqual(chooseShelves(products,hidden,()=>false).best,[]);
  const restored=toggleShelf(parseDraft(JSON.stringify({version:'blush-1',edits:hidden})),'best');
  assert.deepEqual(restored,original);
  assert.deepEqual(chooseShelves(products,restored,()=>false).best.map(x=>x.id),['b','a']);
});
test('automatic sections and legacy hidden sections need no saved picks',()=>{
  for(const key of ['arrivals','best','offers']){
    assert.deepEqual(toggleShelf(toggleShelf({},key),key),{});
    assert.deepEqual(toggleShelf({[key]:'off'},key),{});
  }
});
