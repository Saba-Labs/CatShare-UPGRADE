import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {fashion} from '../src/demo/fashion.js';
import {uid} from '../src/demo/identity.js';
import {storeKinds} from '../src/components/HomepageBuilder/storePages.ts';
import {selection} from '../src/variants/showcase.ts';
import {cartAppearance} from '../src/components/WebsiteBuilder/cartAppearance.ts';

registerHooks({resolve(name,context,next){
  if(name==='uuid'||name==='../../config/homepageBuilderConfig'){
    const code=name==='uuid'?'export const v4=()=>crypto.randomUUID()':
      'export const createDefaultSection=(type,order)=>({type,order,id:crypto.randomUUID()})';
    return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(code)};
  }
  return next(name.startsWith('.')&&!/\.\w+$/.test(name)?name+'.ts':name,context);
}});
const {buildShowroom}=await import('../src/demo/showroom.js');
const seed=fashion(Array.from({length:20},(_,i)=>'photo-'+i));
const products=JSON.parse(seed['products::'+uid]);
const covers=JSON.parse(seed['categoryImages::'+uid]);
const {websiteConfig:site}=buildShowroom(products,covers,'banner.webp');
const {home,custom}=site.pages;
const blocks=[home,...custom.map(p=>p.layout)].flatMap(p=>p.sections);

test('Aurora links all ten support pages and each collection from the sample catalogue',()=>{
  const footer=site.siteSettings.footerColumns.flatMap(c=>c.links);
  assert.equal(custom.length,15);
  for(const kind of storeKinds){
    const page=custom.find(p=>p.layout.sections[0].settings.essential===kind);
    assert.ok(page.layout.sections[0].content.items.length>=6);
    assert.ok(footer.some(l=>l.href==='/'+page.slug));
  }
  const urls=[{href:site.siteSettings.signatureShopHref},...footer,...site.siteSettings.navItems].map(l=>l.href)
    .concat(blocks.map(b=>b.content.buttonLink).filter(Boolean));
  const valid=['/','/collections/all',...Object.keys(covers).map(c=>'/collections/all?category='+c.toLowerCase()),...custom.map(p=>'/'+p.slug)];
  assert.deepEqual(new Set(urls),new Set(valid));
  assert.equal(new Set(blocks.map(b=>b.id)).size,blocks.length);
  assert.equal(site.seo.allowIndexing,false);
});
test('featured grids and size options resolve to live sample variants',()=>{
  const grids=blocks.filter(s=>s.type==='featured-products');
  assert.equal(grids.length,4);
  for(const grid of grids){
    assert.equal(new Set(grid.content.productIds).size,4);
    for(const id of grid.content.productIds)assert.ok(products.some(p=>p.id===id));
  }
  const facet=home.sections.find(s=>s.content.variantShowcase).content.variantShowcase;
  assert.equal(facet.options.length,4);
  for(const option of facet.options){
    const choices=new Map([[facet.groupId,option.id]]);
    assert.equal(products.filter(p=>selection(p.variants.groups,choices)?.size===option.label).length,16);
  }
  const cart=cartAppearance(home.theme.studio);
  assert.ok(cart.overlay);
  assert.equal(cart.variant,'Choose options');
});

import {arrangeDemoMenus} from '../src/demo/menus.js';
test('demo separates browsing from footer pages and upgrades existing browser copies once',()=>{
  const settings=site.siteSettings;
  assert.equal(settings.headerShowCart,true);
  const header=settings.navItems.map(l=>l.href);
  const footer=settings.footerColumns.flatMap(c=>c.links);
  assert.equal(footer.length,13);
  assert.ok(footer.every(l=>!header.includes(l.href)));
  const old=structuredClone(site);
  delete old.siteSettings.headerShowCart;
  old.siteSettings.navItems.push(...footer);
  const layout={websiteConfig:old};
  arrangeDemoMenus(layout);
  arrangeDemoMenus(layout);
  assert.deepEqual(old,site);
});

import {workspaceName} from '../src/demo/model.js';
test('login demo and direct shop share one workspace while older demos remain accessible',()=>{
  assert.equal(workspaceName(''),workspaceName('?showcase=1'));
  assert.equal(workspaceName('?previous=shop&showcase=1'),'catshare.visitor.aurora.v2');
  assert.equal(workspaceName('?previous=seller'),'catshare.visitor.v1');
  assert.notEqual(workspaceName(''),workspaceName('?previous=seller'));
});
test('sale banner links to four discounted products and all their sizes at the advertised price',()=>{
  assert.ok(home.sections.some(s=>s.content.buttonLink==='/offers'));
  const grid=custom.find(p=>p.slug==='offers').layout.sections.find(s=>s.type==='featured-products');
  const sale=products.filter(p=>p.price1Offer);
  assert.equal(sale.length,4);
  assert.deepEqual(sale.map(p=>p.id),grid.content.productIds);
  for(const p of sale){
    assert.equal(Number(p.catalogueData.cat1.price1Offer),p.price1*.8);
    for(const row of p.variants.combinations){
      const {cat1,cat2}=row.catalogueDetails;
      assert.equal(cat1.customFields.offer,cat1.price*.8);
      assert.equal(cat2.customFields?.offer,undefined);
    }
  }
  const notes=home.sections.find(s=>s.type==='testimonials');
  assert.equal(notes.settings.displayMode,'carousel');
  assert.ok(notes.content.testimonials.every(t=>t.role.includes('Sample review')));
});
