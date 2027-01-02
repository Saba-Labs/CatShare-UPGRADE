import {blushSeo} from '../src/urbanKid/seo';
import {directory,inject,sitemap,type Profile,type Product} from './search';
import {listing} from './listing';
import {isBrandStore} from '../src/urbanKid/policy';

export function target(url:URL,root:string,subdomain:string|null){
  const host=url.hostname;
  const shared=host===root||host.endsWith('.'+root)||host.endsWith('.vercel.app');
  const [,slug,tail]=url.pathname.match(/^\/store\/([a-z0-9-]+)(?:\/(.*))?$/)||[];
  if(!subdomain&&shared&&(!slug||/^(settings|business|payments|shipping|checkout|domain|analytics|marketing|integrations|security|homepage|custom-domain|checkout-settings)$/.test(slug)))return;
  const hosted=!subdomain&&shared;
  return {host,slug:subdomain||(hosted?slug:''),hosted,path:(hosted?tail||'':url.pathname.slice(1)).replace(/\/$/,'')};
}

async function query(path:string,body?:object){
  const key=process.env.VITE_SUPABASE_ANON_KEY!;
  const r=await fetch(process.env.VITE_SUPABASE_URL+'/rest/v1/'+path,{
    headers:{apikey:key,'Content-Type':'application/json',...(key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})},
    method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(3000)
  });
  if(!r.ok)throw Error('Store lookup failed');
  return r.json();
}
const rpc=(method:string,body:object)=>query('rpc/'+method,body);
const cache=new Map<string,{until:number,rows:Promise<Product[]>}>();
async function products(s:Profile){
  const key=JSON.stringify([s.id,s.catalogue,s.slug]);
  const hit=cache.get(key);
  if(hit&&hit.until>Date.now())return hit.rows;
  const rows=(async()=>{
    const [profile,[store]]=await Promise.all([rpc('get_store_by_slug',{p_slug:s.slug}),
      query('stores?select=behavior_settings&id=eq.'+encodeURIComponent(s.id))]);
    if(!store||profile?.storeId!==s.id||profile.catalogueId!==s.catalogue||profile.passwordProtected||!profile.isLive)throw Error('Store changed');
    const [records,inventory]=await Promise.all([
      rpc('get_store_products',{p_seller_user_id:profile.sellerUserId}),
      rpc('get_storefront_inventory',{p_seller_id:profile.sellerUserId,p_catalogue_id:s.catalogue})
    ]);
    return listing(s,profile,store.behavior_settings,records,inventory);
  })();
  if(cache.size>=8)cache.delete(cache.keys().next().value!);
  cache.set(key,{until:Date.now()+30000,rows});
  try{return await rows;}catch(e){cache.delete(key);throw e;}
}

export async function serve(t:NonNullable<ReturnType<typeof target>>,root:string,req:Request,origin:()=>Promise<Response>){
  const {path,host,hosted}=t;
  const robot=path==='robots.txt', xml=path==='sitemap.xml';
  const file=(text:string,status=200)=>new Response(req.method==='HEAD'?null:text,{status,headers:{
    'Content-Type':(robot?'text/plain':'application/xml')+'; charset=utf-8','Cache-Control':'no-store'}});
  try{
    const slug=t.slug||await rpc('get_store_slug_by_hostname',{p_hostname:host});
    const s:Profile=slug&&await rpc('storefront_search_index',{p_slug:slug});
    if(!s||s.slug!==slug||(!t.slug&&s.host!==host))return;
    s.blush=!!s.blush&&isBrandStore(s.id);
    if(s.blush&&s.host==='www.urbankid.in'){
      s.copy=await rpc('blush_search_copy',{});
      if(s.copy?.['']){
        for(const path of Object.keys(s.copy)){
          const metadata=blushSeo.get(path);
          if(metadata)s.copy[path]=metadata;
        }
      }
    }
    const domain=s.host||slug+'.'+root;
    if(!/^[a-z0-9.-]+$/.test(domain)||domain.includes('..'))return;
    const base='https://'+domain+'/';
    const publicSite=directory(s,[]).size>0;
    if(robot)return file('User-agent: *\nAllow: /\n'+(publicSite?'Sitemap: '+base+'sitemap.xml\n':''));
    if(xml&&(!publicSite||hosted||host!==domain))return file('',404);
    const needsListing=publicSite&&s.catalogue&&(!s.blush||s.products)&&(xml||path==='collections/all'||path.startsWith('products/'));
    const pages=directory(s,needsListing?await products(s):[]);
    if(xml)return file(sitemap(base,pages,!!s.blush));
    const upstream=await origin();
    if(!upstream.ok||!upstream.headers.get('content-type')?.includes('text/html'))return upstream;
    const headers=new Headers(upstream.headers);
    for(const k of ['content-length','content-encoding','etag','last-modified','expires','cdn-cache-control','vercel-cdn-cache-control'])headers.delete(k);
    headers.set('Cache-Control','private, no-store');
    if(!pages.has(path))headers.set('X-Robots-Tag','noindex, nofollow');
    const body=req.method==='HEAD'?null:inject(await upstream.text(),base,path,s,pages);
    return new Response(body,{headers});
  }catch{
    if(xml||robot)return file('',503);
    return;
  }
}
