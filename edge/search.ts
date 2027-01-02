import {readingGuide} from '../src/urbanKid/guides';
export type Product = {handle:string,name:string,description:string,image?:string,price?:number,available?:boolean};
export type Profile = {
  id:string,slug:string,host?:string,name:string,description?:string,logo?:string,currency?:string,
  catalogue?:string,website?:boolean,blush?:boolean,products?:boolean,verification?:string,
  seo?:Record<string,unknown>,marketing?:Record<string,unknown>,pages?:{slug:string,title:string}[],
  copy?:Record<string,[string,string]>
};
const clean=(v:unknown,n=160)=>typeof v==='string'?v.replace(/[\x00-\x20]+/g,' ').trim().slice(0,n):'';
const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const image=(v:unknown)=>typeof v==='string' && /^https:\/\/[^\s]+$/i.test(v)?v:'';
const safe=/^[a-z0-9][a-z0-9_-]*$/i;
export function directory(s:Profile, products:Product[]){
  const pages=new Map<string,[string,string,string,Product?]>();
  const name=s.blush?'urbanKID':clean(s.name,90)||s.slug;
  const seo=s.seo||{}, marketing=s.marketing||{};
  const summary=clean(seo.metaDescription)||clean(marketing.metaDescription)||clean(s.description)||'Explore the collection and shop online at '+name+'.';
  if(seo.allowIndexing===false||marketing.allowIndexing===false)return pages;
  if(s.blush){
    if(!s.copy?.['']||s.host!=='www.urbankid.in')return pages;
    for(const [path,[title,desc]] of Object.entries(s.copy)){
      pages.set(path,[title,desc,path.startsWith('parent-guides/')?'Article':path==='our-story'?'AboutPage':path==='business-enquiry'?'ContactPage':'WebPage']);
    }
    if(!s.products)return pages;
  }else{
    pages.set('',[clean(seo.metaTitle,80)||clean(marketing.metaTitle,80)||name,summary,'WebPage']);
    if(s.website)for(const p of s.pages||[]){
      if(!p?.slug||!safe.test(p.slug)||/^(checkout|products|collections|cart|login|account|preview|search|admin|store|orders|payment|tracking)$/i.test(p.slug)||!clean(p.title))continue;
      pages.set(p.slug,[clean(p.title,70)+' | '+name,clean(p.title)+' at '+name+'. '+summary,'WebPage']);
    }
  }
  if(s.catalogue){
    const collectionSummary=s.blush
      ? 'Browse urbanKID’s collection of baby clothes and kids’ dresses, from cotton jablas and muslin swaddles to frocks for everyday wear.'
      : summary;
    pages.set('collections/all',[s.blush?'Shop Muslin Babywear, Cotton Kidswear & Frocks | urbanKID':'Shop all | '+name,collectionSummary,'CollectionPage']);
    for(const p of products){
      if(!safe.test(p.handle)||!clean(p.name))continue;
      const fallback=s.blush
        ? 'Explore '+clean(p.name,70)+' from urbanKID. View product details and browse more babywear and kidswear.'
        : clean(p.name)+' from '+name+'.';
      pages.set('products/'+p.handle,[clean(p.name,90)+' | '+name,clean(p.description)||fallback,'Product',p]);
    }
  }
  return pages;
}

export function sitemap(base:string, pages:ReturnType<typeof directory>, includePhotos=false){
  const ns=includePhotos?' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"':'';
  return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'+ns+'>'+
    [...pages].map(([key,row])=>{
      const photo=includePhotos && image(row[3]?.image);
      const tag=photo?'<image:image><image:loc>'+escape(photo)+'</image:loc></image:image>':'';
      return '<url><loc>'+escape(base+key)+'</loc>'+tag+'</url>';
    }).join('')+'</urlset>';
}

