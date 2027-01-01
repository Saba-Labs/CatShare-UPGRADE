import {storeKinds, detailedCopy, introductions, isStorePage, linkStorePage, matchesPage, publicContact, storeCopy, storePages, type StorePage} from './storePages';
import {footerShowsLinkColumns} from '../../config/footerVariants';
import { v4 as uuid } from 'uuid';
import { createDefaultSection } from '../../config/homepageBuilderConfig';
import type { LayoutSection, WebsiteModeConfig, WebsiteNavItem, WebsiteSiteSettings } from '../../types/homepage';

export const pageTypes = {
  story:'Our story', guide:'Buying guide', collection:'Collection spotlight',
  lookbook:'Lookbook', partners:'Become a reseller', 
  care:'Material & care', shipping:'Shipping & returns', ...storePages, blank:'Blank page',
};
export type PageRequest = {
  title:string; kind:keyof typeof pageTypes | 'copy' | 'link' | 'kit' | 'essentials'; header:boolean; footer:boolean;
  upgrade?:boolean; selected?:StorePage[]; support?:string; target?:string; slug?:string;
};

export function uniquePath(input:string, config:WebsiteModeConfig) {
  const taken = new Set(['home','store','products','collections','cart','checkout','demo','account','orders','api',
    ...(config.pages.custom || []).map(page=>page.slug.toLowerCase())]);
  const base=input.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'page';
  let slug=base;
  for(let n=2;taken.has(slug);n++) slug=base+'-'+n;
  return slug;
}

export function placePage(site:WebsiteSiteSettings,title:string,slug:string,header:boolean,footer:boolean){
  const href='/'+slug;
  const link=()=>({id:uuid(),label:title,href});
  const clean=(items:WebsiteNavItem[]):WebsiteNavItem[]=>items.flatMap(item=>{
    if(item.href===href) return item.children || [];
    return item.children ? [{...item,children:clean(item.children)}] : [item];
  });
  const navItems=header ? (site.navItems.some(i=>i.href===href || i.children?.some(c=>c.href===href)) ?
    site.navItems : [...site.navItems,link()]) : clean(site.navItems);
  let columns=site.footerColumns || [];
  if(!footer) columns=columns.map(c=>({...c,links:clean(c.links)}));
  else if(!columns.some(c=>c.links.some(i=>i.href===href))){
    const index=columns.findIndex(c=>c.title==='Explore');
    columns=index<0 ? [...columns,{title:'Explore',links:[link()]}] :
      columns.map((c,i)=>i===index?{...c,links:[...c.links,link()]}:c);
  }
  return {...site,navItems,footerColumns:columns.filter(c=>c.title!=='Explore'||c.links.length)};
}

