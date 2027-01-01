import test from 'node:test';
import assert from 'node:assert/strict';
import {cartAppearance} from '../src/components/WebsiteBuilder/cartAppearance.ts';

test('existing shop presets and explicit placement remain compatible',()=>{
 for(const shop of ['Classic','Editorial','Boutique','Minimal','Luxury','Playful','Marketplace','Wholesale']){
  const auto=cartAppearance({shop});
  assert.equal(auto.hidden,['Minimal','Luxury'].includes(shop));
  assert.equal(auto.overlay,shop==='Editorial');
  assert.equal(cartAppearance({shop,action:'Below'}).hidden,false);
  assert.equal(cartAppearance({shop,action:'Overlay'}).overlay,true);
  assert.equal(cartAppearance({shop,action:'Details only'}).hidden,true);
 }
});
test('custom action and variant labels, appearance and reset',()=>{
 const s={cartMode:'Icon only',cartAlign:'Left',cartLabel:' Add one ',variantLabel:'Pick size',cartFill:'#472011',cartText:'#ffffee',cartBorder:'#123456',cartShape:'Square'};
 const a=cartAppearance(s);
 assert.equal(a.label,'Add one');
 assert.equal(a.variant,'Pick size');
 assert.equal(a.align,'Left');
 assert.equal(a.iconOnly,true);
 assert.equal(a.vars['--buy-bg'],'#472011');
 assert.equal(a.vars['--buy-fg'],'#ffffee');
 assert.equal(a.vars['--buy-line'],'#123456');
 assert.equal(a.vars['--buy-radius'],'0px');
 assert.equal(cartAppearance({...s,cartFinish:'Outline'}).vars['--buy-bg'],'transparent');
 assert.equal(cartAppearance({cartFill:'bad',cartLabel:'  '}).vars['--buy-bg'],'var(--ink)');
 assert.equal(cartAppearance({cartLabel:'  '}).label,'Add to cart');
});