export function inject(html:string,base:string,path:string,s:Profile,pages:ReturnType<typeof directory>){
  const row=pages.get(path);
  const [title,desc,type,p]=row||[s.name||s.slug,'','WebPage'];
  const name=s.blush?'urbanKID':clean(s.name,90)||s.slug;
  const url=base+path;
  const photo=image(p?.image)||(p&&s.blush?'':image(s.seo?.ogImageUrl)||image(s.marketing?.ogImageUrl)||image(s.logo));
  const article=type==='Article';
  const trail=['',...(p?['collections/all']:article&&pages.has('parent-guides')?['parent-guides']:[]),...(path?[path]:[])];
  const published=s.blush && row ? [...pages.keys()].filter(k=>!k.startsWith('products/')) : [];
  const guide=readingGuide(path,published);
  const graph=[
    {'@type':'Organization','@id':base+'#brand',name,url:base,logo:image(s.logo)||undefined,...(s.blush?{
      parentOrganization:{'@type':'Organization','@id':base+'#manufacturer',name:'Venus Garments',address:{'@type':'PostalAddress',addressLocality:'Erode',addressRegion:'Tamil Nadu',addressCountry:'IN'}}}:{})},
    {'@type':'WebSite','@id':base+'#site',url:base,name,publisher:{'@id':base+'#brand'}},
    {'@type':type,url,name:p?.name||title,description:desc,image:photo||undefined,
      ...(p&&s.blush?{brand:{'@id':base+'#brand'},manufacturer:{'@id':base+'#manufacturer'}}:{}),
      ...(s.blush&&!p?{inLanguage:'en-IN',publisher:{'@id':base+'#brand'}}:{}),
      ...(article?{headline:title,author:{'@id':base+'#brand'}}:{}),
      ...(!p?{isPartOf:{'@id':base+'#site'}}:{}),
      ...(p?.price && /^[A-Z]{3}$/.test(s.currency||'')?{offers:{'@type':'Offer',url,price:p.price,priceCurrency:s.currency,
        availability:p.available===undefined?undefined:'https://schema.org/'+(p.available?'InStock':'OutOfStock')}}:{})},
    ...(path?[{'@type':'BreadcrumbList',itemListElement:trail.map((k,i)=>({'@type':'ListItem',position:i+1,name:k?pages.get(k)?.[0].split(' | ')[0]:name,item:base+k}))}]:[])
  ];
  const verify=clean(s.seo?.googleSiteVerification)||clean(s.verification,500);
  const token=verify.match(/content=["']([\w-]+)["']/)?.[1]||verify;
  const meta=(key:string,value:string)=>value?'<meta '+(key.startsWith('og:')?'property':'name')+'="'+key+'" content="'+escape(value)+'">':'';
  const routes=published.length?' data-blush-pages="'+escape(JSON.stringify(published))+'"':'';
  let head='<meta name="store-base" content="'+escape(base)+'" data-route="'+escape(path)+'"'+routes+'><title>'+escape(title)+'</title>'+meta('robots',row?'index,follow,max-image-preview:large':'noindex,nofollow');
  if(row){
    head+='<link rel="canonical" href="'+escape(url)+'">'+meta('description',clean(desc))+
      meta('og:type',article?'article':p?'product':'website')+meta('og:site_name',name)+meta('og:url',url)+
      (s.blush?meta('og:locale','en_IN'):'')+
      (s.blush&&p&&photo?meta('og:image:alt',p.name)+meta('twitter:image:alt',p.name):'')+
      meta('twitter:card',photo?'summary_large_image':'summary')+
      ['og:','twitter:'].map(k=>meta(k+'title',title)+meta(k+'description',clean(desc))+meta(k+'image',photo)).join('')+
      (/^[\w-]+$/.test(token)?meta('google-site-verification',token):'')+
      '<script type="application/ld+json" id="storefront-jsonld">'+JSON.stringify({'@context':'https://schema.org','@graph':graph}).replaceAll('<','\\u003c')+'</script>';
  }
  let keys=guide ? guide.related : [...pages.keys()].filter(k=>k!==path).slice(0,48);
  if(s.blush && (p || path==='collections/all')){
    const items=[...pages.keys()].filter(k=>k.startsWith('products/'));
    const index=items.indexOf(path);
    const nearby=p ? items.slice(Math.max(0,index-3),index+4).filter(k=>k!==path) : items.slice(0,48);
    const sections=['','collections/all','muslin','parent-guides/baby-clothes-size-guide','resellers'];
    keys=[...sections.filter(k=>k!==path && pages.has(k)),...nearby];
  }
  if(guide && path && pages.has(''))keys.push('');
  const links=keys.map(k=>{
    const label=s.blush&&!k?'urbanKID home':pages.get(k)![0].split(' | ')[0];
    return '<a href="'+escape(base+k)+'">'+escape(label)+'</a>';
  }).join(' · ');
  const answers=guide?.answers.map(([q,a])=>'<h2>'+escape(q)+'</h2><p>'+escape(a)+'</p>').join('')||'';
  const picture=s.blush&&p&&photo?'<img src="'+escape(photo)+'" alt="'+escape(p.name)+'" style="max-width:100%;max-height:40vh">':'';
  const intro=row?'<main style="max-width:65ch;margin:6vh auto;padding:1rem;font-family:system-ui"><h1>'+escape(p?.name||title)+'</h1>'+picture+'<p>'+escape(clean(desc))+'</p>'+answers+'<nav>'+links+'</nav></main>':'';
  return html.replace(/<title>[^<]*<\/title>|<meta (?:name|property)="(?:description|author|credit|keywords|robots|og:[^"]+|twitter:[^"]+|google-play-app|app-name|application-name)"[^>]*>|<link rel="canonical"[^>]*>|<script type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi,'')
    .replace('</head>',()=>head+'</head>').replace('<div id="root"></div>',()=>'<div id="root">'+intro+'</div>');
}