export function pageBlocks(request:PageRequest,config:WebsiteModeConfig):LayoutSection[]{
  const {kind,title,target}=request;
  const accent=config.pages.home.theme?.primaryColor || '#384035';
  const shop='/collections/all';
  const blocks:LayoutSection[]=[];
  function add(type:LayoutSection['type'],content:object={},settings:object={}){
    const item=createDefaultSection(type,blocks.length);
    blocks.push({...item,settings:{...item.settings,...settings},content:{...item.content,...content}} as LayoutSection);
  }
  const hero=(subtitle:string)=>add('banner',{title,subtitle,buttonText:'',buttonLink:''},
    {height:'medium',backgroundColor:accent,overlayOpacity:0.18});
  const feature=(name:string,description:string,right=false)=>add('feature-card',
    {title:name,description,buttonText:'',buttonLink:''},{layout:right?'image-right':'image-left'});
  const action=(heading:string,label='Shop all',href=shop)=>add('cta',
    {title:heading,description:'',buttonText:label,buttonLink:href},{buttonColor:accent});
  const faq=(pairs:string[][])=>add('faq',{items:pairs.map(([question,answer])=>({id:uuid(),question,answer}))},{title});
  if(isStorePage(kind)){
    const escape=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const rows=storeCopy(kind,config.siteSettings,request.support ?? publicContact(config.siteSettings));
    const items=detailedCopy(kind,rows).map(([heading,body])=>({
      id:uuid(),question:'<p>'+escape(heading)+'</p>',answer:'<p>'+escape(body)+'</p>'
    }));
    add('faq',{items},{title:'<p>'+escape(title)+'</p>',essential:kind,introduction:introductions[kind]});
    return blocks;
  }
  switch(kind){
    case 'blank': break;
    case 'copy': break;
    case 'link': action(title,title,target); break;
    case 'story':
      hero('How it all began'); feature('Our beginnings','Tell the story behind your first product.');
      feature('Behind the scenes','Introduce the people who bring your designs to life.',true); action('Explore our collection');break;
    case 'guide':
      hero('Find your perfect fit'); feature('Choosing a size','Add your measurements and fit advice.');
      feature('Choosing a fabric','Compare textures, weights and everyday uses.',true);add('category-showcase');break;
    case 'collection':
      hero('Discover the collection');add('featured-products',{}, {title:'Selected pieces',displayMode:'grid'});
      add('category-showcase');action('Discover more');break;
    case 'lookbook':
      hero('The seasonal edit');feature('Look one','Add a photograph and styling notes.');
      add('featured-products',{}, {title:'Shop the look'});feature('Look two','Pair another photograph with related products.',true);
      add('featured-products',{}, {title:'Complete the look'});break;
    case 'partners':
      hero('Grow your business with us');feature('Who we work with','Describe the retailers and partners you welcome.');
      faq([['How do I get started?','Add your application process.'],['What is the minimum order?','Add your order terms.']]);break;
    case 'care':
      hero('Made to last');feature('Materials','Describe the fabric, weave and finish.');
      faq([['How should I wash it?','Add care instructions.'],['How do I store it?','Add storage guidance.']]);break;
    case 'shipping':
      faq([...storeCopy('delivery',config.siteSettings,publicContact(config.siteSettings)).slice(0,2),
        ...storeCopy('returns',config.siteSettings,'').slice(0,2)]);break;
  }
  return blocks;
}

/** Append independent blocks, reusing existing destinations and merchant content. */
export function brandKit(config: WebsiteModeConfig): WebsiteModeConfig {
  const home=config.pages.home;
  const custom=[...(config.pages.custom || [])];
  let site:WebsiteSiteSettings={...config.siteSettings,headerVariant:'boutique',
    footerVariant:'journal',footerWidth:'full'};
  const start=Math.max(-1,...home.sections.map(s=>s.order ?? 0))+1;
  const sections=[...home.sections];
  const add=(type:LayoutSection['type'],content:object,settings:object,studio:object={})=>{
    const block=createDefaultSection(type,start+sections.length-home.sections.length);
    Object.assign(block.content,content);
    Object.assign(block.settings,settings,{studio:{type:'book',button:'pill',space:'airy',...studio}});
    sections.push(block);
  };
  if(!home.sections.some(s=>['banner','carousel'].includes(s.type))){
    add('banner',{title:site.websiteName || 'The everyday collection',subtitle:site.headerTagline || '',
      buttonText:'Explore the collection',buttonLink:'/collections/all'},
      {backgroundColor:'#f8d7df',textAlignment:'left'},{hero:'wave',focus:'right'});
  }
  if(!home.sections.some(s=>s.type==='category-showcase')){
    add('category-showcase',{},{title:'Shop by category',titleAlign:'center'},{categories:'peg',motion:'lift'});
  }
  for(const kind of ['story','guide','partners'] as const){
    const title=pageTypes[kind];
    let page=custom.find(p=>p.title.toLowerCase()===title.toLowerCase());
    if(!page){
      const slug=uniquePath(title,{...config,pages:{home,custom}});
      page={id:uuid(),title,slug,layout:{theme:home.theme,
        sections:pageBlocks({kind,title,header:true,footer:true},config)}};
      custom.push(page);
    }
    const buttonLink='/'+page.slug;
    site=placePage(site,title,page.slug,kind==='story',true);
    if(home.sections.some(s=>s.content && 'buttonLink' in s.content && s.content.buttonLink===buttonLink)) continue;
    if(kind==='partners'){
      add('cta',{title:'For retailers and resellers',description:'',buttonText:title,buttonLink},
        {backgroundColor:'#fdf1f4',buttonColor:'#943656'});
    }else{
      const story=kind==='story';
      add('feature-card',{title,description:story?'Meet the people behind the collection.':'Find the right fit and fabric for you.',
        buttonText:story?'Meet the team':'Read the guide',buttonLink},
        {layout:story?'image-left':'image-right',backgroundColor:story?'#fffbf8':'#fdf1f4'});
    }
  }
  return {...config,siteSettings:site,pages:{home:{...home,sections},custom}};
}

