import sheet from './styles.webp?url';
import banner from './banner.webp?url';
import {fashion} from './fashion.js';
import {rows} from './localClient.js';
import {uid} from './identity.js';
import {buildShowroom} from './showroom.js';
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
  const products=JSON.parse(localStorage.getItem('products::'+uid));
  const covers=JSON.parse(localStorage.getItem('categoryImages::'+uid));
  const layout=buildShowroom(products,covers,banner);
  const draft=localCreateHomepageConfig(store.id,layout);
  localPublishHomepageConfig(draft.id,layout);
  localStorage.setItem('boutiqueReady','2');
}
