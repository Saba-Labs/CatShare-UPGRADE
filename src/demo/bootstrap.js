import {database,swap,sample} from './model.js';
import {uid,status} from './identity.js';
import {art} from './art.js';

function storage(values,save){
  const api={
    get length(){return Object.keys(values).length},
    key:n=>Object.keys(values)[n]??null,
    getItem:k=>Object.hasOwn(values,k)?values[k]:null,
    setItem(k,v){if(values[k]!==String(v)){values[k]=String(v);save()}},
    removeItem(k){if(Object.hasOwn(values,k)){delete values[k];save()}},
    clear(){for(const k of Object.keys(values))delete values[k];save()}
  };
  return new Proxy(api,{
    get:(obj,key)=>key in obj?obj[key]:values[key],
    set(obj,key,v){api.setItem(key,v);return true},
    deleteProperty(obj,key){api.removeItem(key);return true},
    ownKeys:()=>Object.keys(values),
    getOwnPropertyDescriptor:()=>({enumerable:true,configurable:true})
  });
}
async function photo(i){
  const svg=art(i).replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" ');
  const img=new Image();img.src='data:image/svg+xml;base64,'+btoa(svg);await img.decode();
  const c=document.createElement('canvas');c.width=c.height=400;
  const ctx=c.getContext('2d');ctx.fillStyle='#f9fafc';ctx.fillRect(0,0,400,400);ctx.drawImage(img,0,0);
  return c.toDataURL('image/jpeg',.9);
}
async function seed(old){
  if(!old?.products)return (await import("./boutique.js")).makeBoutique();
  const sampleData=old?.products?old:sample();
  const products=await Promise.all(sampleData.products.map(async(p,i)=>{
    const imageUrl=p.image||await photo(p.art??i);
    const category=sampleData.categories.filter(c=>c.id===p.category).map(c=>c.name);
    const price1=String(p.price),wholesaleStock=p.stock>0;
    return {...p,category,price1,wholesale:price1,price1Unit:'/ piece',wholesaleStock,stock:wholesaleStock,
      imageUrl,imageUrls:[imageUrl],primaryImageIndex:0,catalogueData:{cat1:{enabled:true,price1,price1Unit:'/ piece',wholesaleStock}}};
  }));
  const data=Object.create(null);
  for(const [key,value] of Object.entries({products:products.filter(p=>!p.hidden),deletedProducts:products.filter(p=>p.hidden),
    categories:sampleData.categories.map(c=>c.name),categoryImages:Object.fromEntries(sampleData.categories.filter(c=>c.image).map(c=>[c.name,c.image]))})){
    data[key+'::'+uid]=JSON.stringify(value);
  }
  data['demo-groups']=JSON.stringify(sampleData.groups);
  data['demo-stock']=JSON.stringify(sampleData.products.map(p=>({product_id:p.id,on_hand:p.stock})));
  data['demo-orders']=JSON.stringify(sampleData.orders);
  data.supabase_user_id=uid;
  data['offlineSyncChoice::'+uid]='local';
  return data;
}
async function boot(){
  const db=await database(new URLSearchParams(location.search).get('showcase')==='1');
  let snapshot=await swap(db);
  const values=Object.assign(Object.create(null),snapshot?.seller??await seed(snapshot));
  let pending=Promise.resolve(),queued=false,locked=false;
  function persist(){
    if(queued||locked)return;
    queued=true;
    pending=pending.then(async()=>{
      queued=false;
      if(locked)return;
      snapshot=await swap(db,snapshot,{...snapshot,seller:{...values}});
    }).catch(e=>{locked=true;status(e.message);alert(e.message)});
  }
  // Keep seller keys, Capacitor files and per-tab state out of the regular account.
  if(!values['demo-groups'])values['demo-groups']=JSON.stringify(snapshot?.groups||sample().groups);
  const real=indexedDB,scope='visitor-'+(values.fileScope||=crypto.randomUUID())+'-';
  const localDB={open:(name,...args)=>real.open(scope+name,...args),deleteDatabase:name=>real.deleteDatabase(scope+name),
    cmp:real.cmp.bind(real),databases:async()=>[]};
  for(const [key,value] of Object.entries({localStorage:storage(values,persist),sessionStorage:storage(Object.create(null),()=>{}),indexedDB:localDB})){
    Object.defineProperty(window,key,{value});
  }
  if(values.fashionVersion==='1'&&!values.pipelineReady){
    const {pipeline}=await import('./fashion.js');
    values['table:orders']=JSON.stringify(pipeline(JSON.parse(values['table:orders']||'[]')));
    values.pipelineReady='1';persist();
  }
  if(values.fashionVersion==='1'&&!values.boutiqueReady)(await import('./boutique.js')).installTheme();
  if(values.boutiqueReady==='2'){
    const {arrangeDemoMenus}=await import('./menus.js');
    for(const key of Object.keys(values).filter(k=>k.startsWith('homepage_cfg::'))){
      const stored=JSON.parse(values[key]);
      arrangeDemoMenus(stored.layout);
      arrangeDemoMenus(stored.publishedLayout);
      values[key]=JSON.stringify(stored);
    }
    values.boutiqueReady='3';
    persist();
  }
  if(!snapshot?.seller)persist();
  await pending;
  window.addEventListener('message',async e=>{
    if(e.source!==parent||e.origin!==location.origin||e.data!=='reset-demo')return;
    await pending;
    if(locked)return;
    locked=true;
    try{
      await swap(db,snapshot,{seller:await seed()});
      for(const file of await real.databases?.()||[])if(file.name?.startsWith(scope))real.deleteDatabase(file.name);
      location.hash='';
      location.reload();
    }catch(error){status(error.message)}
  });
  const reportPage=()=>parent.postMessage({shopPage:location.hash.startsWith('#/store/sunday-supply')},location.origin);
  addEventListener('hashchange',reportPage);
  reportPage();
  addEventListener('message',e=>{
    if(e.source!==parent||e.origin!==location.origin)return;
    if(e.data==='view-shop')location.hash='/store/sunday-supply';
    if(e.data==='view-products')location.hash='/';
  });
  document.addEventListener('click',e=>{
    const link=e.target.closest?.('a[href]');
    if(!link||link.getAttribute('href').startsWith('#')||link.download)return;
    e.preventDefault();
    status('External links are disabled in demo mode.');
  },true);
  status('Saved in this browser');
  await import('./Seller.jsx');
}
boot().catch(e=>{document.getElementById('root').textContent='Demo workspace could not start. Check browser storage and reload. '+e.message});