export function essentialsKit(config:WebsiteModeConfig,request:PageRequest):WebsiteModeConfig{
  const custom=[...(config.pages.custom || [])];
  let site=config.siteSettings;
  if(request.footer && !footerShowsLinkColumns(site.footerVariant || 'classic')){
    site={...site,footerVariant:'clean'};
  }
  for(const kind of request.selected || []){
    const title=storePages[kind];
    let page=custom.find(p=>matchesPage(kind,p.title)||matchesPage(kind,p.slug));
    if(!page){
      const slug=uniquePath(title,{...config,pages:{...config.pages,custom}});
      const sections=pageBlocks({...request,kind,title},config);
      page={id:uuid(),title,slug,layout:{theme:config.pages.home.theme,sections}};
      custom.push(page);
    }
    else if(request.upgrade && originalTemplate(page,kind,config,request.support ?? publicContact(config.siteSettings))){
      const sections=pageBlocks({...request,kind,title:page.title},config);
      const index=custom.indexOf(page);
      page={...page,layout:{...page.layout,sections}};
      custom[index]=page;
    }
    if(request.footer) site=linkStorePage(site,kind,page.title,page.slug,uuid);
  }
  return {...config,siteSettings:site,pages:{...config.pages,custom}};
}

// Only upgrade a stock template. Custom blocks, wording, contact changes or rearrangements are preserved.
function originalTemplate(page:NonNullable<WebsiteModeConfig['pages']['custom']>[number],kind:StorePage,config:WebsiteModeConfig,support:string){
  const blocks=page.layout.sections;
  if(!blocks.length || blocks.some((b,i)=>b.order!==i || b.blockLayout || (b.settings as {studio?:unknown})?.studio))return false;
  const rows=storeCopy(kind,config.siteSettings,support);
  const escape=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const first=blocks[0];
  if(first.type==='faq' && (first.settings as {essential?:string}).essential===kind){
    return blocks.length===1 && first.settings.title==='<p>'+escape(page.title)+'</p>' &&
      (first.settings as {introduction?:string}).introduction===introductions[kind] &&
      first.content.items.length===rows.length && first.content.items.every((item,i)=>
        item.question==='<p>'+escape(rows[i][0])+'</p>' && item.answer==='<p>'+escape(rows[i][1])+'</p>');
  }
  if(kind==='help'){
    return blocks.length===1 && first.type==='faq' && first.settings.title===page.title &&
      first.content.items.length===rows.length && first.content.items.every((item,i)=>
        item.question==='<p>'+escape(rows[i][0])+'</p>' && item.answer==='<p>'+escape(rows[i][1])+'</p>');
  }
  const old=['<strong>'+escape(page.title)+'</strong>',...rows.map(([q,a])=>'<p><strong>'+escape(q)+'</strong></p><p>'+escape(a)+'</p>')];
  return blocks.length===old.length && blocks.every((b,i)=>b.type==='text' && b.content.text===old[i]);
}

