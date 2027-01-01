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

test('all ten designs have an introduction, distinct editable topics and public support',()=>{
  const result=essentialsKit({...config,pages:{home:config.pages.home}},request);
  const pages=result.pages.custom;
  assert.deepEqual(pages.map(p=>p.layout.sections[0].settings.essential),storeKinds);
  for(const p of pages){
    const block=p.layout.sections[0];
    assert.ok(block.settings.introduction.length>30);
    assert.equal(block.type,'faq');
    assert.ok(block.content.items.length>=6);
    assert.equal(new Set(block.content.items.map(i=>i.id)).size,block.content.items.length);
    assert.ok(JSON.stringify(block.content.items).includes('help@example.com &lt;test&gt;'));
  }
});
test('refresh is opt-in and skips edited or mismatched templates',async()=>{
  const {storeCopy}=await import('../src/components/HomepageBuilder/storePages.ts');
  const rows=storeCopy('delivery',config.siteSettings,'customer@example.com');
  const sections=['<strong>Shipping</strong>',...rows.map(([q,a])=>'<p><strong>'+q+'</strong></p><p>'+a+'</p>')]
    .map((text,order)=>({type:'text',order,content:{text},settings:{}}));
  const page={slug:'shipping',title:'Shipping',layout:{sections}};
  const site={...config,pages:{...config.pages,custom:[page]}};
  const run=(upgrade,support='customer@example.com')=>essentialsKit(site,{upgrade,support,selected:['delivery']}).pages.custom[0];
  assert.equal(run(false),page);
  assert.equal(run(true,'other@example.com'),page);
  assert.equal(run(true).layout.sections[0].settings.essential,'delivery');
  sections[2].content.text='Custom delivery policy';
  assert.equal(run(true),page);
});

test('saved text pages open in the new layout without regenerating seller wording or contacts',async()=>{
  const {storeCopy,storePages}=await import('../src/components/HomepageBuilder/storePages.ts');
  const {upgradeSavedEssentials}=await import('../src/components/HomepageBuilder/pageStudio.ts');
  const source={...config,siteSettings:{...config.siteSettings,websiteName:'Example',footerEmailText:'new@example.com'}};
  source.pages={...config.pages,custom:storeKinds.map(kind=>{
    const rows=storeCopy(kind,source.siteSettings,'old@example.com');
    const title=storePages[kind];
    const escape=s=>s.replace(/&/g,'&amp;');
    const sections=kind==='help'?[{id:'faq',type:'faq',settings:{title},content:{items:rows.map(([q,a],i)=>({id:String(i),question:'<p>'+escape(q)+'</p>',answer:'<p>'+escape(a)+'</p>'}))}}]:
      ['<strong>'+escape(title)+'</strong>',...rows.map(([q,a])=>'<p><strong>'+escape(q)+'</strong></p><p>'+escape(a)+'</p>')].map((text,order)=>({id:kind+order,type:'text',order,settings:{padding:'small'},blockLayout:{widthPercent:100},content:{text}}));
    return {title,id:kind,slug:title.toLowerCase().replace(/[^a-z]+/g,'-'),layout:{sections}};
  })};
  const privacy=source.pages.custom.find(p=>p.id==='privacy');
  privacy.layout.sections.shift();
  privacy.layout.sections[0].content.text=privacy.layout.sections[0].content.text.replace('When you shop','Custom clause. When you shop');
  const before=structuredClone(source);
  const migrated=upgradeSavedEssentials(source);
  assert.deepEqual(source,before);
  for(const page of migrated.pages.custom){
    const [block]=page.layout.sections;
    assert.equal(page.layout.sections.length,1);
    assert.equal(block.settings.essential,page.id);
    assert.match(JSON.stringify(block.content),/old@example.com/);
    assert.doesNotMatch(JSON.stringify(block.content),/new@example.com/);
  }
  assert.match(JSON.stringify(migrated.pages),/Custom clause/);
  assert.deepEqual(upgradeSavedEssentials(migrated),migrated);
  privacy.layout.sections.push({type:'image',id:'custom'});
  assert.equal(upgradeSavedEssentials(source).pages.custom.find(p=>p.id==='privacy'),privacy);
});

const {organizePageMenus}=await import('../src/components/HomepageBuilder/pageStudio.ts');
test('editor repairs saved theme headers without rebuilding pages or changing published input',()=>{
  const saved=essentialsKit(config,{...request,footer:false});
  const custom=saved.pages.custom;
  const pages=['Our story','Buying guide'].map(title=>({title,slug:title.toLowerCase().replace(' ','-'),layout:{sections:[]}}));
  custom.unshift(...pages);
  saved.siteSettings={...saved.siteSettings,navItems:[{label:'Home',href:'/'},
    ...custom.map(p=>({id:p.slug,label:p.title,href:'/'+p.slug}))]};
  const before=structuredClone(saved);
  const result=organizePageMenus(saved);
  assert.deepEqual(saved,before);
  assert.equal(result.pages,saved.pages);
  assert.deepEqual(result.siteSettings.navItems.map(i=>i.label),['Home','Shop all','Our story']);
  assert.equal(result.siteSettings.headerShowCart,true);
  assert.equal(result.siteSettings.footerVariant,'clean');
  const footer=result.siteSettings.footerColumns.flatMap(c=>c.links);
  for(const p of custom.slice(1))assert.equal(footer.filter(l=>l.href==='/'+p.slug).length,1);
  result.siteSettings.navItems.push(...before.siteSettings.navItems.slice(-3));
  assert.equal(organizePageMenus(result),result);
  const blush={...saved,urbanKid:{products:true}};
  assert.equal(organizePageMenus(blush),blush);
});
test('manual organisation respects existing shop links, nested pages and cart preference',()=>{
  const site=essentialsKit(config,request);
  const shop={label:'Shop',href:'/collections/all',children:[{label:'Help',href:'/write-us'},{label:'Sale',href:'/sale'}]};
  site.siteSettings={...site.siteSettings,navItems:[shop],headerShowCart:false};
  assert.equal(organizePageMenus(site),site);
  const next=organizePageMenus(site,true).siteSettings;
  assert.deepEqual(next.navItems,[{...shop,children:[shop.children[1]]}]);
  assert.equal(next.headerShowCart,false);
  assert.deepEqual(next.footerColumns,site.siteSettings.footerColumns);
});
