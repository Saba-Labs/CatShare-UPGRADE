import sheet from './styles.webp?url';
import banner from './banner.webp?url';
import {fashion} from './fashion.js';
import {rows} from './localClient.js';
import {uid} from './identity.js';
import {getWebsiteTemplate} from '../config/websiteTemplates';
import {localCreateHomepageConfig,localPublishHomepageConfig,localGetHomepageConfig} from '../services/homepageLocalStore';

export async function makeBoutique(){
  const img=new Image();
  img.src=sheet;
  await img.decode();
  // Tile boundaries of the bundled 4 by 5 fashion contact sheet.
  const xs=[0,278,562,836,1122],ys=[0,281,567,850,1135,1402];
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d');
  return fashion(Array.from({length:20},(_,i)=>{
    const x=i%4,y=Math.floor(i/4);
    canvas.width=xs[x+1]-xs[x]-2;
    canvas.height=ys[y+1]-ys[y]-2;
    ctx.drawImage(img,-xs[x]-1,-ys[y]-1);
    return canvas.toDataURL('image/jpeg',.91);
  }));
}

export function installTheme(){
  if(localStorage.getItem('fashionVersion')!=='1'||localStorage.getItem('boutiqueReady'))return;
  const store=rows('stores')[0];
  if(!store||localGetHomepageConfig(store.id))return;
  const config=getWebsiteTemplate('aurora-boutique').build();
  const home=config.pages.home;
  const [hero,categories,featured,story]=home.sections;
  const products=JSON.parse(localStorage.getItem('products::'+uid));
  Object.assign(config.siteSettings,{announcementText:'The festive edit  •  Discover our new sarees and co-ords',footerDescription:'Aurora Boutique  ·  Indian womenswear for everyday and occasion.'});
  config.seo.allowIndexing=false;
  config.categoryCovers=JSON.parse(localStorage.getItem('categoryImages::'+uid));
  Object.assign(hero.settings,{backgroundImage:banner,textAlignment:'left',overlayOpacity:.24});
  Object.assign(hero.content,{title:'The Jaipur edit',subtitle:'Sunlit hues, floral prints and easy silhouettes.',buttonText:'Explore the collection'});
  categories.settings.columns=5;
  categories.content.categoryIds=Object.keys(config.categoryCovers);
  Object.assign(featured.settings,{title:'Boutique favourites',columns:3});
  featured.content.productIds=[1,5,12,8,6,17].map(i=>products[i].id);
  Object.assign(story.content,{title:'Draped in gold',description:'Look closely at the gold border on our Vanam saree. Wear it in narrow pleats or let the embroidered pallu fall loose.',imageUrl:products[14].imageUrl,buttonText:'Browse the boutique',buttonLink:'/collections/all'});
  home.sections=[hero,categories,featured,story];
  const layout={...home,websiteConfig:config};
  const draft=localCreateHomepageConfig(store.id,layout);
  localPublishHomepageConfig(draft.id,layout);
  localStorage.setItem('boutiqueReady','1');
}
