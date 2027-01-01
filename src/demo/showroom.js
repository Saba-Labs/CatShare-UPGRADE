import {specials,customerNotes,policies} from './aurora.js';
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
  const [hero,categories,grid,story,feedback,cta]=home.sections;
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
  const action=(title,description,buttonText,buttonLink,backgroundColor=ink)=>({
    ...cta,id:crypto.randomUUID(),settings:{...cta.settings,backgroundColor,buttonColor:wine},
    content:{title,description,buttonText,buttonLink}
  });
  const reviews={...feedback,settings:{...feedback.settings,title:'Notes from the fitting room',displayMode:'carousel',
    columns:2,showRating:true,cardStyle:'accent',backgroundColor:'#fbf1e8',accentColor:wine},
    content:{testimonials:customerNotes.map(([author,city,text])=>({
      id:crypto.randomUUID(),text,author,role:city+' · Sample review',rating:5
    }))}};
  const offer=()=>action('The colour sale  ·  20% off','Four favourites in ruby, blush, cobalt and coral. All sizes included.',
    'Shop the offer','/offers',wine);
  const guide=()=>action('Between sizes?','Start with a piece you already love. We’ll show you where to measure.',
    'Read the shopping guide','/shopping-guide','#26463c');
  const page=(title,slug,sections)=>({id:crypto.randomUUID(),title,slug,layout:{theme:home.theme,sections:ordered(sections)}});
  home.sections=ordered([hero,offer(),categories,collection('New in the boutique',[1,5,11,17]),
    feature(15,'Emerald & gold','Narrow pleats bring out the gold border of our Vanam saree. Let the pallu fall loose to show the full pattern.',
      'Explore the lookbook','/lookbook',true),
    collection('Perfect pairs',[9,10,11,12]),...(sizes.length?[bySize]:[]),
    feature(3,'From the Jaipur courtyard','The first Aurora palette came from two things on a kitchen table. A bowl of rose petals and a string of marigolds.',
      'Our story','/our-story'),
    action('A closer look','From the way a cuff turns to the way a saree falls, see the details we look for.',
      'Our quality checks','/quality','#26463c'),reviews,guide()]);
  config.pages.custom=[{id:crypto.randomUUID(),title:'Lookbook',slug:'lookbook',layout:{theme:home.theme,
    sections:ordered([
      feature(3,'Morning in marigold','For a haldi morning, pair ivory embroidery with white trousers and small pearl studs. Turn back the cuffs to frame a stack of bangles.','Shop kurtas',category('Kurtas')),
      feature(6,'A garden lunch','The Cedar Maxi has a full tiered skirt. Balance it with a small woven bag and flat sandals.','Shop dresses',category('Dresses'),true),
      feature(13,'After sunset','Pick up the gold in the Rani border with a single pair of earrings. A simple blouse keeps the deep pink in focus.','Shop sarees',category('Sarees')),
      collection('Finish the evening',[8,16,14,20])
    ])}}];
  config.pages.custom.push(
    page('Our story','our-story',[
      feature(2,'Two sisters, one wardrobe','In Jaipur, sisters Meera and Kavya shared a cupboard and very different tastes. Meera always reached for ruby prints. Kavya wanted sunlight on her sleeves. Their first sketch brought the two together with ivory thread.',
        'See the first colours',category('Kurtas')),
      feature(9,'The second wear','At a family lunch, Kavya wore a matching set. The next morning Meera borrowed the shirt and wore it with jeans. That became the question behind each Aurora piece. How else would you wear it?',
        'Inside the studio','/quality',true),
      action('An invitation to dress up','Three outfits, from a morning haldi to the last dance.','Visit the lookbook','/lookbook')
    ]),
    page('Our quality checks','quality',[
      feature(17,'Inside the seams','Turn the Cloud blouse inside out. We look for tidy seam ends, smooth edges around the eyelets and a neckline that sits flat.','Explore tops',category('Tops')),
      feature(10,'A little room to move','We try the shirt seated and standing, bend at the elbow and raise both arms. With trousers, we check that the waistband stays comfortable when sitting down.','See the sets',category('Co-ords'),true),
      feature(14,'The final drape','We open each saree to inspect the border, trace the edge of the pallu and check the blouse piece before folding. For fall and pico, we check the stitched edge a second time.','Browse sarees',category('Sarees')),
      guide()
    ]),
    page('Shopping guide','shopping-guide',[
      feature(4,'Start with the fit','Measure around the fullest part of your bust with the tape level. Our sample size guide uses body measurements in inches. S fits 32–34, M 35–37, L 38–40 and XL 41–43. Between sizes? Go up for a relaxed fit.',
        'Find a kurta',category('Kurtas')),
      feature(12,'Buying a matching set','Lay a favourite shirt flat, measure underarm to underarm and double that number. Compare it with your bust measurement to see how much room you like. Check the trouser waist too. Both pieces come in the same size.',
        'Shop co-ords',category('Co-ords'),true),
      feature(16,'Choose a saree finish','Standard leaves the edge unfinished. Fall and pico adds a protective strip along the lower edge and finishes the raw ends for ₹150. This personalised finish changes return eligibility.',
        'Check return options','/returns-exchanges'),
      action('Ready to try it?','Select a size, tap + and open the bag to see the total. Demo orders stay in your browser.','Shop all',shop)
    ]),
    page('The colour sale','offers',[
      action('20% off the colour edit','Every available size on these four designs is marked down. No coupon needed.','How to choose a size','/shopping-guide',wine),
      collection('Four shades, one offer',specials),
      action('Sale pieces included','Our seven-day return window also applies to these styles. Keep the tags on while you decide.','Returns & exchanges','/returns-exchanges','#26463c')
    ])
  );
  const announcements=['The colour sale   ·   20% off selected styles','Seven-day returns   ·   Eligible pieces only','Aurora Boutique   ·   A CatShare demo store'];
  const support='hello@aurora.example';
  Object.assign(config.siteSettings,{headerShowCart:true,headerVariant:'signature',headerBg:ivory,headerTextColor:ink,
    signatureShopLabel:'Shop all',signatureShopHref:shop,announcementMessages:announcements,
    announcementRotation:'fade',announcementText:announcements[0],announcementBg:wine,announcementTextColor:ivory,
    navItems:[link('Home','/'),...Object.keys(covers).map(name=>link(name,category(name))),link('Sale','/offers'),link('Our story','/our-story')],
    footerVariant:'signature',footerWidth:'full',footerBg:ink,footerTextColor:ivory,footerEmailText:support,
    footerShowLocation:false,footerShowFollow:false,footerDescription:'A fictional Jaipur womenswear label by CatShare. Stories, reviews and policies are examples. Orders stay in this browser.'});
  Object.assign(config.templates.collection,{columns:4,showFilters:true,showSort:true});
  Object.assign(config.templates.product,{stickyBuyBar:true,orderCtaLabel:'Add to bag',showTrustBadges:false});
  const site=essentialsKit(config,{selected:storeKinds,footer:false,support});
  const pages=new Map(site.pages.custom.map(p=>[p.layout.sections[0].settings.essential,p]));
  for(const [kind,[intro,...entries]] of Object.entries(policies)){
    const block=pages.get(kind).layout.sections[0];
    block.settings.introduction=intro;
    block.content.items=entries.map(([question,answer])=>({id:crypto.randomUUID(),question,answer}));
  }
  const follow={returns:'refund',refund:'contact',terms:'returns',delivery:'tracking',tracking:'contact',
    payments:'terms',cancellations:'refund',privacy:'contact',help:'delivery'};
  for(const [from,to] of Object.entries(follow)){
    const target=pages.get(to);
    pages.get(from).layout.sections.push({...action('More from Aurora','',target.title,'/'+target.slug),order:1});
  }
  const links=(...keys)=>keys.map(key=>link(pages.get(key).title,'/'+pages.get(key).slug));
  site.siteSettings.footerColumns=[
    {title:'Boutique',links:[link('Lookbook','/lookbook'),link('Our quality checks','/quality'),link('Shopping guide','/shopping-guide'),...links('contact','help')]},
    {title:'Your order',links:links('tracking','delivery','payments','cancellations')},
    {title:'Returns & policies',links:links('returns','refund','terms','privacy')}
  ];
  return {...home,websiteConfig:site};
}