// Editor-only conversion. Reuse the stored strings and IDs, including any private seller edits.
// Never reconstruct contact details or policy terms from the current business profile.
export function upgradeSavedEssentials(config:WebsiteModeConfig):WebsiteModeConfig {
  if(!config.pages.custom?.length)return config;
  const custom=config.pages.custom.map(page=>{
    const kind=storeKinds.find(k=>matchesPage(k,page.slug)||matchesPage(k,page.title));
    const blocks=page.layout.sections;
    const first=blocks[0];
    if(!kind || !first || blocks.some(b=>b.blockLayout?.heightPx || (b.settings as {studio?:unknown})?.studio))return page;
    const title=page.title.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const settings={essential:kind,title:'<p>'+title+'</p>',introduction:introductions[kind],padding:'medium' as const};
    const expected=storeCopy(kind,config.siteSettings,'');
    if(kind==='help'){
      if(first.type!=='faq'||blocks.length!==1||'essential' in first.settings ||
         first.content.items.length!==expected.length ||
         !first.content.items.every((item,i)=>item.question==='<p>'+expected[i][0]+'</p>'))return page;
      return {...page,layout:{...page.layout,sections:[{...first,settings:{...first.settings,...settings,title:first.settings.title||settings.title}}]}};
    }
    if(first.type!=='text')return page;
    const hasTitle=first.content.text==='<strong>'+title+'</strong>';
    const entries=hasTitle?blocks.slice(1):blocks;
    if(entries.length<3)return page;
    const items:{id:string;question:string;answer:string}[]=[];
    let matches=0;
    for(const block of entries){
      if(block.type!=='text')return page;
      const pair=/^<p><strong>([^<]+)<\/strong><\/p>(<p>[\s\S]*<\/p>)$/.exec(block.content.text);
      if(!pair)return page;
      const label=pair[1].replace(/&amp;/g,'&');
      if(expected.some(([name])=>name===label) || (kind==='terms'&&label.startsWith('Shopping with ')))matches++;
      items.push({id:block.id,question:'<p>'+pair[1]+'</p>',answer:pair[2]});
    }
    if(matches<3 || matches<entries.length-1)return page;
    const section:LayoutSection={id:first.id,order:0,type:'faq',settings,content:{items}};
    return {...page,layout:{...page.layout,sections:[section]}};
  });
  return {...config,pages:{...config.pages,custom}};
}

// Older theme switches copied all custom pages into the header. Repair affected
// drafts once, leaving intentional placement changes and the Blush overlay alone.
export function organizePageMenus(config:WebsiteModeConfig, manual=false):WebsiteModeConfig {
  const original=config.siteSettings;
  if(config.urbanKid || (!manual && original.pageMenusOrganized))return config;
  const moves=new Map<string,{title:string;slug:string;kind?:StorePage}>();
  const menu=original.navItems || [];
  const destinations=new Set(menu.flatMap(n=>[n.href,...(n.children || []).map(c=>c.href)]));
  for(const page of config.pages.custom || []){
    const href='/'+page.slug;
    if(!destinations.has(href))continue;
    const tag=(page.layout.sections[0]?.settings as {essential?:string}|undefined)?.essential;
    const kind=storeKinds.find(k=>tag===k || matchesPage(k,page.slug) || matchesPage(k,page.title));
    const guide=['guide','partners','care','shipping','lookbook'].some(key=>{
      const name=pageTypes[key as keyof typeof pageTypes];
      return page.title.toLowerCase()===name.toLowerCase() ||
        page.slug===name.toLowerCase().replace(/[^a-z0-9]+/g,'-');
    });
    if(kind || guide)moves.set(href,{title:page.title,slug:page.slug,kind});
  }
  // A single contact or help link may have been deliberately placed by a seller.
  if(!manual && moves.size<2)return config;
  let site:WebsiteSiteSettings={...original,pageMenusOrganized:true,
    headerShowCart:original.headerShowCart ?? true};
  if(moves.size && !footerShowsLinkColumns(site.footerVariant || 'classic'))site.footerVariant='clean';
  for(const {kind,title,slug} of moves.values()){
    if(kind)site=linkStorePage(site,kind,title,slug,uuid);
    site=placePage(site,title,slug,false,true);
  }
  if(!site.navItems.length)site.navItems=[{id:uuid(),label:'Home',href:'/'}];
  const shortcut=['signature','market','boutique'].includes(site.headerVariant || '') &&
    (site.signatureShopLabel ?? 'Shop all').trim() && (site.signatureShopHref || '/collections/all')==='/collections/all';
  if(!shortcut && !site.navItems.some(n=>n.href==='/collections/all'||n.children?.some(c=>c.href==='/collections/all'))){
    const navItems=[...site.navItems];
    navItems.splice(navItems[0].href==='/'?1:0,0,{id:uuid(),label:'Shop all',href:'/collections/all'});
    site={...site,navItems};
  }
  return {...config,siteSettings:site};
}
