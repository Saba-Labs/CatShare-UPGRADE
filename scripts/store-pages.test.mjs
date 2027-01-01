import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {storeKinds,publicContact} from '../src/components/HomepageBuilder/storePages.ts';

registerHooks({resolve(name,context,next){
  if(name==='uuid'||name==='../../config/homepageBuilderConfig'){
    const code=name==='uuid'?'export const v4=()=>crypto.randomUUID()':
      'export const createDefaultSection=(type,order)=>({type,order,id:crypto.randomUUID()})';
    return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(code)};
  }
  return next(['./storePages','../../config/footerVariants'].includes(name)?name+'.ts':name,context);
}});
const {essentialsKit}=await import('../src/components/HomepageBuilder/pageStudio.ts');
const {createDefaultFooterLinkColumns}=await import('../src/config/footerVariants.ts');
const config={siteSettings:{footerVariant:'classic',footerColumns:createDefaultFooterLinkColumns(),navItems:[]},
  pages:{home:{sections:[]},custom:[{title:'Contact',slug:'write-us',layout:{sections:[]}}]}};
const request={selected:storeKinds,support:'help@example.com <test>',footer:true};

test('store kit connects default footer, preserves existing pages and is repeatable',()=>{
  const result=essentialsKit(config,request);
  assert.equal(result.pages.custom.length,10);
  assert.equal(result.pages.custom[0],config.pages.custom[0]);
  assert.equal(result.siteSettings.footerVariant,'clean');
  const links=result.siteSettings.footerColumns.flatMap(c=>c.links);
  assert.equal(links.length,12);
  assert.equal(links.find(l=>l.label==='Contact').href,'/write-us');
  assert.ok(links.every(l=>l.href!=='#'));
  for(const page of result.pages.custom.slice(1)){
    const content=JSON.stringify(page.layout.sections);
    assert.ok(content.includes('help@example.com &lt;test&gt;'));
    assert.ok(links.some(l=>l.href==='/'+page.slug));
  }
  assert.deepEqual(essentialsKit(result,request),result);
  assert.equal(config.siteSettings.footerVariant,'classic');
});
test('selective drafts preserve navigation and hidden contact details',()=>{
  const site={...config.siteSettings,footerShowContact:false,footerPhoneText:'private',footerShowLocation:false,footerLocationText:'hidden'};
  assert.equal(publicContact(site),'');
  const result=essentialsKit({siteSettings:site,pages:{home:config.pages.home}},{selected:['contact'],support:'support@example.com',footer:false});
  assert.equal(result.siteSettings,site);
  assert.equal(result.pages.custom.length,1);
  assert.doesNotMatch(JSON.stringify(result.pages),/private|hidden/);
});
