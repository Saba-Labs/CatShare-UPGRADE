import {getWebsiteTemplate} from '../config/websiteTemplates';
import {studioDefaults} from '../config/designStudio';
import {essentialsKit} from '../components/HomepageBuilder/pageStudio';
import {storeKinds} from '../components/HomepageBuilder/storePages';

const shop='/collections/all';
const category=name=>shop+'?category='+encodeURIComponent(name.toLowerCase());
const link=(label,href)=>({id:crypto.randomUUID(),label,href});
const ordered=blocks=>blocks.map((block,order)=>({...block,order}));
const wine='#80263c', ink='#321f24', ivory='#fffcf7', blush='#f7e6df';

// Build ordinary editable sections. The visitor and the builder use the same layout.
export function buildShowroom(products,covers,banner){
  const config=getWebsiteTemplate('aurora-boutique').build();
  const home=config.pages.home;
  const [hero,categories,grid,story,,cta]=home.sections;
  const item=n=>products.find(p=>p.id==='style-'+n);
  const collection=(title,numbers)=>({...grid,id:crypto.randomUUID(),
    settings:{...grid.settings,title,columns:4,itemsPerPage:4,showDescription:true},
    content:{productIds:numbers.map(item).filter(Boolean).map(p=>p.id)}});
  const feature=(n,title,description,buttonText,buttonLink,right=false)=>({
    ...story,id:crypto.randomUUID(),
    settings:{...story.settings,layout:right?'image-right':'image-left',backgroundColor:right?'#e5eee8':blush,textColor:ink},
    content:{imageUrl:item(n)?.imageUrl||banner,title,description,buttonText,buttonLink}
  });
  Object.assign(home.theme,{primaryColor:wine,secondaryColor:blush,backgroundColor:ivory,
    textColor:ink,accentColor:wine,fontFamily:'system-ui, sans-serif',headingFontFamily:'Georgia, serif',
    studio:{...studioDefaults(1),type:'book',button:'pill',categories:'arch',motion:'zoom',
      space:'standard',ratio:'Square',gap:'Regular',subtitle:'Show',hearts:'Show',action:'Overlay',
      cartMode:'Icon + text',cartIcon:'Bag',cartLabel:'Add to bag',variantLabel:'Choose options',
      cartAlign:'Right',cartShape:'Pill',cartSize:'Compact',cartFill:'#ffffff',cartText:wine,cartFinish:'Raised'}});
  config.categoryCovers=covers;
  config.seo.allowIndexing=false;
  Object.assign(hero.settings,{backgroundImage:banner,textAlignment:'left',overlayOpacity:.32});
  Object.assign(hero.content,{title:'The Jaipur Edit',subtitle:'Ruby florals, marigold embroidery and a little afternoon sun.',
    buttonText:'Shop the edit',buttonLink:category('Kurtas')});
  Object.assign(categories.settings,{columns:5,showCount:false,labelStyle:'below',titleAlign:'center'});
  categories.content.categoryIds=Object.keys(covers);
  const sizes=item(1)?.variants?.groups.find(g=>g.libraryId==='size')?.libraryValues||[];
  const bySize={...categories,id:crypto.randomUUID(),settings:{...categories.settings,title:'Shop by size',columns:4},
    content:{categoryIds:[],variantShowcase:{title:'Shop by size',groupId:'size',style:'Minimal',hide:true,
      options:sizes.map(({id,value})=>({id,label:value}))}}};
  Object.assign(cta.settings,{backgroundColor:ink,buttonColor:wine});
  cta.content={title:'The Aurora lookbook',description:'Three ways to dress for a celebration.',
    buttonText:'Explore the looks',buttonLink:'/lookbook'};
  home.sections=ordered([hero,categories,collection('New in the boutique',[2,5,11,17]),
    feature(15,'Emerald & gold','Narrow pleats bring out the gold border of our Vanam saree. Let the pallu fall loose to show the full pattern.',
      'Discover sarees',category('Sarees'),true),
    collection('Perfect pairs',[9,10,11,12]),...(sizes.length?[bySize]:[]),cta]);
  config.pages.custom=[{id:crypto.randomUUID(),title:'Lookbook',slug:'lookbook',layout:{theme:home.theme,
    sections:ordered([
      feature(3,'Morning in marigold','For a haldi morning, pair ivory embroidery with white trousers and small pearl studs. Turn back the cuffs to frame a stack of bangles.','Shop kurtas',category('Kurtas')),
      feature(6,'A garden lunch','The Cedar Maxi has a full tiered skirt. Balance it with a small woven bag and flat sandals.','Shop dresses',category('Dresses'),true),
      feature(13,'After sunset','Pick up the gold in the Rani border with a single pair of earrings. A simple blouse keeps the deep pink in focus.','Shop sarees',category('Sarees')),
      collection('Finish the evening',[8,16,14,20])
    ])}}];
  const announcements=['The Jaipur Edit   ·   Discover the new kurtas','Aurora Boutique   ·   A CatShare demo store'];
  const support='hello@aurora.example';
  Object.assign(config.siteSettings,{headerVariant:'signature',headerBg:ivory,headerTextColor:ink,
    signatureShopLabel:'Shop all',signatureShopHref:shop,announcementMessages:announcements,
    announcementRotation:'fade',announcementText:announcements[0],announcementBg:wine,announcementTextColor:ivory,
    navItems:[link('Home','/'),...Object.keys(covers).map(name=>link(name,category(name))),link('Lookbook','/lookbook')],
    footerVariant:'signature',footerWidth:'full',footerBg:ink,footerTextColor:ivory,footerEmailText:support,
    footerShowLocation:false,footerShowFollow:false,footerDescription:'Indian womenswear for slow mornings, long lunches and evenings together. This is a demo store. Orders stay in your browser.'});
  Object.assign(config.templates.collection,{columns:4,showFilters:true,showSort:true});
  Object.assign(config.templates.product,{stickyBuyBar:true,orderCtaLabel:'Add to bag',showTrustBadges:false});
  const site=essentialsKit(config,{selected:storeKinds,footer:false,support});
  const pages=new Map(site.pages.custom.map(p=>[p.layout.sections[0].settings.essential,p]));
  const links=(...keys)=>keys.map(key=>link(pages.get(key).title,'/'+pages.get(key).slug));
  site.siteSettings.footerColumns=[
    {title:'Boutique',links:[link('Shop all',shop),link('Lookbook','/lookbook'),...links('contact','help')]},
    {title:'Your order',links:links('tracking','delivery','payments','cancellations')},
    {title:'Returns & policies',links:links('returns','refund','terms','privacy')}
  ];
  return {...home,websiteConfig:site};
}
