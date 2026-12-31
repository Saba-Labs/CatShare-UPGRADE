import { v4 as uuid } from 'uuid';
import { createDefaultSection } from '../../config/homepageBuilderConfig';
import type { LayoutSection, WebsiteModeConfig, WebsiteNavItem, WebsiteSiteSettings } from '../../types/homepage';

export const pageTypes = {
  story:'Our story', guide:'Buying guide', collection:'Collection spotlight',
  lookbook:'Lookbook', partners:'Become a reseller', help:'FAQs',
  care:'Material & care', shipping:'Shipping & returns', contact:'Contact us', blank:'Blank page',
};
export type PageRequest = {
  title:string; kind:keyof typeof pageTypes | 'copy' | 'link' | 'kit'; header:boolean; footer:boolean;
  target?:string; slug?:string;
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
    case 'help': case 'shipping':
      faq([['How long does delivery take?','Add delivery estimates by region.'],['Can I exchange an item?','Add your exchange policy.'],['How can I track my order?','Explain how tracking works.']]);break;
    case 'contact':
      hero('We would love to hear from you');
      add('text',{text:[config.siteSettings.footerPhoneText,config.siteSettings.footerEmailText,config.siteSettings.footerLocationText].filter(Boolean).join(' · ') || 'Add your contact details and opening hours.'});
      break;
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
    sections.push({...block,content:{...block.content,...content},
      settings:{...block.settings,...settings,studio:{type:'book',button:'pill',space:'airy',...studio}}} as LayoutSection);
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
    site=placePage(site,title,page.slug,true,true);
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
